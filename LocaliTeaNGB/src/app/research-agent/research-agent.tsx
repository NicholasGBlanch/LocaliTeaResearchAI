'use client';
import { useRef, useState } from 'react';
import type { AgentResult } from '@/lib/research-agent/types';
import styles from './research-agent.module.css';
import JourneyPlanner from './journey-planner';
import type { MapDestination } from '@/lib/research-agent/map-destination';

const samples = [
  'Find Zurich, Switzerland, and identify its coordinates and time zone for my travel plan.',
  'Find the next public transport connections from Zurich Flughafen to Zurich HB. Include sources and tell me whether ticket prices are available.',
  'Find Geneva, Switzerland, and Zurich, Switzerland, and compare their time zones using location lookups.',
];
function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a'); link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export default function ResearchAgent({ initialDestination = null }: { initialDestination?: MapDestination | null }) {
  const [prompt, setPrompt] = useState(samples[0]);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<AgentResult | null>(null);
  const [error, setError] = useState('');
  const controller = useRef<AbortController | null>(null);
  async function run(event: React.FormEvent) {
    event.preventDefault(); if (busy) return;
    setBusy(true); setError(''); setResult(null);
    controller.current = new AbortController();
    try {
      const response = await fetch('/api/research-agent/run', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, allowExternalRequests: consent }), signal: controller.current.signal,
      });
      const data = await response.json();
      if (data.trace) setResult(data);
      if (!response.ok) setError(data.error || 'The run could not finish.');
    } catch (problem) {
      setError(problem instanceof Error && problem.name === 'AbortError' ? 'Run cancelled. No complete trace was received; a model request already sent may still be billed.' : 'Could not reach the agent. Check the terminal and try again.');
    } finally { setBusy(false); controller.current = null; }
  }
  function exportMarkdown() {
    if (!result) return;
    const lines = [
      '# LocaliTea Agent Execution Trace', '',
      `Run: ${result.trace.runId}`, `Mode: ${result.trace.mode}`, `Status: ${result.trace.status}`,
      `Checkpoint tool evidence: ${result.trace.checkpointEvidence ? 'Yes — live tool result followed by model response; review accuracy before submission.' : 'No — this run is not a completed live tool demonstration.'}`,
      '', '## Execution events', '',
      ...result.trace.events.flatMap(event => [`### ${event.sequence}. ${event.type}`, event.at, '', '```json', JSON.stringify(event.data, null, 2), '```', '']),
      '## Final response', '', result.answer || result.error || '(No final response)',
    ];
    download(`LocaliTea-trace-${result.trace.runId}.md`, lines.join('\n'), 'text/markdown');
  }
  return <main id="main" className={styles.page}>
    <div className={styles.eyebrow}>LOCALITEA · TRAVEL PLANNER</div>
    <h1>Research the journey.</h1>
    <p className={styles.intro}>Plan a journey from your starting city to a Swiss destination. Compare transport options, see estimated travel times, and follow ticket links.</p>
    <JourneyPlanner key={initialDestination ? `${initialDestination.countryCode}:${initialDestination.name}` : 'manual'} initialDestination={initialDestination} />
    <details className={styles.basic}><summary>Ask a separate research question</summary>
    <div className={styles.grid}>
      <section className={styles.panel} aria-labelledby="question-heading">
        <h2 id="question-heading">Where do you want to go?</h2>
        <p>Look up city locations, time zones, or individual Swiss transit connections. For a complete route draft, use the trip form above.</p>
        <form onSubmit={run}>
          <label htmlFor="research-question">Your travel question</label>
          <textarea id="research-question" value={prompt} onChange={event => setPrompt(event.target.value)} maxLength={2000} required rows={5} disabled={busy} />
          <div className={styles.samples} aria-label="Example questions">{samples.map((sample, i) => <button key={sample} type="button" disabled={busy} onClick={() => setPrompt(sample)}>{['Location lookup', 'Airport transfer', 'Compare cities'][i]}</button>)}</div>
          <label className={styles.consent}><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} disabled={busy} />
            <span>Allow this request to be sent to OpenRouter and public lookup services. The trace will include my question and tool results. I will use a city or station instead of a private home address.</span>
          </label>
          <div className={styles.actions}>
            <button className={styles.primary} disabled={busy || !consent || !prompt.trim()} type="submit">{busy ? 'Researching…' : 'Run research'}</button>
            {busy && <button type="button" onClick={() => controller.current?.abort()}>Cancel</button>}
          </div>
        </form>
        <p className={styles.small}>Uses your server-side OpenRouter key. A run can make up to five model requests and four tool calls. Requests and traces are not saved by this feature; provider retention policies still apply.</p>
      </section>
      <section className={styles.panel} aria-labelledby="answer-heading" aria-live="polite">
        <h2 id="answer-heading">Research result</h2>
        {busy && <p role="status">The model is selecting tools and reviewing their results. This can take up to 100 seconds.</p>}
        {error && <p role="alert" className={styles.error}>{error}</p>}
        {!result && !busy && !error && <p className={styles.empty}>Your answer and source results will appear here. Try the location lookup first.</p>}
        {result && <>
          <p className={styles.badge}>{result.trace.status.replaceAll('_', ' ')} · {result.trace.mode === 'live' ? 'Live mode' : 'TEST FIXTURE'}</p>
          <p className={styles.answer}>{result.answer || 'No final answer was produced. Review the error and trace below.'}</p>
          <p className={styles.small}>{result.trace.checkpointEvidence ? 'This run includes a successful live tool result and a final model response. Review the answer before submitting.' : 'This run does not yet provide a complete live tool-use demonstration. Try a specific location question.'}</p>
          <div className={styles.actions}>
            <button type="button" onClick={exportMarkdown}>Download trace (.md)</button>
            <button type="button" onClick={() => download(`LocaliTea-trace-${result.trace.runId}.json`, JSON.stringify(result.trace, null, 2), 'application/json')}>Download JSON</button>
          </div>
        </>}
      </section>
    </div>
    {result && <section className={styles.panel} aria-labelledby="trace-heading">
      <h2 id="trace-heading">Execution trace</h2>
      <p className={styles.small}>Run {result.trace.runId}. Tool results below are exactly the normalized observations passed back to the model. Credentials and hidden reasoning are excluded. Review the content before sharing.</p>
      <ol className={styles.trace}>{result.trace.events.map(event => <li key={event.sequence}>
        <details open={['tool.selected', 'tool.finished', 'agent.final_response'].includes(event.type)}>
          <summary><strong>{event.type}</strong> <time dateTime={event.at}>{new Date(event.at).toLocaleTimeString()}</time></summary>
          <pre>{JSON.stringify(event.data, null, 2)}</pre>
        </details>
      </li>)}</ol>
    </section>}
    </details>
    <details className={styles.panel}>
      <summary>Project status and architecture</summary>
      <p><strong>Implemented:</strong> tool-using model loop, three read-only tools, structured Switzerland journey cards, flight-search links and labeled duration estimates, reusable research instructions, consent gate, bounded execution, and an exportable run trace.</p>
      <p><strong>Planned:</strong> MCP transport, connection-checking subagent, live flight offers and ride quotes, persistent memory, and approval checks for future sensitive actions.</p>
      <a href="/research-agent-architecture.svg" target="_blank" rel="noreferrer">Open architecture diagram</a>
    </details>
  </main>;
}
