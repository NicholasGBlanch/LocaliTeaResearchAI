import type { JourneyPlan, JourneyRequest } from './journey-types';
export type TraceEvent = { sequence: number; at: string; type: string; data: unknown };
export type RunTrace = {
  schemaVersion: 1;
  runId: string;
  startedAt: string;
  finishedAt?: string;
  mode: 'live' | 'test_fixture';
  requestedModel: string;
  status: 'running' | 'completed' | 'error' | 'limit_reached' | 'permission_denied';
  checkpointEvidence: boolean;
  events: TraceEvent[];
};
export type AgentResult = { answer: string; trace: RunTrace; journey?: JourneyPlan; error?: string };
export type AgentInput = { prompt: string; allowExternalRequests: boolean; journey?: JourneyRequest };
export type ToolCall = { id: string; type: 'function'; function: { name: string; arguments: string } };
export type Message = {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_calls?: ToolCall[];
  tool_call_id?: string;
  // Some providers require these to be forwarded unchanged after tool calls.
  reasoning_details?: unknown;
};
export type ToolResult = {
  ok: boolean;
  source?: string;
  retrievedAt?: string;
  data?: unknown;
  error?: string;
  code?: string;
};
