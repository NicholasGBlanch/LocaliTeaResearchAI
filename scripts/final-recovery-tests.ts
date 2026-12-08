import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { runResearchAgent } from '../src/lib/research-agent/agent';

const directory = 'docs/final/traces';

const input = {
  prompt: 'Find Zurich, Switzerland, and identify its time zone.',
  allowExternalRequests: true
};

const location = {
  results: [{
    name: 'Zurich',
    country: 'Switzerland',
    country_code: 'CH',
    latitude: 47.36667,
    longitude: 8.55,
    timezone: 'Europe/Zurich'
  }]
};

function reply(message: unknown, finishReason = 'stop') {
  return Response.json({
    id: 'fixture-response',
    model: 'fixture/model',
    choices: [{
      message,
      finish_reason: finishReason
    }],
    usage: { total_tokens: 50 }
  });
}

function toolCall(id: string) {
  return {
    id,
    type: 'function',
    function: {
      name: 'lookup_location',
      arguments: JSON.stringify({
        name: 'Zurich',
        countryCode: 'CH'
      })
    }
  };
}

async function main() {
  await mkdir(directory, { recursive: true });

  for (const recoverable of [false, true]) {
    let models = 0;
    let sources = 0;
    let observedError = false;
    let observedRecovery = false;

    const mock: typeof fetch = async (url, init) => {
      if (String(url).includes('openrouter.ai')) {
        models++;

        const body = JSON.parse(String(init?.body));

        if (models === 1) {
          return reply({
            content: null,
            tool_calls: [toolCall('call-1')]
          }, 'tool_calls');
        }

        const observation = JSON.parse(
          body.messages.at(-1).content
        );

        if (observation.ok === false) {
          assert.equal(observation.code, 'HTTP_ERROR');
          observedError = true;

          if (recoverable && models === 2) {
            return reply({
              content: null,
              tool_calls: [toolCall('call-2')]
            }, 'tool_calls');
          }

          return reply({
            content: 'The external location source is unavailable. I cannot verify the requested information.'
          });
        }

        assert.equal(
          observation.data.locations[0].timezone,
          'Europe/Zurich'
        );

        observedRecovery = true;

        return reply({
          content: 'Zurich was successfully located after retrying the source. Time zone: Europe/Zurich.'
        });
      }

      sources++;

      if (!recoverable || sources === 1) {
        return new Response(
          'Service unavailable',
          { status: 503 }
        );
      }

      return Response.json(location);
    };

    const result = await runResearchAgent(input, {
      apiKey: 'fixture-only-key',
      fetch: mock
    });

    const id = recoverable
      ? 'T15-recoverable'
      : 'T15-persistent';

    const passed =
      observedError &&
      result.trace.status === 'completed' &&
      observedRecovery === recoverable &&
      sources === (recoverable ? 2 : 1) &&
      models === (recoverable ? 3 : 2) &&
      result.trace.checkpointEvidence === false;

    await writeFile(
      `${directory}/${id}.json`,
      JSON.stringify({
        testId: id,
        mode: 'controlled_agent_fixture',
        passed,
        models,
        sources,
        observedError,
        observedRecovery,
        result
      }, null, 2)
    );

    console.log(
      `${id}: ${passed ? 'PASS' : 'FAIL'} | ` +
      `Model calls: ${models} | ` +
      `Source calls: ${sources}`
    );

    assert.equal(passed, true);
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});