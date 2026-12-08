import { loadEnvConfig } from '@next/env';
import { mkdir, writeFile } from 'node:fs/promises';
import { runResearchAgent } from '../src/lib/research-agent/agent';
loadEnvConfig(process.cwd());
async function main() {
  const args = process.argv.slice(2);
  if (!args.includes('--allow-external')) throw new Error('To send your question to the model and public APIs and save its trace locally, add --allow-external. Use cities/stations instead of private addresses.');
  const prompt = args.filter(arg => arg !== '--allow-external').join(' ') || 'Find Zurich, Switzerland, and identify its coordinates and time zone for my travel plan.';
  if (prompt.length > 2000) throw new Error('Keep the question under 2,000 characters.');
  const result = await runResearchAgent({ prompt, allowExternalRequests: true });
  const directory = 'tmp/agent-traces';
  await mkdir(directory, { recursive: true });
  const prefix = `${directory}/${result.trace.runId}`;
  await writeFile(`${prefix}.json`, JSON.stringify(result.trace, null, 2));
  const markdown = ['# LocaliTea Agent Execution Trace', '', `Run: ${result.trace.runId}`, `Mode: ${result.trace.mode}`, `Status: ${result.trace.status}`, `Checkpoint evidence: ${result.trace.checkpointEvidence}`, '', ...result.trace.events.flatMap(event => [`## ${event.sequence} ${event.type}`, event.at, '', '```json', JSON.stringify(event.data, null, 2), '```', '']), '## Final response', '', result.answer || result.error || '(none)'].join('\n');
  await writeFile(`${prefix}.md`, markdown);
  console.log(result.answer || result.error);
  console.log(`Trace files: ${prefix}.json and ${prefix}.md`);
  if (!result.trace.checkpointEvidence) { console.log('This run is not a complete live tool-use demonstration. Resolve the error or use a tool-requiring request.'); process.exitCode = 1; }
}
main().catch(() => { console.error('Could not run or save the trace. Check your local setup and --allow-external flag.'); process.exitCode = 1; });
