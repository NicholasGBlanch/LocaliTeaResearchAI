# LocaliTea

A Next.js App Router website built from the supplied LocaliTea wireframes. The interface deliberately uses plain text, black buttons, thin borders, and gray placeholders. The landing page and destination cards use locally supplied images. There are no external fonts.

## Run locally

```sh
npm install
npm run dev
```

Open http://localhost:3000.

## Pages

- `/`: landing page
- `/signup` and `/login`: minimal demo account forms
- `/home`: destination search and saved trips
- `/trip/[destination]`: trip preferences for Tilted Towers, Pleasant Park, or Salty Springs
- `/guide/[id]`: sample café recommendations, packing checklist, and etiquette
- `/community`: destination filters and a local post form
- `/profile`: display name and activity summary
- `/logout`: clears the display name and shows a separate logout page
- `/sources`: sample-content and storage limitations

Home, Community, Profile, and Log out navigate to separate routes.

## Demo behavior

No authentication service or database is used. Login accepts any valid email and nonempty password. Signup checks the email format, a six-character minimum password, and matching confirmation. Email and passwords are never stored or sent to a server.

Display name, trips, packing checks, and community posts persist in this browser through local storage. Logging out clears the display name but retains local trips and posts. This is a shared browser demo, not a private account system.

Cafés are clearly marked sample ideas. Live venues, prices, addresses, weather, and verified local etiquette are not connected. The guide orders café ideas by interests and adjusts packing suggestions for dates and selected activities. Age and alcohol preferences are saved but do not affect the sample guide.

## Checks

```sh
npm run lint
npm run build
```

The production server can be started with `npm start` after a build.
