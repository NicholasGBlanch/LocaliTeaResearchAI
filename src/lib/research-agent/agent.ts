import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { researchSkill } from './skill';
import { sameModes } from './travel-modes';
import { journeySchema } from './journey';
import { classifyProviderError } from './provider-error';
import { readJsonBounded, toolDefinitions } from './tools';
import { executeMcpTool } from './mcp-client';
import type { JourneyPlan } from './journey-types';
import { verifyJourney } from './verification-agent';
import type { AgentInput, AgentResult, Message, RunTrace } from './types';

export const MAX_MODEL_CALLS = 5;
export const MAX_TOOL_CALLS = 4;
const callSchema = z.object({ id: z.string().min(1).max(200), type: z.literal('function'), function: z.object({ name: z.string().max(100), arguments: z.string().max(4000) }) });
const replySchema = z.object({
  id: z.string().optional(), model: z.string().optional(),
  choices: z.array(z.object({
    finish_reason: z.string().nullable().optional(),
    message: z.object({ role: z.literal('assistant').optional(), content: z.string().max(24000).nullable().optional(), tool_calls: z.array(callSchema).max(8).optional(), reasoning_details: z.unknown().optional() }),
  })).min(1),
  usage: z.object({ prompt_tokens: z.number().optional(), completion_tokens: z.number().optional(), total_tokens: z.number().optional() }).optional(),
});
type Options = { apiKey?: string; model?: string; fetch?: typeof fetch; signal?: AbortSignal };

export async function runResearchAgent(input: AgentInput, options: Options = {}): Promise<AgentResult> {
  // Keep the research model separate from the original culture assistant.
  const model = options.model?.trim() || process.env.OPENROUTER_AGENT_MODEL?.trim() || 'openai/gpt-4o-mini';
  const trace: RunTrace = { schemaVersion: 1, runId: randomUUID(), startedAt: new Date().toISOString(), mode: options.fetch ? 'test_fixture' : 'live', requestedModel: model, status: 'running', checkpointEvidence: false, events: [] };
  const record = (type: string, data: unknown) => trace.events.push({ sequence: trace.events.length + 1, at: new Date().toISOString(), type, data });
  let journey: JourneyPlan | undefined;
  const finish = (status: RunTrace['status'], answer: string, error?: string): AgentResult => {
    trace.status = status;
    trace.finishedAt = new Date().toISOString();
    record('run.finished', { status, checkpointEvidence: trace.checkpointEvidence });
    return { answer, trace, ...(journey ? { journey } : {}), ...(error ? { error } : {}) };
  };
  record('agent.configuration', { version: '1.3.0', model, modelSource: options.model?.trim() ? 'explicit_option' : process.env.OPENROUTER_AGENT_MODEL?.trim() ? 'OPENROUTER_AGENT_MODEL' : 'research_default', routing: 'Require tool-capable endpoints; no optional parallel_tool_calls filter.' });
  record('user.request', { prompt: input.prompt });
  record('permission.checked', { action: 'send_request_to_model_and_public_search_providers', allowed: input.allowExternalRequests, storage: 'No server persistence. Trace returned to this browser tab only.' });
  if (!input.allowExternalRequests) return finish('permission_denied', 'Approve external research before sending your request.', 'External requests were not approved.');
  const key = options.apiKey ?? process.env.OPENROUTER_API_KEY;
  if (!key?.trim() || key.startsWith('replace_with_')) {
    record('setup.error', { code: 'MISSING_API_KEY' });
    return finish('error', '', 'Add your existing OPENROUTER_API_KEY to .env.local beside package.json, then restart npm run dev. Never enter your key in this page or chat.');
  }
  record('skill.invoked', { name: researchSkill.name, version: researchSkill.version, instructions: researchSkill.instructions });
  const messages: Message[] = [
    { role: 'system', content: `${researchSkill.instructions}${input.journey ? '\nApproved trip form: ' + JSON.stringify(input.journey) + '. Use plan_swiss_journey with these exact fields. Do not change the date, preference or allowed transport modes.' : ''}\nCurrent UTC time: ${trace.startedAt}. You have at most ${MAX_TOOL_CALLS} tool calls. Research tools are accessed through MCP and retrieve data from approved HTTPS sources. A specialized verification subagent checks generated journey plans before presentation. Persistent travel preferences are stored locally in the browser with explicit user approval. Loaded preferences appear in the approved trip form. You cannot directly access browser storage or save preferences through tools.` },
    { role: 'user', content: input.prompt },
  ];
  const activeTools = input.journey ? toolDefinitions.filter(tool => tool.function.name === 'plan_swiss_journey') : toolDefinitions;
  const fetcher = options.fetch ?? fetch;
  const runSignal = AbortSignal.any([AbortSignal.timeout(100_000), ...(options.signal ? [options.signal] : [])]);
  let toolCount = 0;
  let successfulTools = 0;
  const seenIds = new Set<string>();
  try {
    for (let turn = 0; turn < MAX_MODEL_CALLS; turn++) {
      const finalTurn = turn === MAX_MODEL_CALLS - 1 || toolCount >= MAX_TOOL_CALLS;
      record('llm.request', { turn: turn + 1, model, toolChoice: finalTurn ? 'none' : 'auto', availableTools: activeTools.map(tool => tool.function.name), messageCount: messages.length });
      const response = await fetcher('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, messages, tools: activeTools, tool_choice: finalTurn ? 'none' : 'auto', max_tokens: 1600, provider: { require_parameters: true } }),
        signal: AbortSignal.any([runSignal, AbortSignal.timeout(22_000)]), cache: 'no-store',
      });
      if (!response.ok) {
        const failure = await classifyProviderError(response);
        record('llm.error', { ...failure, model, agentVersion: '1.3.0' });
        return finish('error', '', `OpenRouter HTTP ${response.status} for ${model} [${failure.category}]. ${failure.detail} Research agent v1.3.0.`);
      }
      const decoded = replySchema.safeParse(await readJsonBounded(response));
      if (!decoded.success) throw new Error('INVALID_PROVIDER_RESPONSE');
      const payload = decoded.data;
      const choice = payload.choices[0];
      const rawMessage = choice.message;
      const calls = rawMessage.tool_calls ?? [];
      // Never record hidden reasoning, credentials or authorization headers.
      record('llm.response', { turn: turn + 1, providerResponseId: payload.id, actualModel: payload.model, usage: payload.usage, finishReason: choice.finish_reason, content: rawMessage.content ?? null, toolCalls: calls });
      if (!calls.length) {
        if (choice.finish_reason === 'length') return finish('limit_reached', rawMessage.content ?? '', 'The model output was truncated. Narrow the request and try again.');
        const answer = rawMessage.content?.trim();
        if (!answer) throw new Error('EMPTY_PROVIDER_RESPONSE');
        record('agent.final_response', { answer });
        trace.checkpointEvidence = trace.mode === 'live' && successfulTools > 0;
        return finish('completed', answer);
      }
      if (finalTurn) return finish('limit_reached', '', 'The model requested tools after the run budget was exhausted. Narrow the request.');
      if (calls.some(call => seenIds.has(call.id)) || new Set(calls.map(call => call.id)).size !== calls.length) throw new Error('DUPLICATE_TOOL_IDS');
      messages.push({ role: 'assistant', content: rawMessage.content ?? null, tool_calls: calls, ...(rawMessage.reasoning_details ? { reasoning_details: rawMessage.reasoning_details } : {}) });
      for (const call of calls) {
        seenIds.add(call.id);
        record('tool.selected', { selectedBy: 'llm', callId: call.id, name: call.function.name, arguments: call.function.arguments });
        let result;
        if (toolCount >= MAX_TOOL_CALLS) {
          result = { ok: false, code: 'TOOL_BUDGET', error: 'Tool budget exhausted. Summarize known evidence and gaps.' };
        } else {
          toolCount++;
          let args: unknown;
          try { args = JSON.parse(call.function.arguments); } catch { args = null; }
          record('permission.checked', { action: 'execute_read_only_tool', tool: call.function.name, allowed: activeTools.some(tool => tool.function.name === call.function.name), consent: true });
          record('tool.started', { callId: call.id, name: call.function.name, input: args });
          const start = Date.now();
          const approved = input.journey;
          const actual = call.function.name === 'plan_swiss_journey' ? journeySchema.safeParse(args) : undefined;
          const mismatch = approved && call.function.name === 'plan_swiss_journey' && (!actual?.success || actual.data.date !== approved.date || actual.data.preference !== approved.preference || actual.data.origin.toLowerCase() !== approved.origin.trim().toLowerCase() || actual.data.destination.toLowerCase() !== approved.destination.trim().toLowerCase() || !sameModes(actual.data.modes,approved.modes));
          if (mismatch) result = { ok: false, code: 'TRIP_CONSTRAINT_MISMATCH', error: 'Use these approved trip fields without changing them: ' + JSON.stringify(approved) };
          else if (!activeTools.some(tool => tool.function.name === call.function.name)) result = { ok: false, code: 'UNKNOWN_TOOL', error: 'This tool is unavailable for the approved request.' };
          else result = await executeMcpTool(
            call.function.name,
            args,
            fetcher,
            runSignal,
            activeTools.map(tool => tool.function.name),
            record
          );
          if (
            call.function.name === 'plan_swiss_journey' &&
            result.ok &&
            result.data &&
            typeof result.data === 'object' &&
            'kind' in result.data &&
            result.data.kind === 'swiss-journey'
          ) {
            const candidate = result.data as JourneyPlan;

            record('subagent.started', {
              agent: 'Journey Verification Agent',
              callId: call.id,
              input: candidate
            });

            const verification = verifyJourney(candidate, approved);

            record('subagent.finished', {
              callId: call.id,
              ...verification
            });

            if (verification.passed) {
              journey = candidate;
            } else {
              journey = undefined;

              result = {
                ok: false,
                code: 'JOURNEY_VERIFICATION_FAILED',
                error: verification.findings
                  .map(f => f.message)
                  .join('; ')
              };
            }
          }

          if (result.ok) successfulTools++;
          record('tool.finished', { callId: call.id, name: call.function.name, durationMs: Date.now() - start, result });
        }
        messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(result) });
      }
    }
    return finish('limit_reached', '', 'The agent reached its model-call limit. Narrow the request.');
  } catch {
    record('run.error', { code: runSignal.aborted ? 'RUN_TIMEOUT_OR_CANCELLED' : 'PROVIDER_OR_NETWORK_ERROR' });
    return finish('error', '', 'The model request timed out, was cancelled, or returned an unsupported response. Retry with a tool-capable model. The trace contains the completed steps.');
  }
}

export async function handleResearchRequest(request: Request, options: Options = {}): Promise<Response> {
  const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'no-store' } });
  const origin = request.headers.get('origin');
  if (origin) {
    try { if (new URL(origin).host !== new URL(request.url).host) return json({ error: 'Cross-site requests are not allowed.' }, 403); }
    catch { return json({ error: 'Invalid origin.' }, 403); }
  }
  if (request.headers.get('sec-fetch-site') === 'cross-site') return json({ error: 'Cross-site requests are not allowed.' }, 403);
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return json({ error: 'Send JSON.' }, 415);
  let body: unknown;
  try { body = await readJsonBounded(request, 12_000); }
  catch { return json({ error: 'Send valid JSON up to 12,000 bytes.' }, 400); }
  const parsed = z.object({ prompt: z.string().trim().min(1).max(2000), allowExternalRequests: z.boolean(), journey: journeySchema.optional() }).strict().safeParse(body);
  if (!parsed.success) return json({ error: 'Send a question up to 2,000 characters and an explicit allowExternalRequests boolean.' }, 400);
  const result = await runResearchAgent(parsed.data, { ...options, signal: request.signal });
  const status = result.trace.status === 'permission_denied' ? 403 : result.trace.status === 'limit_reached' ? 422 : result.error ? (result.trace.events.some(event => event.type === 'setup.error') ? 503 : 502) : 200;
  return json(result, status);
}

