# LocaliTea

This complete project includes the world map and detailed settlement maps for
Argentina, Belgium, Brazil, Mongolia, South Africa and Switzerland, together
with the AI Travel Assistant and the existing LocaliTea website. The maps and
chatbot updates are already merged; no separate patch needs to be installed.
The Explore link opens the world map, and both country-click entry points open
the detailed atlases, including their population and transport controls.

The original saved-trip recommendations for Mongolia, Switzerland and Brazil
use rule-based code (see [Recommendations](#recommendations)). The separate
AI Travel Assistant uses OpenRouter. Adding countries to the map does not add
new destinations to the database-backed trip planner.

## AI Travel Research Agent

The LocaliTea Research Agent researches Switzerland-bound journeys
using an LLM-driven research loop, external transportation tools,
Model Context Protocol (MCP), a reusable research skill, persistent
travel preferences, and a specialized journey verification component.

### Implemented capabilities

- Domestic and international journey research.
- User-controlled transportation permissions.
- Swiss train, bus, public transport, and walking connections.
- International flight-search candidates.
- Interactive Swiss route visualization.
- Persistent browser-based travel preferences.
- MCP tool discovery and execution.
- Structured journey verification.
- Explicit external-request consent.
- Exportable execution traces.
- Sequential, observation-dependent research.

### Running the research agent

Use Node.js 24, the version used during final evaluation.

Install dependencies:

    npm ci

Configure the environment according to the existing environment
variable documentation below.

The research agent requires an OpenRouter API key in .env.local.
Never commit this file or expose API credentials.

The evaluated model was openai/gpt-4o-mini.

Start the application:

    npm run dev

Open http://localhost:3000 and navigate to the research agent.

Supply an origin, Swiss destination, departure date, route
preference, enabled transport modes, and external-request consent.

### Reproducing agent tests

Run the automated regression suite:

    npm test

Run the research-agent-specific tests:

    npm run test:agent

Run TypeScript verification:

    npm run typecheck

Run the production build:

    npm run build

Run a live command-line research demonstration:

    npm run agent:trace -- --allow-external "Find Zurich, Switzerland, and verify its time zone."

Live CLI traces are written to tmp/agent-traces as JSON and Markdown.

The --allow-external flag explicitly authorizes requests to the
model provider and public data sources.

Run controlled backend validation:

    node --import tsx scripts/final-backend-tests.ts

Run controlled upstream failure and recovery tests:

    node --import tsx scripts/final-recovery-tests.ts

Live results may vary because model responses and external
transportation data can change.

### Final evaluation

| Measurement | Result |
|---|---:|
| Baseline normal operation | 5/6 |
| Baseline extreme-case robustness | 11/12 |
| Overall baseline success | 16/18 (88.9%) |
| Updated result after targeted T07 retest | 17/18 (94.4%) |
| Automated regression tests previously passed | 154/154 |
| Long-horizon demonstration | Completed |

The updated success rate incorporates a targeted successful retest,
not a complete rerun of the baseline evaluation.

### Final project documentation

- [Architecture](docs/final/architecture.md)
- [Evaluation results](docs/final/evaluation.md)
- [Failure analysis and improvements](docs/final/failure-analysis.md)
- [Measured execution statistics](docs/final/trace-metrics.csv)
- [Execution trace evidence](docs/final/traces/)

### Research agent limitations

Flight candidates are not verified live flight offers.
International ground timetables are not synchronized with an
actual selected flight. Complete fare optimization is unavailable.

The verification subagent is a deterministic structural verifier,
not a second LLM. Final natural-language summaries are not
independently validated.

MCP operates through in-process client/server communication.
Persistent preferences are stored locally in the browser.

The final documentation distinguishes live executions, controlled
fixtures, component tests, unresolved failures, and targeted retests.

### Run your updated copy on Windows

1. Stop the existing server with Ctrl+C. Extract this ZIP directly into the
   existing `LocaliTea-ryan-incolor` folder containing `package.json`, allowing
   files and folders to merge. `package.json` is at the root of this ZIP.
2. Keep your existing `.env.local` in that same folder. If you extract into a
   separate folder, copy `.env.local` from your working project into it.
3. Open PowerShell and run:

   ```powershell
   cd "C:\Users\nicho\Downloads\LocaliTea-updated\LocaliTea-ryan-incolor"
   npm run dev
   ```

4. Open http://localhost:3000. Click a country on the world map or use its
   search box. Use **AI Travel Assistant** in the navigation for the chatbot.

The dependencies have not changed. For a fresh extraction without an existing
`node_modules` folder, run `npm ci` before `npm run dev`.

Maps work without a database or an API key. The assistant uses your existing
`OPENROUTER_API_KEY`; accounts and trip features still use `DATABASE_URL` and
the original database migrations. No personal environment file is included.
See [map coverage and controls](COUNTRY-MAPS-UPDATE.md) and
[assistant configuration](CHATBOT-SETUP.md).

## Contents

- [Quick start](#quick-start)
- [Environment variables](#environment-variables)
- [Database and migrations](#database-and-migrations)
- [Collecting data](#collecting-data)
- [Sources](#sources)
- [How data is processed](#how-data-is-processed)
- [Recommendations](#recommendations)
- [API](#api)
- [Security and privacy](#security-and-privacy)
- [Tests](#tests)
- [Project layout](#project-layout)
- [Known limitations](#known-limitations)

## Quick start

Requirements: Node 22.18 or newer, and PostgreSQL 14 or newer (developed with
PostgreSQL 18).

```sh
npm ci
# 1. create an empty database, e.g. in psql or pgAdmin:  create database localitea;
# 2. add .env.local (see below), then:
npm run db:migrate      # create or upgrade the schema
npm run collect         # collect data for all three countries (about 2 minutes)
npm run dev             # http://localhost:3000
```

For a production build: `npm run build`, then `npm start`.

## Environment variables

Put these in `.env.local` (git-ignored; never commit it):

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | for accounts and trip features | PostgreSQL connection string, e.g. `postgresql://postgres:<password>@localhost:5432/localitea` |
| `OPENROUTER_API_KEY` | for the AI assistant | Your existing OpenRouter key; keep it server-side in `.env.local`. |
| `OPENROUTER_MODEL` | no | Assistant model identifier; defaults to `openai/gpt-4o-mini`. |
| `SCRAPER_CONTACT` | recommended | A URL or email that identifies who runs the collector. It goes in the `User-Agent` header, as Wikimedia's policy asks. Defaults to the GitHub repository URL. |
| `OVERPASS_ENDPOINTS` | no | Comma-separated Overpass API URLs to try in order. Defaults to overpass-api.de, overpass.kumi.systems and overpass.private.coffee. |
| `TEST_DATABASE_URL` | no | Database for the integration tests. Defaults to `DATABASE_URL` with `_test` added to the database name. |
| `E2E_DATABASE_URL` | no | Database for the end-to-end run. Defaults to `DATABASE_URL` with `_e2e_test` added. |

The original collection sources need no API key. The AI assistant requires the
OpenRouter key above. The browser never receives database or API credentials.

## Database and migrations

Schema changes live in `db/migrations/` and are applied in filename order by
`npm run db:migrate`, which records each file in a `schemaMigrations` table.
Use `npm run db:migrate -- --status` to see what has been applied.

| Migration | What it does |
| --- | --- |
| `0001_schema_v4.sql` | The original v4 schema (previously `db/schema.sql`). |
| `0002_seed_v4.sql` | The original seed data (previously `db/seed.sql`). |
| `0003_mvp_data_pipeline.sql` | Countries vs. cities (`destinations.kind`, `parentId`, `slug`); five MVP cities; `dataSources` and `collectionRuns`; source metadata on `cafes`, `culturalNotes` and `destinationPackingItems`; `destinationClimate`; `sessions`; reusable user preferences (`userPreferences`, `userInterests`, `userAllergens`, `userSafety`); stable `key`s on lookup tables, aligned with the form options; `tripReport` and richer trip result rows; constraints and indexes. |
| `0004_sources_per_packing_item.sql` | Lets several sources support the same packing item; widens Rio de Janeiro's café search area; adds Wikivoyage district pages for Rio and São Paulo. |

**Existing databases.** If you created your database by running the old
`db/schema.sql` and `db/seed.sql` by hand, `db:migrate` detects that and marks
0001 and 0002 as applied before running the rest.

**No destructive changes.** The migrations do not drop tables, columns or
rows. Rows that no longer fit are kept and marked inactive: the three
`PLACEHOLDER` cafés, and lookup values the forms do not offer (for example,
the interests "History" and "Shopping"). The original team-written etiquette
and packing notes are kept and labelled "LocaliTea team note".

**Countries and cities.** A country row (`kind = 'country'`) holds
country-level content: etiquette notes and packing evidence. Each city row
(`kind = 'city'`, `parentId` = its country) holds cafés and climate data, plus
the search centre and radius used to collect them. Trips always point at a
city. MVP cities: Ulaanbaatar; Geneva and Zürich; Rio de Janeiro and São Paulo.
To add a city, insert a `destinations` row with `kind = 'city'`, its
`parentId`, coordinates, `timezone`, `searchRadiusM` and (optionally)
`wikivoyagePage`, then run `npm run collect`.

**Preferences.** Reusable preferences belong to the user (`userPreferences`
plus junction tables) and are the defaults for new trips. Each trip keeps its
own copy (`trip` columns plus `tripInterests`, `tripActivities`,
`tripAllergens` and `tripSafety`), so editing one trip never changes another.
Travel dates and activities are trip-only.

## Collecting data

```sh
npm run collect                          # all supported countries and their cities
npm run collect -- --country brazil      # one country (repeat the flag for more)
npm run collect -- --kind cafes          # only cafes | culture | packing | climate
npm run collect -- --force               # ignore freshness and fetch everything again
```

Each unit of work (one source × one destination × one kind of data) is logged
in `collectionRuns` with its status, counts and any error. A source that fails
does not stop the others, and the command exits with code 1 if anything
failed. Data that is still fresh is skipped (cafés 14 days, etiquette and
packing evidence 30 days, climate normals 180 days), so running it again is
cheap.

The app also collects on its own when a user generates a guide, for that
trip's city and country only:

- **Missing data.** Data the city has never had is collected first. The user
  waits at most 90 seconds; after that the guide is built from what is stored
  and says so, while the collection finishes in the background.
- **Stale data.** Stale data is refreshed in the background after the response
  (Next.js `after()`), so users never wait for it. The guide's "Sources and
  freshness" panel marks it as possibly out of date until the guide is
  updated.
- **Failures and duplicates.** If a source is down, the guide lists a warning
  and uses the stored data. Two collections of the same source and city never
  run at the same time in one server process.

## Sources

| Source | Used for | How it is accessed | Licence |
| --- | --- | --- | --- |
| [OpenStreetMap](https://www.openstreetmap.org) via the Overpass API | Cafés (name, address, website, opening hours, cuisine, outdoor seating, wheelchair access, Wi-Fi, diet tags, alcohol) and nearby parks, galleries, bookshops, viewpoints, public transport and nightlife | Documented public API; one query per city, falling back to other public instances | ODbL 1.0, © OpenStreetMap contributors |
| [Wikivoyage](https://en.wikivoyage.org) | Etiquette ("Respect"), tipping and health passages from country articles; café listings with price tiers from city and district articles | Public `/wiki/` article pages only, at most one request every 1.5 s | CC BY-SA 4.0 |
| [GOV.UK foreign travel advice](https://www.gov.uk/foreign-travel-advice) | "Laws and cultural differences"; health and insurance passages used as packing evidence | Documented GOV.UK Content API | Open Government Licence v3.0 |
| [Open-Meteo](https://open-meteo.com) | Forecast for trips starting within 16 days; monthly normals from the last 10 complete years of daily history | Documented Forecast and Historical Weather APIs (free tier, non-commercial) | CC BY 4.0 |
| [Wikipedia: Mains electricity by country](https://en.wikipedia.org/wiki/Mains_electricity_by_country) | Plug types and voltage | Public `/wiki/` article page | CC BY-SA 4.0 |

**What was checked, and what isn't used.**

- **Robots.txt.** For web pages (Wikivoyage, Wikipedia) it is fetched and
  enforced in code (`src/lib/scraper/robots.ts`, following RFC 9309), before
  any page request. Wikimedia's robots.txt allows `/wiki/` article pages for
  slow, identified bots and disallows the API paths (`/w/`, `/api/`), so only
  article pages are fetched.
- **Documented APIs.** Overpass, Open-Meteo and GOV.UK are used under their
  published usage terms. Their hosts' robots.txt files (for example, Open-Meteo
  disallows `/`) address search crawlers, not callers of their documented APIs.
- **Rejected sources:**
  - The Wikidata SPARQL endpoint: its robots.txt disallows `/sparql`.
  - Google Places: its terms forbid storing results.
  - Yelp: it doesn't cover Mongolia and has restrictive terms.
  - Official tourism sites: not needed for the MVP.
- **Polite access.** Every request carries a descriptive `User-Agent`. Requests
  to each host are sent one at a time with a delay, time out, and are retried
  at most twice, honouring `Retry-After` on 429 responses. Nothing tries to get
  around authentication, CAPTCHAs, rate limits or paywalls.

Attribution for each source is stored in `dataSources` and shown on each guide
and on the Sources & limits page.

## How data is processed

`src/lib/scraper/` fetches, `src/lib/pipeline/` normalizes and stores, and
`src/lib/recommend/` decides what to show.

1. **Parse.** Each connector turns a response into internal records
   (`src/lib/pipeline/types.ts`). Café records carry name, address, city,
   coordinates, website, description, categories, attributes, nearby features,
   price level and price text, source URL, the source's last-edit date, and the
   date the place was last checked on the ground (OSM `check_date`) when
   recorded.
2. **Validate and normalize.**
   - Records without a name or coordinates are rejected and counted.
   - Text is trimmed and decoded, and only absolute http(s) URLs are kept.
   - Addresses are formatted per country, and OSM tags are mapped to
     consistent categories and attributes.
   - Fields a source doesn't provide go into `missingFields` (for example
     `rating`) instead of being guessed.
   - Wikivoyage listings count as cafés only when their name or first sentence
     says so. A "barbecue restaurant…" is not a café, even if a later sentence
     mentions one.
3. **Deduplicate.**
   - **Within a source:** by a stable id (OSM `node/123`, or Wikivoyage article
     plus listing name), with a unique index on `(sourceId, externalId)`, so
     re-running a collection updates rows instead of adding new ones.
   - **Across sources:** a Wikivoyage listing is linked to its OpenStreetMap
     café (`canonicalCafeId`) when their distinctive name words match and they
     are within 150 m. A listing without coordinates is linked only when exactly
     one café in the city has the same name. Linked records are shown as one
     café with both sources.
   - **Etiquette notes:** de-duplicated by a hash of their normalized text.
4. **Store.** Each batch is written in one transaction together with its
   retrieval time. Records that a source no longer returns are marked
   inactive, never deleted. If a source suddenly returns nothing, which usually
   means a page changed, the existing data is kept and the run is marked
   "partial".
5. **Evidence rules.** Packing evidence comes from explicit keyword rules
   (`src/lib/pipeline/categorize.ts`). An example is "tap water" together with
   "unsafe/contaminated/filter". The matching sentence is stored and shown as a
   quote. Seasonal phrases such as "between April and October" limit the
   evidence to those months.

## Recommendations

Generating a guide (`POST /api/trips/:id/results`) collects any missing data
(see [Collecting data](#collecting-data)), runs the rules below, and stores
the outcome in `tripReport`, `tripCafeRecommendation` and `tripPackingItem`. A saved guide doesn't change
until it is generated again.

`tripReport.inputsHash` records which trip inputs the guide was built from.
If the trip is edited afterwards, the guide is flagged as outdated, with an
"Update my guide" button. Regenerating keeps the checkmarks of packing items
that are still suggested.

**Cafés** (`src/lib/recommend/cafes.ts`). A preference only affects a café
that has data about it; unknown values never count for or against a café.

| Preference | Rule |
| --- | --- |
| Interests | Coffee & tea: OSM cuisine or a listing mentioning coffee or tea. Food & baking: bakery, breakfast or light meals. Art & design: gallery or art museum within 200 m. Books & quiet corners: bookshop or library within 60 m. Nature: park within 150 m, or outdoor seating. Photography: viewpoint within 300 m. |
| Price range | Only for cafés with a Wikivoyage price tier (Budget, Mid-range, Splurge). A café above your range is ranked lower; one within it is ranked higher. |
| Alcohol | No: cafés listed as serving alcohol are ranked lower. Yes: they are noted. Skip: ignored. |
| Safety | Step-free: OSM wheelchair tag. Well-connected: station, subway or tram stop within 300–400 m, otherwise a bus stop within 150 m. Quieter spaces: no bars, pubs or nightclubs mapped within 100 m. Daytime exploring: opening hours are listed. |
| Allergies | Reminders only. Mapped gluten-free, lactose-free or vegan options are mentioned with an explicit "not a guarantee". |

- **Match strength.** A café is a strong match when it matches at least one
  preference and conflicts with none.
- **Too few matches.** If fewer than three cafés match, weaker matches fill
  the list and are labelled as such.
- **Chains.** Only one branch per chain is shown.
- **Explanations.** Every reason shown on a card comes from these rules.

**Packing** (`src/lib/recommend/packing.ts`):

- **Weather.** Trips starting within 16 days use the live forecast; otherwise,
  or when the forecast service fails, the climate normals for the trip's
  months. Thresholds: lows ≤ −5 °C add an insulated jacket, thermal layers, and
  a hat and gloves. Rain on at least 25% of days adds a rain jacket. UV index
  ≥ 6 adds sunscreen. Each reason quotes the numbers and the source. With no
  weather data, no weather items are added and the guide says so.
- **Activities.** Each planned activity adds its own items: hiking adds boots,
  a daypack, a water bottle and a first-aid kit; beach adds swimwear, a towel,
  sandals and sunscreen.
- **Destination evidence.** Plug types (Wikipedia), and insect repellent,
  water purification, sunscreen and travel insurance where GOV.UK or Wikivoyage
  text supports them. Team notes are labelled as such.
- **Your preferences.** Allergies add an allergy card and medication reminder.
  Trip length sets the outfit advice.

**Etiquette** (`src/lib/recommend/culture.ts`). Notes are grouped by topic.
Groups relevant to the trip come first and say why: dining out or food
interests put dining and tipping first; a photography interest puts photography
first; hiking highlights countryside customs; alcohol venues highlight alcohol
rules. Every note links to its source section, with its retrieval date and a
note on its scope.

Age range is stored but not used for suggestions, and the form says so.

## API

All routes return JSON. Changes require a same-origin JSON request (`403` for
another `Origin`, `415` for non-JSON bodies). Trip routes return `404` for
trips that belong to someone else, so ids reveal nothing.

| Method and path | Purpose |
| --- | --- |
| `POST /api/auth/signup` | `{ name, email, password, confirm }`; creates the account and session |
| `POST /api/auth/login` | `{ email, password }`; limited to 10 failures per email per 15 minutes |
| `POST /api/auth/logout` | Ends the session in the database and clears the cookie |
| `GET /api/auth/me` | The signed-in user, or `401` |
| `GET /api/destinations` | Countries with their cities |
| `GET /api/options` | Interests, activities, allergens and safety options |
| `GET, PUT /api/profile` | Display name and reusable preferences |
| `GET, POST /api/trips` | List the user's trips, or create one |
| `GET, PUT, DELETE /api/trips/:id` | Read, update or delete one of the user's trips |
| `GET, POST /api/trips/:id/results` | Read the saved guide, or generate it |
| `PATCH /api/trips/:id/packing/:itemId` | `{ checked }`; save a packing checkbox |

## Security and privacy

- **Passwords:** hashed with scrypt (Node's built-in `crypto`).
- **Sessions:**
  - Sessions live in the `sessions` table.
  - The `httpOnly`, `SameSite=Lax` cookie holds a random token; only its
    SHA-256 hash is stored.
  - Logging out deletes the session, and sessions expire after 30 days.
  - In production the cookie is `Secure`, so serve the app over HTTPS
    (browsers accept this on `http://localhost`).
- **Private pages:**
  - `src/proxy.ts` sends visitors without a session cookie from `/trip/*`,
    `/guide/*` and `/profile` to the login page.
  - The real check happens in those pages and in every API route, against the
    database.
  - Every trip query includes the owner's user id.
- **Minimal personal data:**
  - Preferences, including allergies, are optional.
  - They are stored only in the user's account and are never sent to the data
    sources, which are asked about destinations, not about users.

## Tests

```sh
npm test                  # unit tests: parsers, rules, robots.txt, HTTP client (offline)
npm run test:integration  # database tests against localitea_test (offline, needs PostgreSQL)
npm run test:e2e          # resets localitea_e2e_test, collects from the live sources, builds,
                          # starts the app on port 3100 and tests the full workflow over HTTP
npm run check             # lint, type check and production build
```

The test databases are created automatically on the same PostgreSQL server as
`DATABASE_URL`. Set `TEST_DATABASE_URL` or `E2E_DATABASE_URL` to use other
databases.

- **Offline tests.** The unit and integration tests use small excerpts of
  real source responses in `tests/fixtures/`. To refresh them, run
  `npx tsx scripts/capture-fixtures.ts`.
- **Test database safety.** The database tests refuse to reset any database
  whose name does not end in `_test`.
- **End-to-end run.** `npm run test:e2e` needs network access to the sources.
  Use `--no-collect` to reuse the collected test data and `--no-build` to
  reuse the last build.

## Project layout

```
db/migrations/            SQL migrations (applied by npm run db:migrate)
scripts/                  migrate, collect, e2e and capture-fixtures commands
src/proxy.ts              optimistic login redirect for private pages
src/app/                  pages and API route handlers (src/app/api/**/route.ts)
src/components/           client components (forms, guide, header)
src/lib/scraper/          HTTP client, robots.txt, source connectors (sources/*)
src/lib/pipeline/         record types, keyword rules, storage, collection runs
src/lib/recommend/        café, packing and etiquette rules (pure functions)
src/lib/server/           data access for lookups, trips and results; API helpers
src/lib/auth/             passwords, sessions, rate limiting
tests/                    unit, integration and e2e tests, fixtures and helpers
```

Read `AGENTS.md` before changing framework code: this project uses Next.js 16,
whose APIs differ from earlier versions.

## Known limitations

- **No ratings, few prices.**
  - None of the permitted sources provides café ratings, and OpenStreetMap has
    no price levels.
  - Price tiers exist only for some Wikivoyage listings, so the price range
    affects few cafés, and the guide says how many.
  - Sources with ratings, such as Google Places and Yelp, restrict storing or
    reusing their data.
- **Uneven OpenStreetMap coverage.** For example, wheelchair access is tagged
  for most Zürich cafés but very few in Rio de Janeiro. Unknown values never
  count for or against a café.
- **Thin café listings.** Wikivoyage has only a handful of café listings per
  city, and some Rio and São Paulo listings are in district articles that may
  move.
- **Climate data limits.**
  - Climate normals come from ERA5 reanalysis data and cover 10 years.
  - Rainy-day counts can be higher than weather-station figures.
  - A normal is not a forecast, and the guide says so.
- **Etiquette is general.**
  - The notes come from volunteer-written Wikivoyage articles and from GOV.UK
    advice written for British travellers.
  - Customs vary by region and community.
  - Some keyword-based topic groupings will be imperfect.
- **Team notes.** The original team-written notes are shown, labelled, but
  have no external source. Remove or source them as the content matures.
- **Single-server rate limit.** Login rate limiting is in memory, per server.
  A multi-server deployment needs a shared store.
- **Community.** The community page still shows labelled sample posts;
  posting is not built.
- **Unused images.** `public/images/` still contains the old placeholder
  destination images, which are no longer used.
