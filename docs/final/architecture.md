# LocaliTea — Final Research Agent Architecture

## Architecture diagram

    User
      |
      v
    Journey Planner UI <----> Browser Local Storage
      |                       Approved preferences
      v
    Research API
      |
      v
    Input and Permission Validation
      |
      v
    Primary Research Agent <----> OpenRouter LLM
      |
      +-------------------------> Reusable Travel Research Skill
      |
      v
    MCP Client
      |
      v
    MCP Server (in-memory transport)
      |
      v
    Research Tools
      |
      +---- Location lookup
      +---- Swiss timetable search
      +---- Multimodal journey planning
      |
      v
    External Sources and Local Map Assets
      |
      v
    Primary Research Agent
      |
      +----> Journey Verification Subagent
      |           |
      |<----------+
      |
      v
    Final Response and Structured Journey
      |
      v
    Route Cards, Interactive Map, Execution Trace

## Component inventory

| Component | Implementation | Status |
|---|---|---|
| Primary agent | src/lib/research-agent/agent.ts | Implemented |
| Research tools | src/lib/research-agent/tools.ts | Implemented |
| Journey planning | src/lib/research-agent/journey.ts | Implemented |
| Map integration | src/lib/research-agent/journey-map.ts | Implemented |
| Reusable skill | src/lib/research-agent/skill.ts | Implemented |
| Verification subagent | src/lib/research-agent/verification-agent.ts | Implemented |
| MCP client | src/lib/research-agent/mcp-client.ts | Implemented |
| MCP server | src/lib/research-agent/mcp-server.ts | Implemented |
| Persistent preferences | src/lib/research-agent/memory.ts | Implemented |
| User interface | src/app/research-agent/journey-planner.tsx | Implemented |
| CLI trace runner | scripts/agent-trace.ts | Implemented |

## Agent execution loop

1. Receive the user request and approved traveler choices.
2. Validate input and external-request consent.
3. Invoke the reusable travel research skill.
4. Request an LLM decision.
5. Validate selected tools and arguments.
6. Discover and execute permitted tools through MCP.
7. Return tool observations to the primary agent.
8. Verify structured journey results when applicable.
9. Continue research within configured execution limits.
10. Return the final response and execution evidence.

The model is responsible for tool selection and observation-based
follow-up queries.

The execution loop limits model calls, tool attempts, and overall
runtime.

## MCP integration

The project uses the official Model Context Protocol SDK.

The client and server communicate through linked in-memory
transports. Tool discovery and invocation use MCP protocol
operations.

This is an actual in-process MCP integration, not a separately
deployed remote MCP service.

Tool discovery, invocation, responses, failures, and durations
are recorded in the execution trace.

## Verification subagent

The Journey Verification Agent performs deterministic structural
checks on returned itineraries.

It validates transportation permissions, destination country,
approved trip constraints, segment identifiers, duration fields,
timestamps, and related consistency properties.

It is a specialized verification component, not a second LLM.

It does not independently verify live ticket availability,
all geographic continuity, or the final natural-language response.

## Persistent memory

Travel preferences can be explicitly saved, loaded, and cleared
through the browser interface.

Stored preferences include origin, route preference, and enabled
transportation modes.

Dates, credentials, and full conversation histories are not stored
by the preference memory component.

Current user selections override saved preferences.

Memory operations are included in browser-exported traces as
client-reported events.

## Permissions

External requests require explicit consent.

The backend validates approved trip parameters and rejects
unauthorized modifications.

Research tools are read-only.

The agent cannot purchase tickets, access private documents,
or directly modify browser preference storage.

## Observability and evaluation

Execution traces record model requests and responses, selected
tools, tool arguments, observations, permission decisions,
skill invocation, verification results, MCP communication,
errors, and timestamps.

Browser memory operations are included where applicable.

The evaluation contains 18 baseline cases, targeted retests,
controlled failure tests, and an additional long-horizon run.

T19 demonstrates sequential model-selected research with later
queries depending on earlier timetable observations.

## Incomplete or limited components

- Live flight availability and fare quotation.
- Complete verified fare optimization.
- Synchronization of ground transport with selected flights.
- Independent validation of final natural-language synthesis.
- Independent remote MCP deployment.
- Comprehensive end-to-end MCP outage testing.
- Broader prompt-injection and hallucination guarantees.
- Server-side or cross-device preference persistence.

These limitations are deliberately disclosed rather than
represented as implemented capabilities.

## Supporting evidence

- evaluation.md
- failure-analysis.md
- trace-metrics.csv
- traces/