# South Africa atlas: sources, scope and reproduction

This is a mainland permanent-settlement atlas, built from independently sourced named points and dated census facts. It does **not** treat the 2022 population of an entire metro as the population of every town inside it.

## Population and genuine city/town outlines

- **Statistics South Africa Census 2011**, reference date **9 October 2011**. Definitions and products: https://www.statssa.gov.za/?page_id=3955 and https://www.statssa.gov.za/census/census_2011/census_products/Census_2011_Metadata.pdf . A main place can be a city, town, township, village, traditional authority or administrative area. A subplace is a separate lower geographic tier.
- The independently processed public Frith census API https://census-api.frith.dev/graphql and place pages https://census2011.frith.dev/ reproduce Stats SA 2011 main-place data. The generator explicitly queries `places(type:"mainplace")` and retrieves each record's `type{name}`: **14,039 unique six-digit main-place IDs**, all type `mainplace`; no province, municipality or subplace totals are confused with them. The type audit was confirmed in the preceding working session and is asserted again by the reproducible fetch script.
- Residual areas named `NU` or `Non-Urban` are excluded from town records, including large residual totals. Counts are assigned once, only to a named point independently matched by name/aliases and location; remaining large named census places are added inside their actual polygons. Genuine census polygons above 50,000 are retrieved individually, rather than invented circular or rectangular boundaries.
- **2011 is historical**. It is prominently specified in each count, outline and coverage note. Unknown population remains null; undated GeoNames/OSM population fields are not relabeled as modern census counts.
- Port Elizaberth is an erroneous spelling in the 2011 processed source. The corresponding place is displayed as **Gqeberha**, retaining Port Elizabeth and the source spelling as search aliases.

## Newer administrative context, kept separate

Official revised **Census 2022 Municipal Factsheet**, including the published Mbombela/Thaba Chweu erratum: https://census.statssa.gov.za/assets/documents/2022/Census_2022_Municipal_factsheet-Web.pdf . Values are parsed only from its demographics table's 2022 population column. These appear as `administrativePopulation`, not as the individual town's slider count. For sanity checks: Johannesburg municipality **4,803,262**, Cape Town municipality **4,772,846**, Tshwane **4,040,315**, Ekurhuleni **4,066,691**.

The DPME Census2022 GIS service https://dpmegis.dpme.gov.za/arcgis/rest/services/Census2022/MapServer/0 has 213 geometry records and 213 separate tabular records, and its `TPop` attribute contains household-size values such as 3.3. It was **rejected as a population source**. Its dated 2019 municipal shapes are used only to match the separate official PDF context; no numeric population comes from its misconfigured attributes.

## Settlements and independent checks

- GeoNames ZA dump: https://download.geonames.org/export/dump/ZA.zip . Include permanent PPL/PPLA/PPLC/PPLL/STLMT classes; exclude PPLX populated-place sections, historical/abandoned and other feature classes. A gazetteer label does not establish that a site is still occupied today.
- OpenStreetMap, downloaded as the real South Africa extract from https://download.geofabrik.de/africa/south-africa.html . Independently match named places using normalized names/aliases and a 3 km maximum; add unmatched named city/town/village/hamlet/isolated-dwelling points inside the South African outline. GeoNames same-name duplicates within 250 m are combined. This is cross-linking evidence, not a field survey or a guarantee that no settlement is missing.
- The broad inventory covers mainland South Africa; it preserves the **Lesotho hole** and excludes Lesotho/Eswatini points from the regional OSM extract. Prince Edward Islands and temporary research stations are outside this permanent town/village inventory.

## Language regions

Official **DPME Census 2011 municipal population/language layer**: https://dpmegis.dpme.gov.za/arcgis/rest/services/Population/MapServer/38 . It supplies **234** historical municipal polygons and 2011 named home-language counts. Each polygon is colored by its largest named home-language group. Colors are **not** exclusive, current or legal language borders. Every matched place receives the municipal context; its note also reports the matched main place's own largest first-language group where available, which can differ from the larger municipality.

Sources distinguish Afrikaans, English, isiNdebele, isiXhosa, isiZulu, Sepedi, Sesotho, Setswana, siSwati, Tshivenda and Xitsonga. The historical census map does not infer a modern territorial distribution of South African Sign Language. Unknown/no matching census area has its own neutral color.

The national outline is the union of the official DPME 2011 province layer: https://dpmegis.dpme.gov.za/arcgis/rest/services/Population/MapServer/37 . Geometry is simplified for screen display; it is not a cadastral/survey product.

## Passenger transport

- Actual OSM railway geometries; includes rail, light rail, subway, tram and monorail, excluding tagged abandoned/disused lines and sidings/yards/spurs. The overlay can include freight track.
- A passenger station needs positive Gautrain/Metrorail/PRASA route evidence, route membership or a station representation within 350 m of such a route. That linking radius matches different track/station representations; it does not replace the owner's separate 2 km settlement-to-station access test. A track alone does not qualify.
- Official corroborating passenger-network sources: https://www.gautrain.co.za/routes ; https://www.prasa.com/train-schedules/ ; https://www.westerncape.gov.za/article/minister-sileku-welcomes-updated-prasa-western-cape-train-timetables (11 June 2026).
- **PRASA services have interruptions and incomplete restoration.** Mapped passenger evidence is not a live timetable or proof that every mapped station is open. The access filter is an evidence-based proximity proxy and must not promise a particular journey.
- Airports use OurAirports coordinates and `scheduled_service=yes`: https://ourairports.com/data/ . Corroboration: ACSA's principal passenger network https://www.airports.co.za/about-us/airports-company/company-profile ; official Emirates/Airlink domestic destinations https://www.emirates.com/us/english/travel-partners/south-africa-airlink/ ; Lanseria's airline page https://lanseria.co.za/passenger/flights/airlines/ ; CemAir Margate https://www.cemair.co.za/Destinations.html?Destination=Margate . Uncorroborated legacy scheduled flags at Mahikeng, Mkuze and Phalaborwa are excluded.
- International means designated international passenger airport; it is not a claim that international flights operate today. All included airports have documented passenger-service context, but the data are a saved snapshot, not live schedules.

## Qualified founding events

Four sourced colonial/formal-establishment events are available; other dates remain Unknown:

- Johannesburg **1886**: https://joburg.org.za/about_/Pages/About%20the%20City/About%20Joburg/Brief-History.aspx
- Pretoria **1855**: https://www.statssa.gov.za/?id=11366&page_id=4286
- Cape Town **1652**, VOC colonial refreshment settlement; Indigenous Khoikhoi/San presence predates it: https://resource.capetown.gov.za/documentcentre/Documents/Graphics%20and%20educational%20material/Enviroworks_Jul11.pdf
- Bloemfontein **1846**, formal colonial outpost/town: https://nationalmuseum.co.za/exhibition/bloemfontein-mangaung-history/

## Reproduce and licenses

From the workspace root, with Python `shapely`, `scipy`, `osmium` installed and `pdftotext` available:

```
python country_expansion/scripts/build_south_africa_fetch.py
python country_expansion/scripts/build_south_africa_osm.py
python country_expansion/scripts/build_south_africa.py
```

Fetches are cached in `raw/`; all final data are self-contained in the seven top-level JSON/GeoJSON files. OSM parsing uses a C++ key prefilter and a disk-backed node-location index so only relevant tagged objects enter Python. No fabricated rail connections or city circles are generated.

GeoNames CC BY 4.0; OpenStreetMap ODbL 1.0; OurAirports public domain. Stats SA's published terms require acknowledgment and restrict selling original or processed data without permission. This atlas is independent processing, not an official Stats SA product. Consult source reuse terms before commercial redistribution.

## Final validated snapshot — 3 November 2026

| Item | Count |
|---|---:|
| Permanent-settlement points | 14,050 |
| Individually matched Census 2011 main-place counts | 3,620 |
| Known main places above 100,000 (initial visibility) | 76 |
| True Census 2011 main-place outlines above 50,000 | 156 |
| Historical municipal language polygons | 234 |
| Corroborated passenger airports | 19 |
| Designated international airports | 9 |
| Domestic airports | 10 |
| Positively mapped commuter station representations | 479 |
| Real railway segments | 11,873 |
| OSM named-place records independently linked to GeoNames | 1,292 |
| Additional OSM settlement points | 1,442 |
| Qualified sourced founding/formal-establishment events | 4 |
| Points with separately labeled whole-municipality 2022 context | 13,794 |

The three >50k non-urban residual census territories are excluded; 156 eligible named-place polygons remain from 159 requested large main-place records. There are 12,581 deduplicated GeoNames points, 1,442 additional OSM points, and 27 additional large census places with representative points inside their actual polygon. Smaller unmatched census main places have not been assigned artificial centroid coordinates or invented population matches. Main-place IDs are unique across the 3,620 assigned counts.

Sanity checks deliberately keep historically defined towns apart from modern metros:

| Place | Main place, Census 2011 | Whole municipality, Census 2022 |
|---|---:|---:|
| Johannesburg | 957,441 | 4,803,262 |
| Cape Town | 433,688 | 4,772,846 |
| Pretoria | 741,651 | 4,040,315 |
| Soweto | 1,271,628 | 4,803,262 |
| Gqeberha | 312,392 | 1,190,496 |
| Durban | 595,061 | 4,239,901 |
| Bloemfontein | 256,185 | 811,431 |

All seven JSON/GeoJSON files were parsed after generation. Validation confirms stable unique settlement IDs; one assignment per known main-place population; exact population/date scope; all boundary references resolve and exceed 50,000; city and language polygons are valid; coordinates are finite and inside the national outline; and the Lesotho hole is preserved. Province-name punctuation is normalized when joining the two independent official sources (e.g. KwaZulu-Natal/KwaZulu Natal).

The saved commuter-access evidence is particularly limited to positively mapped Gautrain/Metrorail/PRASA corridors. It does not claim that every intercity passenger service is mapped, nor that every historically mapped PRASA stop is currently operational. The UI should retain this qualification near its access controls.

### Deliverable checksums (SHA-256)

| File | Bytes | SHA-256 |
|---|---:|---|
| manifest.json | 5,450 | `1d00e051b6814973fd8cd4a8bcfafd9f6911835a34e62904b70152afc14b710f` |
| settlements.json | 22,639,124 | `d5988718af0377f511138140f50e3964e4f9d8577789f14468fb8ed32f907bb4` |
| country.geojson | 172,225 | `4c4ddff8d63032b6038f49c6b5b4cd5c3f70dafaed6e9b4fb4a48b1eac3f25b2` |
| languages.geojson | 1,251,952 | `44824ef6ec391824fa95434bcb1a24d845640976ffd4257e3c45b0ccde817483` |
| city-boundaries.geojson | 458,275 | `7bb3161237434001a67c0f307a6003d93b3b19cc9770c46c984ed6e1148a0cd3` |
| railways.geojson | 3,833,597 | `0c6cdde1e5f33fb258b5c5b8d63330441eccb6f33b1c8092f053ef81a0670f3d` |
| access.json | 271,731 | `86cc21b1f9d25d86f7c83ae12a12c551bd9185fe925553172087d057bb4881a7` |

