# Belgium settlement atlas: provenance and limitations

Prepared and rebuilt **3 November 2026**; airline evidence reviewed **2 November
2026**. Generator: `country_expansion/scripts/build_belgium.py`.
Run normally to reuse cached raw downloads, or `--download` to refresh the
explicit public source URLs. No credentials or private data are needed.

The browser requires exactly seven generated files: `manifest.json`,
`settlements.json`, `country.geojson`, `languages.geojson`,
`city-boundaries.geojson`, `railways.geojson`, `access.json`.
`build-validation.json` is audit metadata. The large `raw/` cache and build log
are research material, **not intended for the browser/download bundle**.

## Coverage and checks

The validated dataset contains:

- **12,472** populated-place gazetteer records; no arbitrary curated-town cap.
- **2,707** independently corroborated geographic names/positions, including
  **2,650** matches to named NGI submunicipal sections.
- **2,716** non-null population facts, of which **550** are whole-municipal
  Statbel registered populations with reference date **1 January 2026**. Other
  positive counts are lower-confidence, explicitly undated GeoNames reports.
- All **10** municipalities above 100,000 have population-center markers:
  Antwerp, Gent/Ghent, Charleroi, Brussels (municipality), Liège, Anderlecht,
  Schaerbeek, Brugge/Bruges, Namur and Leuven.
- All **32** municipalities above 50,000 have actual administrative outlines.
- Four legal language areas, correctly including the **9 German-speaking**
  municipalities and **19 bilingual Brussels-Capital** municipalities.
- **985** valid main-track railway features. The raw file has 991 line-bearing
  records and four Point records. Six tiny line records collapse at browser
  coordinate precision and are omitted; degenerate components are removed.
- **564** national-rail passenger-station records with positive timetable stop
  counts. Official passenger-line endpoint identities corroborate them where
  their TAF/TAP station code matches.
- **4** qualifying international-passenger airports (BRU, CRL, ANR, OST), with
  zero invented domestic-only passenger airports.
- **1** qualified founding/history date: Charleroi's fortress/town foundation
  event on **3 September 1666**. Other founding dates are Unknown.

Unique place IDs, finite coordinates, numeric/null populations, country ranges,
valid nonempty polygon/line geometries, four language keys, and population-center
joins for every >50k boundary are checked by the generator before completion.
NIS code coverage and official population aggregate are independently checked.
Exact source-file SHA-256 hashes and exclusions are in build-validation.json.

## Settlement baseline and independent naming evidence

GeoNames country dump:
https://download.geonames.org/export/dump/BE.zip

Eligible feature classes: PPL, PPLC, PPLA/PPLA2/PPLA3/PPLA4/PPLA5, PPLL. Explicit
historical, abandoned, destroyed, populated-place section, religious-community
and farm classes are excluded. A PPLX record can qualify only when it independently
matches a current municipality name and polygon; this exception adds none in
this snapshot. Individual GeoNames source URLs and stable GN IDs are retained.

NGI current municipal boundaries through Walloon regional open-data portal ODWB:
https://www.odwb.be/explore/dataset/communesgemeente-belgium/

Public export:
https://www.odwb.be/api/explore/v2.1/catalog/datasets/communesgemeente-belgium/exports/geojson?lang=en

This supplies 565 municipality polygons, NIS identifiers, province/region context,
multilingual names and legal-language attributes. Actual records carry year
2025 and all post-merger NIS codes. The portal's generic prose still mentions
2021; record-level year and code coverage, rather than that outdated prose,
identify the actual snapshot used. Original source: NGI/IGN AdminVector, NGI
standard open license with attribution.

NGI named submunicipal sections:
https://data.opendatasoft.com/explore/dataset/georef-belgium-submunicipality-millesime@public/

Public export:
https://data.opendatasoft.com/api/explore/v2.1/catalog/datasets/georef-belgium-submunicipality-millesime%40public/exports/geojson

The cache has 18,648 records over seven year layers, 2,664 per year. Only the
2025 named-section layer is used for cross-checking: a gazetteer alias must
match the section name and the point must lie in/near that section geometry.
These section polygons are not used to invent settlement pins from geometric
centroids or to assign current population. Current municipality context always
comes from the 565-municipality layer.

Naming/position corroboration does not prove that every small locality remains
occupied today. Only the exact cross-check count above has independent naming
confirmation; the remaining entries retain a single gazetteer source. Broad
Overpass queries returned406/timed out in the original preparation, so no failed
request is falsely reported as OSM verification.

## Population: official values, explicitly redistributed

Primary Statbel publication:
https://statbel.fgov.be/en/themes/population/structure-population

Statbel's publication for 1January2026 reports national registered population
**11,867,634** (release10June2026). The website and direct official source ZIP
returned browser-verification/challenge HTML during original preparation.
Consequently, the dataset is **not described as a direct successful official
archive download**.

Reproducible redistribution:
https://github.com/bmesuere/belgium-topojson

Pinned population-bearing file:
https://raw.githubusercontent.com/bmesuere/belgium-topojson/39689529c11b8ec9dafef27801b5f635dd3c33bb/belgium.json

This repository was rebuilt from official Statbel open data on14August2026.
Its `run.sh` and `join_data.js` document downloading TF_SOC_POP_STRUCT_2026 and
summing disjoint demographic rows' MS_POPULATION by CD_REFNIS.

Validation:
1. Exactly565 distinct NIS codes, each with a positive numeric count.
2. The NIS set exactly equals the 565 current NGI/ODWB geometry codes.
3. The sum is11,867,634, matching Statbel's independently published national total.
4. All ten >100k and all32 >50k municipalities have matched representatives.

Each municipal total is assigned once, to a matching actual named settlement
or a complete component of a merged municipal name. The fact explicitly says
**whole municipality**, including other settlements and rural residents, and
is not a built-up, metropolitan or village-only population. Other villages do
not inherit the same count.

Fifteen smaller/composite municipal names have no unambiguous matched named
center; these populations remain in the validation audit without an invented
settlement marker. All are below50k. For example, newly coined merger names are
not treated as evidence of a newly founded physical town. See the exact list
in `unmatchedMunicipalPopulationUnits`.

Other GeoNames positive reported populations retain dateUnknown and uncertain
geographic scope. A record-modification date is not used as a census reference.
These lower-confidence counts are distinguished from dated Statbel facts.

## Language polygons

Primary documentation from the German-speaking Community Parliament:
https://pdg.be/en/desktopdefault.aspx/tabid-3986/7167_read-41451

Corroboration:
https://www.belgium.be/en/about_belgium/government/communities
https://www.vlaanderen.be/uw-overheid/over-vlaanderen/taalwetwijzer/taalgebieden-in-belgie
https://www.wallonie.be/en/stakeholders-and-institutions/german-speaking-community-belgium

NGI municipal `mun_off_language` attributes supply the polygon join. Nine German
municipalities and nineteen bilingual Brussels municipalities are explicitly
counted. French-language Wallonia excludes the German language area. Codes
NL-fr/FR-nl/FR-de/DE-fr record minority-language facilities, which do not change
the legal language area or turn the municipality into a second bilingual area.
Per-place notes preserve that distinction.

These are legal administrative language areas, not a spoken/home-language
survey, exclusive linguistic territories or percentages. Many other languages
are present, especially in Brussels; the colors do not imply their absence.

## Rail geometry and passenger evidence

Official Infrabel actual national-main-track geography:
https://opendata.infrabel.be/explore/dataset/geosporen/

Download:
https://opendata.infrabel.be/api/explore/v2.1/catalog/datasets/geosporen/exports/geojson

Metadata: modified5July2022, data processed15June2026. Actual shapes, lightly
simplified in EPSG:4326, are used. No guessed straight-line station links are
substituted for railway alignments. Main tracks can carry freight; proximity to
a track by itself does not qualify a place for passenger access.

Official Infrabel links between adjacent passenger stations:
https://opendata.infrabel.be/explore/dataset/station_to_station/

Metadata data-processed date10July2023;1,385 source features. Endpoint TAF/TAP
identities corroborate passenger stations where matched. Generic operational
points that may be freight junctions are not used as passenger stops.

Station coordinates and positive average timetable stopping counts:
https://github.com/iRail/stations

Pinned file revision12August2026:
https://raw.githubusercontent.com/iRail/stations/3ceeae3eb82eff0a4e7c90d2fb851d5bee27581b/stations.csv

Only Belgian records (`country-code=be`) with `avg_stop_times>0` qualify.
The underlying period of the computed average is unspecified; the retrieval
and repository-revision dates are not presented as proof of service today.
Station notes and operator-source links preserve this limitation. This is a
national-rail inventory; metro/tram stops are not fully represented. Check actual
operator schedules for a journey. Infrabel and iRail data: CC0 with attribution.

## Airports and rejected stale service claims

Qualifying service evidence from airport-operated destination/timetable pages:

- BRU/EBBR: https://www.brusselsairport.be/en/passenger/destinations/all-destinations
- CRL/EBCI: https://www.brussels-charleroi-airport.com/en/destinations
- ANR/EBAW: https://www.antwerp-airport.com/destinations-antwerp/
- OST/EBOS: https://www.ostendbruges-airport.com/destinations/

Coordinates are OurAirports public-domain records via the documented airport-codes
redistribution. Each point links to its specific OurAirports entry. Airport size,
name, IATA code or customs status alone is not used to infer passenger service.
International describes documented passenger destinations, not just legal status.
Service evidence was reviewed2November2026; seasonal flights can change.

**Liège/LGG is excluded** from passenger-access qualification. Its own stale
promotional page still shows proposed AirBaltic Canary winter flights:
https://www.liegeairport.com/en/fly-liege-airport

Airport-confirmed August2026 cancellation reporting contradicts those proposed
27/29October launches. Conservatively, planned/cancelled flights do not count:
https://www.qu4tre.be/infos/economie/pas-de-vol-passagers-airbaltic-liege-airport/2016249
https://mobilithib.substack.com/p/info-mobilithib-airbaltic-annule

No verified domestic-only scheduled-passenger airport was identified; that
checkbox supports a zero count instead of inventing domestic service. Cargo,
military and general-aviation fields do not qualify. Foreign airports are not
included, even where a useful cross-border airport might be within50km; this is
an explicit coverage limitation. Straight-line access is not a walking/road
route, connection, fare, timetable or border-entry guarantee.

## Qualified founding/history date

Charleroi **1666-09-03** is the documented first stone/formal fortress and new-town
foundation, transforming an existing village called Charnoy. It is not a claim
that human occupation began then:
https://connaitrelawallonie.wallonie.be/histoire/timeline/3-septembre-1666-creation-de-charleroi

Independent primary archive corroboration:
https://www.arch.be/index.php?a=2016-09-03-document-exceptionnel-pour-l-histoire-de-charleroi-aux-archives-de-l-etat-a-mons&l=fr&m=actualites&r=toutes-les-actualites

All other founding dates remainUnknown. First medieval mentions, abbey foundation,
legal incorporation and recent municipal merger are not interchangeable dates.
