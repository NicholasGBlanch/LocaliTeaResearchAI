# Map to Trip Research

Click a city, town, or other settlement in a country map, then select **Plan a trip here** below its name. The button opens the full Travel Research page and fills in **Destination city or town**. This works from the world map and from standalone country maps.

The button uses LocaliTea's green theme, rounded corners, keyboard focus indicator, and a 44-pixel minimum height for touch screens. Names with spaces, accents, apostrophes, and punctuation are preserved.

The corrected integration adds the action whenever the selected-town panel opens or changes. It supports the existing country renderers and avoids depending on a new function inside those renderers. Versioned map, frame, script, and theme URLs refresh the updated assets.

Route research still supports Switzerland. Other countries' towns are filled in with their country and a notice asking for a Swiss destination before researching a route. The starting city, date, transport switches, and permission checkbox remain available for the traveler to complete.

## Apply to your existing project

1. Stop the running development server with **Ctrl+C**.
2. Extract this ZIP and copy the contents of `LocaliTeaNGB` into your existing project folder. Replace matching source files.
3. Keep your existing `.env.local` and installed dependencies. This update adds no dependencies and contains no API keys.
4. In your project terminal, run `npm run dev` and refresh the page.

For a completely new extracted folder, run `npm ci`, copy your existing `.env.local` beside `package.json`, then run `npm run dev`.

## Verification

- 124 unit tests pass, including country/name handoffs and malformed destination links.
- TypeScript and lint checks on the changed TypeScript files pass.
- The production compilation check passes.
- Server rendering verified Swiss destinations, apostrophes, non-Swiss notices, and empty form defaults.
- Actual town-panel DOM checks verified the visible action, its destination URL, repeated town changes, and hide/reopen behavior in all six country renderers.
- Interactive browser verification was unavailable in this execution environment.
