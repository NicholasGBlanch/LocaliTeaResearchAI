# LocaliTea

A Next.js frontend preview for travel planning, café ideas, packing lists, and community stories.

## Run locally

Use Node 22.18 or newer, then:

```sh
npm ci
npm run dev
```

Open http://localhost:3000. No database, Docker, credentials, or environment setup is needed.

## Current behavior

Destination search, trip preference inputs, and sample community filters work. Accounts, saving trips and packing checks, and publishing posts are not connected; their actions are disabled. Form entries are not persisted. Browser storage is not used.

Café ideas, travel guidance, and community samples are illustrative content.

## Adding a database later

There is currently no database integration or placeholder data layer. A backend, database, and account system can be implemented when needed and connected to the existing screens.

## Checks

```sh
npm run check
```

This runs lint, TypeScript checks, and a production build. Run `npm start` after a build to use the production server locally.

Pages live in `src/app/`, reusable UI in `src/components/`, and sample content in `src/lib/data.ts`. Read `AGENTS.md` before changing framework code.
