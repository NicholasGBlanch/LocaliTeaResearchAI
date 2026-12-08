import { test } from 'node:test';
import assert from 'node:assert/strict';
import { executeMcpTool } from '../../src/lib/research-agent/mcp-client';

function fixture() {
  const events: { type: string; data: unknown }[] = [];
  let calls = 0;

  const record = (type: string, data: unknown) => {
    events.push({ type, data });
  };

  const fetcher: typeof fetch = async () => {
    calls++;

    return Response.json({
      results: [{
        name: 'Zurich',
        latitude: 47.3769,
        longitude: 8.5417,
        country: 'Switzerland',
        country_code: 'CH',
        timezone: 'Europe/Zurich'
      }]
    });
  };

  return {
    events,
    record,
    fetcher,
    calls: () => calls,
    signal: new AbortController().signal
  };
}

test('MCP discovers and executes an authorized tool', async () => {
  const f = fixture();

  const result = await executeMcpTool(
    'lookup_location',
    { name: 'Zurich', countryCode: 'CH' },
    f.fetcher,
    f.signal,
    ['lookup_location'],
    f.record
  );

  assert.equal(result.ok, true);
  assert.equal(f.calls(), 1);
  assert.ok(JSON.stringify(result).includes('Zurich'));
});

test('MCP records discovery, request, response and completion', async () => {
  const f = fixture();

  await executeMcpTool(
    'lookup_location',
    { name: 'Zurich' },
    f.fetcher,
    f.signal,
    ['lookup_location'],
    f.record
  );

  assert.deepEqual(
    f.events.map(event => event.type),
    [
      'mcp.started',
      'mcp.tools_discovered',
      'mcp.request',
      'mcp.response',
      'mcp.finished'
    ]
  );
});

test('MCP rejects unauthorized tools before source access', async () => {
  const f = fixture();

  const result = await executeMcpTool(
    'lookup_location',
    { name: 'Zurich' },
    f.fetcher,
    f.signal,
    ['search_swiss_connections'],
    f.record
  );

  assert.equal(result.ok, false);
  assert.equal(f.calls(), 0);
  assert.ok(f.events.some(e => e.type === 'mcp.denied'));
});

test('MCP rejects nonexistent tools', async () => {
  const f = fixture();

  const result = await executeMcpTool(
    'read_api_key',
    {},
    f.fetcher,
    f.signal,
    ['lookup_location'],
    f.record
  );

  assert.equal(result.ok, false);
  assert.equal(f.calls(), 0);
});

test('MCP rejects invalid argument structure', async () => {
  const f = fixture();

  const result = await executeMcpTool(
    'lookup_location',
    'Zurich',
    f.fetcher,
    f.signal,
    ['lookup_location'],
    f.record
  );

  assert.equal(result.ok, false);
  assert.equal(f.calls(), 0);
});

test('MCP preserves dispatcher argument validation', async () => {
  const f = fixture();

  const result = await executeMcpTool(
    'lookup_location',
    { name: 'Zurich', unauthorized: true },
    f.fetcher,
    f.signal,
    ['lookup_location'],
    f.record
  );

  assert.equal(result.ok, false);
  assert.equal(f.calls(), 0);

  if (!result.ok) {
    assert.equal(result.code, 'INVALID_ARGUMENTS');
  }
});

test('MCP preserves external source errors', async () => {
  const f = fixture();

  const failingFetcher: typeof fetch = async () => {
    return new Response('Unavailable', { status: 503 });
  };

  const result = await executeMcpTool(
    'lookup_location',
    { name: 'Zurich' },
    failingFetcher,
    f.signal,
    ['lookup_location'],
    f.record
  );

  assert.equal(result.ok, false);

  if (!result.ok) {
    assert.equal(result.code, 'HTTP_ERROR');
  }

  assert.ok(f.events.some(e => e.type === 'mcp.response'));
  assert.ok(f.events.some(e => e.type === 'mcp.finished'));
});

test('MCP preserves empty source results', async () => {
  const f = fixture();

  const emptyFetcher: typeof fetch = async () =>
    Response.json({ results: [] });

  const result = await executeMcpTool(
    'lookup_location',
    { name: 'Nonexistent Swiss Town' },
    emptyFetcher,
    f.signal,
    ['lookup_location'],
    f.record
  );

  assert.equal(result.ok, true);

  if (result.ok) {
    const data = result.data as { locations: unknown[] };
    assert.deepEqual(data.locations, []);
  }
});

test('MCP handles cancelled communication', async () => {
  const f = fixture();
  const controller = new AbortController();

  controller.abort();

  const result = await executeMcpTool(
    'lookup_location',
    { name: 'Zurich' },
    f.fetcher,
    controller.signal,
    ['lookup_location'],
    f.record
  );

  assert.equal(result.ok, false);

  if (!result.ok) {
    assert.equal(result.code, 'MCP_UNAVAILABLE');
  }

  assert.ok(f.events.some(e => e.type === 'mcp.error'));
  assert.ok(f.events.some(e => e.type === 'mcp.finished'));
});