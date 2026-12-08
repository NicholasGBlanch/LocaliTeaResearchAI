import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createResearchMcpServer } from './mcp-server';
import type { ToolResult } from './types';

type TraceRecorder = (
  type: string,
  data: unknown
) => void;

export async function executeMcpTool(
  name: string,
  input: unknown,
  fetcher: typeof fetch,
  signal: AbortSignal,
  allowedTools: string[],
  record: TraceRecorder
): Promise<ToolResult> {
  const start = Date.now();

  const server = createResearchMcpServer(
    fetcher,
    signal,
    allowedTools
  );

  const client = new Client({
    name: 'localitea-agent',
    version: '1.0.0'
  });

  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();

  record('mcp.started', {
    server: 'localitea-research',
    transport: 'in-memory',
    tool: name
  });

  try {
    await server.connect(serverTransport);
    await client.connect(clientTransport);

    const discovered = await client.listTools();

    record('mcp.tools_discovered', {
      tools: discovered.tools.map(tool => tool.name)
    });

    if (!discovered.tools.some(tool => tool.name === name)) {
      const denied: ToolResult = {
        ok: false,
        code: 'UNKNOWN_TOOL',
        error: 'Tool is not available through MCP.'
      };

      record('mcp.denied', {
        tool: name,
        result: denied
      });

      return denied;
    }

    if (
      !input ||
      typeof input !== 'object' ||
      Array.isArray(input)
    ) {
      const invalid: ToolResult = {
        ok: false,
        code: 'INVALID_ARGUMENTS',
        error: 'Tool arguments must be a JSON object.'
      };

      record('mcp.denied', {
        tool: name,
        result: invalid
      });

      return invalid;
    }

    record('mcp.request', {
      method: 'tools/call',
      tool: name,
      arguments: input
    });

    const response = await client.callTool(
      {
        name,
        arguments: input as Record<string, unknown>
      },
      undefined,
      {
        signal,
        timeout: 95000
      }
    );

    const content = response.content;

    if (!Array.isArray(content)) {
      throw new Error('INVALID_MCP_RESPONSE');
    }

    const payload = content.find(
      item => item.type === 'text'
    );

    if (!payload || typeof payload.text !== 'string') {
      throw new Error('INVALID_MCP_CONTENT');
    }

    const result = JSON.parse(payload.text) as ToolResult;

    if (typeof result.ok !== 'boolean') {
      throw new Error('INVALID_MCP_RESULT');
    }

    record('mcp.response', {
      tool: name,
      isError: response.isError ?? false,
      durationMs: Date.now() - start,
      result
    });

    return result;

  } catch {
    const failure: ToolResult = {
      ok: false,
      code: 'MCP_UNAVAILABLE',
      error: 'MCP communication failed or timed out. Do not invent replacement results.'
    };

    record('mcp.error', {
      tool: name,
      durationMs: Date.now() - start,
      result: failure
    });

    return failure;

  } finally {
    await Promise.allSettled([
      client.close(),
      server.close()
    ]);

    record('mcp.finished', {
      tool: name,
      durationMs: Date.now() - start
    });
  }
}