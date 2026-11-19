// Server-side adapter for the original Travel AI prototype. No browser imports.
import { outputInstructions, validateGuide } from './travel-data';

const systemMessage = `You are a helpful travel culture assistant. Give practical, concise answers tailored to the traveler's question. Clearly distinguish general cultural advice from legal or safety requirements. You have no live travel, visa, law, weather, or restaurant tools. Never claim that you verified current facts. For changing rules, advise checking relevant official government sources before travel. Do not invent citations or specific current requirements.`;
const maximumBodyBytes = 32_000;
type ChatMessage = { role: 'user' | 'assistant'; content: string };
type Options = { apiKey?: string; model?: string; fetch?: typeof fetch };
class RequestError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}
export function assistantJson(value: unknown, status = 200) {
  return Response.json(value, { status, headers: { 'Cache-Control': 'no-store' } });
}
async function readBody(request: Request): Promise<unknown> {
  if (Number(request.headers.get('content-length')) > maximumBodyBytes) {
    throw new RequestError(400, 'Request is too large.');
  }
  const reader = request.body?.getReader();
  if (!reader) throw new RequestError(400, 'Invalid JSON.');
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maximumBodyBytes) {
        await reader.cancel();
        throw new RequestError(400, 'Request is too large.');
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try { return JSON.parse(new TextDecoder().decode(bytes)); }
  catch { throw new RequestError(400, 'Invalid JSON.'); }
}
export async function handleAssistantChat(request: Request, options: Options = {}): Promise<Response> {
  try {
    const origin = request.headers.get('origin');
    const host = request.headers.get('host') || new URL(request.url).host;
    if (origin) {
      let matches = false;
      try { matches = new URL(origin).host === host; } catch { /* Invalid origins are rejected. */ }
      if (!matches) throw new RequestError(403, 'Cross-site requests are not allowed.');
    }
    if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
      throw new RequestError(415, 'Send JSON.');
    }
    const apiKey = options.apiKey ?? process.env.OPENROUTER_API_KEY;
    if (!apiKey?.trim() || apiKey === 'replace_with_your_openrouter_key') {
      throw new RequestError(503, 'Add your OPENROUTER_API_KEY to .env.local next to package.json, then restart npm run dev.');
    }
    const data = await readBody(request);
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new RequestError(400, 'Send messages and traveler context as JSON.');
    const { messages, profile } = data as { messages?: unknown; profile?: unknown };
    if (!Array.isArray(messages) || messages.length < 1 || messages.length > 12 ||
      !messages.every((message: unknown) => message !== null && typeof message === 'object' &&
        'role' in message && (message.role === 'user' || message.role === 'assistant') &&
        'content' in message && typeof message.content === 'string' && message.content.trim().length > 0 && message.content.length <= 4000) ||
      messages.at(-1).role !== 'user') {
      throw new RequestError(400, 'Send 1–12 messages; the last must be your question (up to 4,000 characters).');
    }
    if (profile !== undefined && (!profile || typeof profile !== 'object' || Array.isArray(profile) || Object.values(profile).some(value => typeof value !== 'string' || value.length > 500))) {
      throw new RequestError(400, 'Traveler fields must be text, up to 500 characters each.');
    }
    const upstream = await (options.fetch ?? fetch)('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: options.model || process.env.OPENROUTER_MODEL || 'openai/gpt-4o-mini',
        messages: [{ role: 'system', content: systemMessage + outputInstructions },
          { role: 'user', content: 'Traveler context: ' + JSON.stringify(profile || {}) }, ...messages as ChatMessage[]],
      }),
      signal: AbortSignal.timeout(60_000), cache: 'no-store',
    });
    let response: { choices?: { message?: { content?: unknown } }[]; error?: { message?: string } };
    try { response = await upstream.json(); }
    catch { throw new RequestError(502, 'OpenRouter returned an unreadable response. Please retry.'); }
    if (!upstream.ok) {
      throw new RequestError(502, `OpenRouter returned ${upstream.status}: ${response?.error?.message || 'Check your API key, model, and account.'}`);
    }
    const answer = response?.choices?.[0]?.message?.content;
    if (typeof answer !== 'string' || !answer.trim()) {
      throw new RequestError(502, 'The model returned an empty or unsupported reply. Try another model.');
    }
    try {
      const parsed = JSON.parse(answer.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''));
      return assistantJson({ ...validateGuide(parsed), mode: 'ai' });
    } catch {
      throw new RequestError(502, 'The AI returned an invalid guide. Please retry or choose a model that follows JSON instructions.');
    }
  } catch (error) {
    return assistantJson({ error: error instanceof RequestError ? error.message : 'Could not reach OpenRouter. Check your connection and try again.' }, error instanceof RequestError ? error.status : 502);
  }
}
