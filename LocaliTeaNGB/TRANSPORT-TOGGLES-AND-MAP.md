# Strict transport toggles and the existing Swiss map

## Install

1. Stop LocaliTea with Ctrl+C.
2. Extract the ZIP contents into C:\Users\nicho\Downloads\LocaliTeaNGB, merging folders and replacing matching files.
3. Keep your existing .env.local and API key. No dependency reinstall is required.
4. Run npm run dev, open http://localhost:3000/research-agent and refresh the page.

This update includes the earlier journey planner and OpenRouter request fix as well as the new map integration.

## Transport choices

The form now has six independent On/Off switches: Air transport, Train transport, Bus transport, Other public transport, Car rides, and Walking.

Off is strict. Public-source query categories are restricted, returned sections are independently checked, and the model cannot re-enable a method that the traveler disabled. Disabled methods do not appear as fallback suggestions. Walking sections that are switched off become explicit gaps or are replaced with an enabled, successfully routed private-car leg. No disabled leg remains in the returned itinerary.

At least one method must be enabled. When enabled methods cannot cover a trip, the UI displays unresolved legs and a partial duration. Changing any trip field or toggle clears the old route and map until Find my route is run again.

## Existing Swiss map

The planner embeds the existing /maps/switzerland/index.html atlas beside the route cards. It reuses the same Leaflet instance, country outline, language colors, settlement data and rail-network files already used in LocaliTea. It does not create a separate replacement Swiss map.

Click Show on map on a card to focus its leg. Click a mapped segment to select its card. Fit map restores the Swiss view. Larger map uses the browser's fullscreen mode. On narrow screens the map sits above the cards.

Only ground-route parts inside the Swiss country polygon are drawn. Foreign origin-to-airport legs remain in the cards but are not plotted on the Swiss map. International flight lines are shortened to enter from just outside the map and end at their landing airport; the overseas departure point never expands the map. Basel EuroAirport is physically in France, so its landing point is shown just outside the border while foreign ground sections remain clipped.

## Geometry and uncertainty

- Road and walking geometry returned by OSRM is drawn as a solid line. This represents a road-network route, not traffic conditions or guaranteed ride availability.
- Rail paths follow the existing FOT rail infrastructure snapshot where a connected path can be found between the stops. They remain dashed because matching a network path does not verify the exact train track or current passenger alignment.
- Bus geometry may use a road path between the verified stops. That is an approximate bus shape and is dashed.
- Where detailed geometry is unavailable, a dashed connection line is used and its tooltip/details identify the approximation. Other public modes are not converted to private-car journeys to obtain a route.
- Flight lines show approximate direction only, not a real flight track or a verified flight offer.

Clipping uses the actual Swiss polygon, including its holes and non-convex borders, rather than a rectangular map extent. Lines are colored separately for air, train, bus, other public transit, car and walking. Source labels and approximate-geometry explanations remain in the cards and map legend.

## Checks

All 122 unit tests passed, including 38 agent/planner/map tests. TypeScript and changed-file lint passed. Production compilation passed. Live planning-tool output with private cars disabled preserved the missing Wappingers Falls-to-Newark leg as a gap and produced a shortened incoming flight line, Swiss rail features (including a network path for Bern–Interlaken) and returned walking geometry.

No authenticated LLM run is claimed from this environment without your local key. The map bridge was tested for same-origin/frame validation, but interactive visual browser QA remains to be checked on your computer because the available Chromium process could not launch here.

MCP, a connection-checking subagent, persistent agent memory, live flight offers and ride quotes remain planned.
