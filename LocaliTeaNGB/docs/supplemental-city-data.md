# Supplemental populated places

`src/lib/world-map/supplemental-cities.json` supplements Natural Earth's populated-place coverage. It contains 124 sourced locations across 73 countries and territories, including current capital corrections and additional settlements on small islands. This is local build input; interaction does not call GeoNames.

## Source and license

- [GeoNames Gazetteer](https://www.geonames.org/) under [Creative Commons Attribution 4.0](https://creativecommons.org/licenses/by/4.0/).
- [Export schema and license](https://download.geonames.org/export/dump/readme.txt).
- [cities500.zip](https://download.geonames.org/export/dump/cities500.zip), downloaded **2026-10-19**. The newest record modification in this snapshot is **2026-10-18**. This is the newest edit in the source, not a claim that every record was refreshed that day.
- Additional complete country extracts [BL.zip](https://download.geonames.org/export/dump/BL.zip), [NF.zip](https://download.geonames.org/export/dump/NF.zip), and [NU.zip](https://download.geonames.org/export/dump/NU.zip), downloaded **2026-10-19**, provide smaller settlements in Saint Barthélemy, Norfolk Island, and Niue.
- Archive SHA-256 digests are retained in the JSON `source` object. Every pin retains its GeoNames ID, feature code, and individual source modification date. Its source record is available at `https://www.geonames.org/<geonamesId>/`.

Coordinates, names, population values, and place classifications are derived from these extracts. Population is used only to help choose places; it is not presented as a current population estimate. A zero source population means unknown or unpopulated, and is not used as evidence of a place's importance.

## Selection and integration

Natural Earth countries join to populated places by their admin code with an ISO2 fallback. The fallback matters for South Sudan (`SDS` versus `SSD`). Never join on the unknown `-99` ISO value. Duplicate country ISO codes must be grouped before joining.

For countries with fewer than two Natural Earth places, `replaceCities` provides a complete small-country list, generally a capital and another populated place. Capitals normally follow GeoNames `PPLC`; ordinary places exclude abandoned places, historical places, subdivisions of cities, schools, and parish aggregate records. A small number of named settlements are selected to avoid treating a regional aggregate as a city. Towns and villages are legitimate pins for countries without another large city. No popularity ranking is claimed.

For existing larger lists, `replaceCapital` demotes outdated capital flags and replaces them with the supplied current capital record; other source cities can remain. Name and coordinate reconciliation should prevent duplicate pins. Current corrections include Gitega, Astana, Ngerulmud, and Juba. Gitega's status is also confirmed by the [Burundi Presidency](https://presidence.gov.bi/le-pays/), and Astana's name by the [Kazakhstan Ministry of Justice](https://www.gov.kz/org/adilet/press/news/details/428101?lang=ru).

Explicit exceptions avoid fabricated places: Monaco, Vatican City, and Singapore are city-states; Pitcairn has one inhabited settlement; some territories have research or military facilities rather than civilian cities. Nauru's Yaren pin marks the seat of government, not an official capital. Western Sahara retains Natural Earth's settlement coverage, because GeoNames' largest settlements fall outside the administered-area boundary shown by this map. These qualifications are retained in each affected country's `note`.

The data is a reviewed snapshot, not a live geopolitical authority. Territorial geometry and disputed-area policy continue to follow the chosen Natural Earth dataset. Refresh both source metadata and exception notes when updating the underlying datasets.
