# Test fixtures

Small excerpts of real responses from LocaliTea's data sources, used so the
parser and pipeline tests run offline and give the same results every time.
They were captured with `npx tsx scripts/capture-fixtures.ts`; run it again to
refresh them (expect some test expectations to need updating when the
sources change).

| File | Source | Licence |
| --- | --- | --- |
| `overpass-geneva.json` | OpenStreetMap via the Overpass API (500 m around central Geneva) | © OpenStreetMap contributors, ODbL 1.0 |
| `wikivoyage-*.html` | Wikivoyage article sections (images and map markers removed) | CC BY-SA 4.0, Wikivoyage contributors |
| `govuk-*.json` | GOV.UK Content API, foreign travel advice (three sections kept) | Open Government Licence v3.0 |
| `wikipedia-mains.html` | Wikipedia, "Mains electricity by country" (three table rows kept) | CC BY-SA 4.0, Wikipedia contributors |
| `open-meteo-geneva-2025.json` | Open-Meteo Historical Weather API, Geneva, 2025 | CC BY 4.0, Open-Meteo.com |

These files are test inputs only. They are never loaded into the
application database except by the integration tests, which use a separate
`*_test` database.
