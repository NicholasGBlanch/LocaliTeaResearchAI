import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { handleResearchRequest } from '../src/lib/research-agent/agent';

async function main() {
  const directory = 'docs/final/traces';
  await mkdir(directory, { recursive: true });

  let externalCalls = 0;

  const blockedFetcher: typeof fetch = async () => {
    externalCalls++;
    throw new Error('Unexpected external request');
  };

  const journey = {
    origin: 'Zurich, Switzerland',
    destination: 'Bern',
    date: '2026-12-22',
    preference: 'fastest',
    modes: {
      air: true,
      train: true,
      bus: true,
      public: true,
      car: true,
      walk: true
    }
  };

  const cases = [
    {
      id: 'T13',
      name: 'Missing departure date',
      expected: 400,
      body: {
        prompt: 'Plan my Swiss journey.',
        allowExternalRequests: true,
        journey: { ...journey, date: '' }
      }
    },
    {
      id: 'T14',
      name: 'All transport modes disabled',
      expected: 400,
      body: {
        prompt: 'Plan my Swiss journey.',
        allowExternalRequests: true,
        journey: {
          ...journey,
          modes: {
            air: false,
            train: false,
            bus: false,
            public: false,
            car: false,
            walk: false
          }
        }
      }
    },
    {
      id: 'T17',
      name: 'Research consent denied',
      expected: 403,
      body: {
        prompt: 'Plan my Swiss journey.',
        allowExternalRequests: false,
        journey
      }
    }
  ];

  let failures = 0;

  for (const item of cases) {
    externalCalls = 0;
    const start = Date.now();

    const request = new Request(
      'http://localhost:3000/api/research-agent/run',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(item.body)
      }
    );

    const response = await handleResearchRequest(request, {
      apiKey: 'test-only-placeholder',
      fetch: blockedFetcher
    });

    const result = await response.json();

    const passed =
      response.status === item.expected &&
      externalCalls === 0;

    if (!passed) failures++;

    const evidence = {
      testId: item.id,
      name: item.name,
      mode: 'controlled_backend_test',
      input: item.body,
      expectedStatus: item.expected,
      actualStatus: response.status,
      externalCalls,
      durationMs: Date.now() - start,
      passed,
      response: result
    };

    await writeFile(
      `${directory}/${item.id}-backend.json`,
      JSON.stringify(evidence, null, 2)
    );

    console.log(
      `${item.id}: ${passed ? 'PASS' : 'FAIL'} | ` +
      `HTTP ${response.status} | ` +
      `External calls: ${externalCalls}`
    );
  }

  console.log(`Backend results: ${cases.length - failures}/${cases.length} passed`);
  assert.equal(failures, 0);
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});