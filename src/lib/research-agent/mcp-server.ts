import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  type Tool
} from '@modelcontextprotocol/sdk/types.js';

import { executeTool, toolDefinitions } from './tools';

export function createResearchMcpServer(
  fetcher: typeof fetch = fetch,
  signal?: AbortSignal,
  allowedTools: string[] = []
) {
  const server = new Server(
    {
      name: 'localitea-research',
      version: '1.0.0'
    },
    {
      capabilities: {
        tools: {}
      }
    }
  );

  const tools: Tool[] = toolDefinitions
    .filter(tool => allowedTools.includes(tool.function.name))
    .map(tool => ({
      name: tool.function.name,
      description: tool.function.description,
      inputSchema: tool.function.parameters as Tool['inputSchema'],
      annotations: {
        readOnlyHint: true,
        destructiveHint: false
      }
    }));

  server.setRequestHandler(
    ListToolsRequestSchema,
    async () => ({ tools })
  );

  server.setRequestHandler(
    CallToolRequestSchema,
    async request => {
      const name = request.params.name;

      if (!tools.some(tool => tool.name === name)) {
        return {
          isError: true,
          content: [{
            type: 'text',
            text: JSON.stringify({
              ok: false,
              code: 'UNKNOWN_TOOL',
              error: 'Tool is not authorized for this session.'
            })
          }]
        };
      }

      const result = await executeTool(
        name,
        request.params.arguments ?? {},
        fetcher,
        signal
      );

      return {
        isError: !result.ok,
        content: [{
          type: 'text',
          text: JSON.stringify(result)
        }]
      };
    }
  );

  return server;
}