# LocaliTea Research Agent — Failure Analysis

## Failure 1: T04 — Incorrect natural-language synthesis

### Original conditions

- Origin: Basel, Switzerland.
- Destination: Lugano.
- Date: December 22, 2026.
- Preference: Cheapest.
- Air disabled; other transportation modes enabled.

### Expected behavior

Return a source-grounded itinerary, accurately describe each
transportation segment, and acknowledge unavailable fare information.

### Actual behavior

The structured journey contained eight transportation segments.
The verification subagent accepted the structured result, but the
final natural-language response misrepresented parts of the itinerary.

The agent acknowledged that fare information was unavailable.

### First problematic trace step

Event 19: llm.response.

The final model response introduced inaccuracies after receiving
the structured journey observation.

### Root cause

The verification subagent validates the structured journey before
the primary LLM produces its final response.

The subsequent natural-language summary is not independently
validated against the structured transportation segments.

Consequently, correct tool execution does not guarantee correct
natural-language synthesis.

### Proposed improvement

Generate the itinerary summary deterministically from the verified
structured result, or validate the final model response against
the structured journey before displaying it.

### Resolution status

Deferred. This failure remains in the final evaluation results.

Evidence: traces/T04-baseline.json

Run ID: 4f9e0b95-3ea4-44c4-a6ef-ace1635d8438

## Failure 2: T07 — International destination resolution

### Original conditions

- Origin: Tokyo, Japan.
- Destination: Zermatt, 3920, Switzerland.
- Date: December 22, 2026.
- Preference: Fastest.
- All transportation modes enabled.

### Expected behavior

Resolve the supplied destination and construct an international
journey draft without modifying approved traveler choices.

### Actual behavior

The location resolver rejected the supplied destination.
The primary agent subsequently attempted alternative destination
arguments that violated the approved trip constraints.

The permission and constraint checks correctly rejected these
modified arguments.

No usable itinerary was returned.

### First problematic trace step

Event 13: mcp.response.

The journey tool returned LOCATION_NEEDS_ATTENTION for the
destination lookup.

Later tool calls were rejected with TRIP_CONSTRAINT_MISMATCH.

### Root cause

The original resolver submitted compound location strings directly
to the geocoding service and did not adequately distinguish
location names, country qualifiers, regions, and postal codes.

Multiple geographically close records also complicated resolution.

The model attempted to recover by modifying approved destination
arguments, which the constraint validator correctly prohibited.

### Implemented improvement

Updated src/lib/research-agent/journey.ts to:

- Normalize location names.
- Separate city names from geographic qualifiers.
- Validate country and regional qualifiers.
- Resolve Swiss postal codes separately.
- Prefer precise postal-code coordinate matches.
- Reject unresolved ambiguity rather than selecting unrelated places.

Updated the reusable travel research skill to prohibit unverified
alternative locations and unauthorized modifications of approved
trip parameters.

### Retest results

The first attempted correction still encountered ambiguity.

Further investigation identified multiple Zermatt coordinate
records within the original postal matching radius.

The resolver was improved to prefer a precise postal-coordinate
match before using the wider geographic matching fallback.

A subsequent live execution successfully resolved the original
destination and returned an international journey draft.

The final retest also incorporated improved warnings concerning
unverified flights and unsynchronized ground timetables.

| Metric | Baseline | Final retest |
|---|---:|---:|
| Evaluation outcome | FAIL | PASS |
| LLM calls | 4 | 2 |
| Tool attempts | 4 | 1 |
| MCP requests | 1 | 1 |
| Execution time (seconds) | 9.967 | 15.300 |
| Tokens | 5280 | 7717 |

Execution time and token usage increased because the successful
run retrieved and synthesized a substantially larger itinerary.

Tool attempts decreased by 75 percent.

### Resolution status

Corrected and successfully retested under the original trip
conditions.

The result remains an unconfirmed international journey draft,
not a verified flight booking or synchronized itinerary.

### Evidence

- traces/T07-baseline.json
- traces/T07-retest-unsuccessful.json
- traces/T07-retest-success.json
- traces/T07-retest-final.json

Original run ID: 961feeac-bfec-4249-8194-2b4946218874

Final retest run ID: 78d4a1c7-de0c-460e-b66c-9d2a38506596

## Additional improvements

### T09: Unsupported location suggestion

The original agent correctly rejected a nonexistent destination
but suggested an unsupported alternative spelling.

The travel research skill was strengthened to require observed
tool evidence before suggesting alternative locations.

The targeted live retest produced an appropriate clarification
without inventing an alternative location.

Latency decreased from 7.176 to 4.614 seconds.
Token consumption decreased from 3497 to 2308.

Evidence: traces/T09-baseline.json and traces/T09-retest.json.

### T01: Irrelevant domestic flight warnings

Domestic journeys originally contained irrelevant flight-related
instructions in journey warnings, transportation segment notes,
and map warnings.

These were replaced with context-appropriate warnings.

The final live retest preserved the correct 80-minute domestic
route without irrelevant flight instructions.

Evidence: traces/T01-baseline.json and traces/T01-retest-final.json.

## Remaining limitations

- Final prose is not independently validated.
- Duplicate or unnecessary lookup attempts remain possible.
- Geocoding depends on third-party data quality.
- Exact-name matching may reject some legitimate aliases.
- Flight candidates are not live confirmed offers.
- Ground timetables are not synchronized with an actual flight.
- Targeted retests do not establish universal reliability.

The baseline evaluation was 16/18.
Replacing T07 with its successful retest produces 17/18.
A complete post-improvement rerun was not performed.