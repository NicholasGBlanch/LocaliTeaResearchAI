# LocaliTea Switzerland Journey Planner

## Install this update

1. Stop your LocaliTea server with Ctrl+C.
2. Extract this ZIP's contents into your existing project folder:
   C:\Users\nicho\Downloads\LocaliTeaNGB
   Merge the folders and replace matching files.
3. Keep your existing .env.local and API key. This ZIP contains no credentials or environment files.
4. In the VS Code terminal, run:

```powershell
npm run dev
```

No dependency reinstall is needed if LocaliTea already runs. This update adds no npm dependencies and includes the earlier OpenRouter routing fix.

Open http://localhost:3000/research-agent or select Travel Research in LocaliTea's navigation.

## Use the planner

- Enter your starting city and country. Worldwide origins are supported through airport search options.
- Enter a destination city or town in Switzerland. The geocoder enforces the Swiss country filter.
- Choose your departure date.
- Choose what matters most: fastest, fewest transfers, or cheapest. This is required; the planner does not silently select a preference.
- Approve the external lookups and click Find my route.

The first version assumes one adult traveling one way. It researches air search candidates, then train connections, mixed buses and other public transport, and finally car/walking gaps. A Swiss domestic journey can use a ground route without adding a flight.

Results are grouped into Air transport, Train transport, Bus transport, and Car rides, plus Walking and Other public transport when needed. Each segment shows its position in the journey, route, time, estimate/timetable status, source details, and ticket or directions links. Car alternatives are marked as alternatives and are excluded from the total.

The basic research chat remains under Ask a separate research question. Trace downloads remain available for both flows.

## What the estimates mean

Flight options are dated Google Flights searches to compare and book through its listed travel partners. They are not live offers; an airport's presence in the catalogue does not verify a direct flight. Indicative air duration uses great-circle distance divided by 800 km/h, plus 45 minutes. The draft also budgets 2.5 hours before takeoff and 1 hour after landing. Unknown flight layovers are not included.

Swiss public-transport examples are queried for the chosen date after 12:00 Europe/Zurich. Because no flight is selected, these are not a verified connection to your flight's actual arrival. Recheck the arrival date/time and departure on SBB before booking. Train/bus tickets link to SBB's purchasing page; enter the displayed stops, date and time there.

Road and short-walk estimates use OSRM/OpenStreetMap where available, without live traffic. Unverified origin public transport is linked to transit directions before suggesting a taxi or private car. Walking additions are intended for short gaps; check luggage and accessibility needs. No Uber or taxi availability or price is claimed.

No fares are fabricated. If cheapest is selected, the planner explains that it cannot certify the cheapest option without prices, and supplies booking links to compare. When a source fails or returns no usable results, the affected leg is marked unverified and its time is excluded from the total. A partial total is labeled partial.

## Model configuration

Your existing OPENROUTER_API_KEY remains server-side in .env.local. If needed, select a tool-capable model:

```env
OPENROUTER_AGENT_MODEL=openai/gpt-4o-mini
```

Restart after changing it. The research model is separate from OPENROUTER_MODEL used by the original assistant. The previous unnecessary parallel_tool_calls routing restriction is removed. A run is limited to five model requests, four top-level tool calls and 100 seconds. The journey tool has its own 37-second data budget and fixed source endpoints.

## Data sources

- Open-Meteo / GeoNames: city lookup and time zones.
- OurAirports public-domain snapshot: 3,245 large/medium airports listed as having scheduled service. Snapshot metadata is embedded in src/lib/research-agent/airports.json. It is a source of airport locations, not flight availability.
- Opendata.ch / opentransportdata.swiss: Swiss train and mixed public-transport timetables.
- OSRM / OpenStreetMap, via the FOSSGIS demo service: driving and walking estimates. Prototype use only; the queue permits at most one road request per second per process, with a bounded five-minute cache. A public timetable cache lasts two minutes. For multi-process production, configure a production routing service or shared rate limiter before scaling.
- Google Flights and SBB: external search/purchase destinations.

The application sends only city-level trip inputs to these services after permission. It saves no traveler profile or trip record. Third-party retention policies still apply. Public lookup caches are in process memory and are separate from persistent agent memory, which remains planned.

## Transport toggles and map update

See TRANSPORT-TOGGLES-AND-MAP.md. The form now enforces six independent mode switches and plots the journey on the existing Swiss atlas beside the cards. Disabled methods are never inserted as alternatives. Map geometry is clipped to Switzerland; international flights enter as a shortened line from outside the view. Approximate geometry is dashed and labeled. The current journey tool has a 47-second source/geometry budget within the existing 100-second run limit.
