# LocaliTea Travel Research Agent progress summary

LocaliTea now includes a trip form asking for a starting city and country, Swiss destination city/town, departure date, and route preference. The model can invoke a structured journey tool that researches airport search options, train timetables, mixed bus and other public transport, then walking/private-car gaps. The returned data is displayed in separate air, train, bus, car, walking and local-transit cards with durations, source status and ticket links.

The planner accepts worldwide starting cities and restricts destinations to Switzerland. Flight options are dated search links with explicit duration estimates; they are not live offers. Swiss ground connections use a disclosed timetable reference time and must be checked against the chosen flight's arrival. Unavailable timetables, missing fares and partial durations remain explicit. The chosen date and route preference are enforced against the model's arguments.

The update retains the LLM-driven loop, reusable research instructions, permission checks, fixed source allowlist, execution budgets, trace display, and Markdown/JSON export. The previous OpenRouter compatibility fix is included. Test fixtures are labeled and never presented as completed live model evidence.

A direct live data check found a sample Wappingers Falls-to-Interlaken draft with a Newark-to-Zurich flight-search link, Swiss rail legs, a final walking segment and a driving estimate for the origin gap. This was a source/tool smoke check, not a complete authenticated LLM run. Export the real model-selected trace locally with the configured key for submission.

Planned next: MCP transport, a connection-checking subagent, persistent user-approved memory/retrieval, live flight offers and ride quotes. These remain dashed in the architecture diagram.

The latest update adds six strictly enforced transport toggles and reuses LocaliTea’s existing Swiss atlas beside the result cards. It plots only Swiss ground-route sections, shows international flights entering from outside the map, and labels approximate geometry. Cars-disabled live tool output leaves the unverified foreign airport transfer as an explicit gap. Map clicks and route-card selection share segment identifiers.
