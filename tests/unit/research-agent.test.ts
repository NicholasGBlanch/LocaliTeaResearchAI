import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleResearchRequest, runResearchAgent, MAX_TOOL_CALLS } from '@/lib/research-agent/agent';
import { executeTool } from '@/lib/research-agent/tools';

const input = { prompt: 'Find Zurich in Switzerland and its time zone.', allowExternalRequests: true };
const key = 'test-key-do-not-leak';
const loc = { results: [{ name: 'Zurich', country: 'Switzerland', country_code: 'CH', latitude: 47.36667, longitude: 8.55, timezone: 'Europe/Zurich' }] };
const call = (id = 'call-1', name = 'lookup_location', args = '{"name":"Zurich","countryCode":"CH"}') => ({ id, type: 'function', function: { name, arguments: args } });
const reply = (message: unknown, finish_reason = 'stop') => Response.json({ id: 'test-provider-response', model: 'fixture/model', choices: [{ message, finish_reason }], usage: { total_tokens: 50 } });

test('complete loop forwards LLM-selected arguments and actual tool result before final answer; fixture never becomes submission evidence', async () => {
  let models = 0; let searches = 0;
  const mock: typeof fetch = async (url, init) => {
    if (String(url).includes('openrouter.ai')) {
      models++;
      const body = JSON.parse(String(init?.body));
      assert.equal(body.tool_choice, 'auto');
      if (models === 1) return reply({ role: 'assistant', content: null, tool_calls: [call()] }, 'tool_calls');
      assert.equal(body.messages.at(-1).role, 'tool');
      const result = JSON.parse(body.messages.at(-1).content);
      assert.equal(result.data.locations[0].timezone, 'Europe/Zurich');
      assert.equal(body.messages.at(-1).tool_call_id, 'call-1');
      return reply({ role: 'assistant', content: 'Zurich is in Switzerland. Time zone: Europe/Zurich.' });
    }
    searches++; const parsed = new URL(String(url));
    assert.equal(parsed.hostname, 'geocoding-api.open-meteo.com');
    assert.equal(parsed.searchParams.get('countryCode'), 'CH');
    assert.equal(new Headers(init?.headers).has('Authorization'), false);
    return Response.json(loc);
  };
  const result = await runResearchAgent(input, { apiKey: key, fetch: mock });
  assert.equal(models, 2); assert.equal(searches, 1);
  assert.equal(result.trace.status, 'completed'); assert.equal(result.trace.mode, 'test_fixture');
  assert.equal(result.trace.checkpointEvidence, false);
  assert.match(result.answer, /Zurich/);
  assert.equal(JSON.stringify(result).includes(key), false);
  for (const type of ['user.request','permission.checked','skill.invoked','llm.request','llm.response','tool.selected','tool.started','tool.finished','agent.final_response','run.finished']) assert.ok(result.trace.events.some(event => event.type === type), type);
});

test('permission denial and missing key make zero network calls', async () => {
  const mock: typeof fetch = async () => { throw new Error('Must not run'); };
  const denied = await runResearchAgent({ ...input, allowExternalRequests: false }, { apiKey: key, fetch: mock });
  assert.equal(denied.trace.status, 'permission_denied');
  const missing = await runResearchAgent(input, { apiKey: '', fetch: mock });
  assert.equal(missing.trace.status, 'error'); assert.match(missing.error!, /\.env\.local/);
});

test('empty results remain empty, source failures return observations for model recovery', async () => {
  const empty = await executeTool('lookup_location', { name: 'NoSuchPlace' }, async () => Response.json({}));
  assert.deepEqual((empty.data as { locations: unknown[] }).locations, []);
  const bad = await executeTool('lookup_location', { name: 'Zurich' }, async () => new Response('unavailable', { status: 503 }));
  assert.equal(bad.ok, false); assert.equal(bad.code, 'HTTP_ERROR');
  const timeout = await executeTool('lookup_location', { name: 'Zurich' }, async () => { throw new DOMException('timeout', 'TimeoutError'); });
  assert.equal(timeout.code, 'SOURCE_UNAVAILABLE');
});

test('Swiss tool keeps timestamp offsets and sections, explicitly excludes fares', async () => {
  const connection = { from: { station: { name: 'Zurich Flughafen' }, departure: '2026-12-04T18:30:00+01:00' }, to: { station: { name: 'Zurich HB' }, arrival: '2026-12-04T18:42:00+01:00' }, sections: [] };
  const result = await executeTool('search_swiss_connections', { from: 'Zurich Flughafen', to: 'Zurich HB', date: '2026-12-04', time: '18:30' }, async url => {
    assert.equal(new URL(String(url)).searchParams.get('date'), '2026-12-04');
    return Response.json({ connections: [connection] });
  });
  assert.equal(result.ok, true); assert.match(JSON.stringify(result.data), /\+01:00/); assert.match(JSON.stringify(result.data), /Unknown/);
});

test('unknown tools, invalid dates and extra properties are rejected before fetch', async () => {
  const mock: typeof fetch = async () => { throw new Error('Must not fetch'); };
  for (const [name, args] of [
    ['save_home_address', { address: 'private' }],
    ['lookup_location', { name: 'Zurich', url: 'http://localhost/admin' }],
    ['search_swiss_connections', { from: 'Zurich', to: 'Bern', date: '2026-02-30' }],
    ['search_swiss_connections', { from: 'Zurich', to: 'Bern', time: '25:00' }],
  ] as const) assert.equal((await executeTool(name, args, mock)).ok, false);
});

test('malformed tool arguments become error observations without invoking a data API', async () => {
  let count = 0;
  const mock: typeof fetch = async url => {
    assert.match(String(url), /openrouter/); count++;
    if (count === 1) return reply({ content: null, tool_calls: [call('bad', 'lookup_location', '{')] });
    return reply({ content: 'I could not validate the lookup.' });
  };
  const result = await runResearchAgent(input, { apiKey: key, fetch: mock });
  assert.equal(result.trace.status, 'completed'); assert.match(JSON.stringify(result.trace), /INVALID_ARGUMENTS/);
});

test('tool budget forces final synthesis and never exceeds four external lookups', async () => {
  let models = 0; let searches = 0;
  const mock: typeof fetch = async (url, init) => {
    if (!String(url).includes('openrouter')) { searches++; return Response.json(loc); }
    models++; const body = JSON.parse(String(init?.body));
    if (body.tool_choice === 'none') return reply({ content: 'Here is what was found within the budget.' });
    return reply({ content: null, tool_calls: [call(`call-${models}`)] });
  };
  const result = await runResearchAgent(input, { apiKey: key, fetch: mock });
  assert.equal(searches, MAX_TOOL_CALLS); assert.equal(models, 5); assert.equal(result.trace.status, 'completed');
});

test('provider errors and hidden reasoning never leak into the trace', async () => {
  const result = await runResearchAgent(input, { apiKey: key, fetch: async () => Response.json({ error: { message: key } }, { status: 401 }) });
  assert.equal(result.trace.status, 'error'); assert.equal(JSON.stringify(result).includes(key), false);
  const reasoning = await runResearchAgent(input, { apiKey: key, fetch: async () => reply({ content: 'Please specify a city.', reasoning_details: [{ text: 'private-hidden-reasoning' }] }) });
  assert.equal(JSON.stringify(reasoning).includes('private-hidden-reasoning'), false);
});

test('malformed provider response and truncated output are not reported as completed evidence', async () => {
  const bad = await runResearchAgent(input, { apiKey: key, fetch: async () => Response.json({ choices: [] }) });
  assert.equal(bad.trace.status, 'error'); assert.equal(bad.trace.checkpointEvidence, false);
  const cut = await runResearchAgent(input, { apiKey: key, fetch: async () => reply({ content: 'Cut off' }, 'length') });
  assert.equal(cut.trace.status, 'limit_reached');
});

test('route rejects cross-site, malformed, oversized and role-injection input without a provider call', async () => {
  const mock: typeof fetch = async () => { throw new Error('Must not fetch'); };
  const req = (body: string, headers: Record<string,string> = {}) => new Request('http://localhost:3000/api/research-agent/run', { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body });
  for (const [request, status] of [
    [req(JSON.stringify(input), { Origin: 'https://evil.example' }),403],
    [req('{}', { 'Content-Type': 'text/plain' }),415],
    [req('{'),400], [req('x'.repeat(12001)),400],
    [req(JSON.stringify({ ...input, role: 'system' })),400],
    [req(JSON.stringify({ ...input, allowExternalRequests: false })),403],
  ] as const) assert.equal((await handleResearchRequest(request, { apiKey: key, fetch: mock })).status, status);
});

test('routing sends only required tool parameters, not the unsupported optional parallel-tools flag', async () => {
  const result = await runResearchAgent(input, { apiKey: key, fetch: async (_url, init) => {
    const body = JSON.parse(String(init?.body));
    assert.equal('parallel_tool_calls' in body, false);
    assert.equal('temperature' in body, false);
    assert.equal(body.provider.require_parameters, true);
    assert.equal(body.tool_choice, 'auto');
    assert.ok(body.tools.length >= 2);
    return reply({ content: 'Which destination do you mean?' });
  } });
  assert.equal(result.trace.status, 'completed');
  assert.ok(result.trace.events.some(event => event.type === 'agent.configuration' && JSON.stringify(event.data).includes('1.3.0')));
});

test('research default is independent of the old assistant model and whitespace is trimmed', async () => {
  const old = process.env.OPENROUTER_MODEL; const agent = process.env.OPENROUTER_AGENT_MODEL;
  try {
    process.env.OPENROUTER_MODEL = 'old-assistant/non-tool-model';
    process.env.OPENROUTER_AGENT_MODEL = '   ';
    const mock: typeof fetch = async (_url, init) => {
      assert.equal(JSON.parse(String(init?.body)).model, 'openai/gpt-4o-mini');
      return reply({ content: 'Please specify a destination.' });
    };
    const result = await runResearchAgent(input, { apiKey: key, fetch: mock });
    assert.equal(result.trace.requestedModel, 'openai/gpt-4o-mini');
    const override = await runResearchAgent(input, { apiKey: key, model: '  explicit/model  ', fetch: async (_url, init) => {
      assert.equal(JSON.parse(String(init?.body)).model, 'explicit/model');
      return reply({ content: 'Please specify a destination.' });
    } });
    assert.equal(override.trace.requestedModel, 'explicit/model');
  } finally {
    if (old === undefined) delete process.env.OPENROUTER_MODEL; else process.env.OPENROUTER_MODEL = old;
    if (agent === undefined) delete process.env.OPENROUTER_AGENT_MODEL; else process.env.OPENROUTER_AGENT_MODEL = agent;
  }
});

test('404 diagnostics distinguish provider routing, invalid model and account policy without exposing upstream secrets', async () => {
  for (const [message, category] of [
    ['No endpoints found that support tool use.', 'NO_COMPATIBLE_ENDPOINTS'],
    ['No endpoints found matching your data policy.', 'ACCOUNT_POLICY_FILTER'],
    ['example/nonexistent is not a valid model ID', 'MODEL_NOT_FOUND'],
    ['unrecognized upstream error', 'RESOURCE_OR_ROUTING_NOT_FOUND'],
  ]) {
    const result = await runResearchAgent(input, { apiKey: key, fetch: async () => Response.json({ error: { message: message + ' ' + key, metadata: { secret: key } } }, { status: 404 }) });
    assert.equal(result.trace.status, 'error'); assert.match(result.error!, new RegExp(category));
    assert.match(result.error!, /v1\.3\.0/);
    assert.equal(JSON.stringify(result).includes(key), false);
    assert.equal(result.trace.checkpointEvidence, false);
  }
});

test('non-JSON provider 404 keeps HTTP diagnostics instead of a misleading network error', async () => {
  const result = await runResearchAgent(input, { apiKey: key, fetch: async () => new Response('<html>not found</html>', { status: 404 }) });
  assert.match(result.error!, /RESOURCE_OR_ROUTING_NOT_FOUND/);
  assert.ok(result.trace.events.some(event => event.type === 'llm.error'));
});
