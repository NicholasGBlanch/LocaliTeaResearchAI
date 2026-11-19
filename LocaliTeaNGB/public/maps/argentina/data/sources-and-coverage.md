# Argentina atlas — provenance, scope and reproducibility

Sources retrieved 3 November 2026. This is a dated offline data pack, not a live timetable or a claim that every gazetteer entry remains occupied. The build contains no fabricated connecting rail lines, population estimates, language shares or guessed founding dates.

## Settlement coverage and independent checks

- GeoNames country dump: https://download.geonames.org/export/dump/AR.zip (CC BY 4.0). All positive permanent-populated-place classes PPL/PPLC/PPLA/PPLA2/PPLA3/PPLA4/PPLL form the broad baseline. Historical/abandoned PPLQ/PPLH, sections PPLX, farms PPLF and grouped PPLS entries are excluded.
- Official Georef / INDEC named localities: https://apis.datos.gob.ar/georef/api/localidades.json and https://apis.datos.gob.ar/georef/api/localidades-censales.json. Documentation: https://www.argentina.gob.ar/georef/descarga-de-la-base-completa and https://datosgobar.github.io/georef-ar-api/localities/ . The downloaded inventories contain 4,028 locality/entity records and 4,023 census-locality records. Names and nearby coordinates are matched to GeoNames; unmatched official entries extend coverage.
- OpenStreetMap via the Geofabrik Argentina extract: https://download.geofabrik.de/south-america/argentina.html (ODbL 1.0). Positively mapped city/town/village/hamlet/isolated-dwelling nodes extend the inventory; matching names and nearby positions supply independent cross-checks. The matching windows are documented in the generator (7 km for official centroid vs named point; 3 km for OSM). These are record links, not proof from a site visit. Separate hamlets with different names are retained.
- The world-map Natural Earth 5.1.2 de-facto outline clips the data and layers consistently: https://github.com/nvkelso/natural-earth-vector/tree/v5.1.2/geojson . Antarctic claims and disputed islands are not silently included. Small coordinate offsets near the mapped border are tolerated for named-point inclusion. The inventory is not guaranteed exhaustive or a present-day occupancy survey.

## Population and outlines

- Primary official data: INDEC Census 2022, total population by local government, reference 18 May 2022, table revised 3 June 2026: https://www.indec.gob.ar/ftp/cuadros/poblacion/c2022_tp_gobierno_local_c1.csv . Official publication context: https://www.indec.gob.ar/indec/web/Nivel4-Tema-2-41-165 . The CSV's `Pob` column is total population, including collective dwellings and street situations, not only private-household population.
- The CSV omits leading zeroes in some government codes. The generator restores six-digit codes, matches official Georef government polygons and assigns each administrative total ONCE to its same-name linked / spatially matching named population center. These totals include other localities and rural residents; they are not city-proper or metropolitan counts.
- CABA's one city total is the sum of its 15 disjoint commune rows. Greater Buenos Aires is not added as another aggregate city. Counts for different kinds of geographic unit can overlap and must not be summed as a national total.
- Other places retain a positive reported GeoNames count, explicitly with population reference year and statistical extent **Unknown**. A GeoNames record modification date is never treated as census year. Missing separate populations remain null/Unknown. Surrounding administrative totals are not copied to every locality.
- Administrative outlines: https://apis.datos.gob.ar/georef/api/v2.0/gobiernos-locales.geojson . Other >50k reported localities can have a matched and separately labeled official census-locality outline: https://apis.datos.gob.ar/georef/api/v2.0/localidades-censales.geojson . Provincial/autonomous-city geography: https://apis.datos.gob.ar/georef/api/provincias.geojson . Georef geography is a separately retrieved release and reforms may make it differ from exact 2022 census boundaries. Neither outline type is automatically a metropolitan or built-up footprint. Some >50k named places are entities within a larger census locality or lack an independently matched outline; their geometry remains unavailable instead of fabricating a polygon.

## Language layer

- Spanish national language context: Argentina Foreign Ministry, https://www.cancilleria.gob.ar/es/iniciativas/paba/argentina .
- Guaraní alternative-official context in Corrientes: IGN, https://www.ign.gob.ar/content/la-fuerza-de-la-lengua-guaran%C3%AD ; primary law 5598: https://hcdcorrientes.gov.ar/wp-content/uploads/2021/08/Ley5598.pdf .
- Qom, Moqoit and Wichí official provincial status in Chaco: https://digesto.legislaturachaco.gob.ar/Documentos/Ley/VistaPublicaLey/136314 . National government corroboration: https://www.argentina.gob.ar/chaco .
- Polygons are national/provincial legal and administrative context. They do **not** delineate exclusive spoken-language territories or assert local mother-tongue shares. Indigenous, immigrant and community languages exist elsewhere; settlement-specific spoken-language shares remain Unknown.

## Transport

- Railway polylines are actual active `railway=rail/subway/light_rail/tram/monorail` OSM geometries, not point-to-point sketches. The layer includes freight infrastructure. Explicitly disused/abandoned rail is excluded.
- Passenger-access points require a positive mapped passenger route stop/platform membership or active subway/tram/light-rail tags. Explicit freight/industrial/military and explicitly tourism-only route tags are excluded. Representations can include station points, platforms and stop positions of the same physical station; counts are not a count of unique operating stations. Current OSM mapping is not a verified operating timetable.
- A subset of those independently qualified mapped points is also checked by name/location against the official Ministry of Transport SOFSE inventory, dated December 2018: https://servicios.transporte.gob.ar/gobierno_abierto/descargar.php?t=estaciones&d=estaciones . That old inventory alone does not qualify a stop or establish 2026 service.
- Official passenger-service context and cross-checks: https://www.argentina.gob.ar/transporte/trenes-argentinos/data-room and https://www.argentina.gob.ar/transporte/cnrt/estadisticas-ferroviarias . These corroborate the passenger systems generally, not each OSM representation's timetable.
- Airports: OurAirports public-domain coordinates / identifiers and `scheduled_service=yes` flag, https://ourairports.com/data/ and per-airport record links. International grouping uses the international designation in the source name, plus officially documented international service at Aeroparque: https://www.argentina.gob.ar/caba/llegar . Domestic/regional grouping means no international designation was established in this source. International designation is not proof of a live international flight route. Operator corroboration: https://www.aeropuertosargentina.com/en .
- Distance-based air/rail filters remain approximate point-to-point access tests, not road transfers, border entry permission or guaranteed journeys. Operator confirmation is needed for actual travel.

## Qualified historical facts

Only these four dates are populated; all other foundation dates remain Unknown:

- Buenos Aires: 11 June 1580, the second Spanish foundation/refoundation, following a first settlement in 1536 later abandoned. This does not date earlier Indigenous habitation. Source: https://buenosaires.gob.ar/gcaba_historico/noticias/11-de-junio-fundacion-de-buenos-aires .
- Córdoba: 6 July 1573, colonial foundation by Jerónimo Luis de Cabrera. Source: https://turismo.cordoba.gob.ar/turismo-cordoba-capital/breve-historia-de-cordoba-capital/ .
- Mendoza: 2 March 1561, colonial foundation by Pedro del Castillo, not the beginning of habitation of the Huarpe region. Source: https://www.mendoza.edu.ar/2-de-marzo-fundacion-de-la-ciudad-de-mendoza/ .
- La Plata: 19 November 1882, formal foundation of the planned capital. Source: https://turismo.laplata.gob.ar/la-ciudad.html .

## Build

Run `build_argentina_download.py`, then `build_argentina_osm.py`, then `build_argentina.py` from `country_expansion/scripts`. The OSM processor uses C++ entity/tag filtering before Python iteration; a SimpleHandler callback over every OSM node is intentionally avoided. Install Python `shapely`, `scipy`, `numpy` and `osmium`. Raw inputs, HTTP metadata and SHA-256 receipts are cached under `raw/`; only final JSON/GeoJSON/research notes should ship to browsers. The large PBF and raw cache are not application assets.

## Final coverage and validation

The completed pack contains **21,421 named settlement records**, **2,385 positive population values** (including **2,136 official government population centers**) and **9,029 records linked to more than one source**. Official Georef contributes 507 additions; OSM contributes 6,373 additions beyond the broad GeoNames baseline. The default >100k population view contains 88 records.

There are **140 matched >50k outlines** (138 government/autonomous-city outlines and 2 additional census-locality outlines), **48 scheduled-service-flagged airports** (21 international-designation grouping / 27 domestic-regional grouping), **1,180 qualifying mapped passenger-stop representations**, and **14,673 real rail polylines**. 568 passenger-stop representations independently match the historical Ministry of Transport station inventory. Four qualified historical dates are populated.

Fourteen other >50k GeoNames-reported places lack an independently matched individual outline, mostly named entities within larger Buenos Aires census localities; this limitation is retained rather than drawing arbitrary circles or reusing the larger municipality as a city footprint. Their population year and precise statistical extent are Unknown.

`build_argentina_validate.py` passed uniqueness, coordinate bounds, finite WGS84 points, population scope/date constraints, language-key coverage, valid/nonempty GeoJSON geometries, >50k boundary-to-place links, airport categories, passenger evidence URLs and major-city inclusion checks. It verified Buenos Aires, Córdoba, Rosario, La Plata, Mendoza, Mar del Plata, San Miguel de Tucumán, Salta and Ushuaia have populated records. No live flight/timetable guarantee or present-day census survey is implied.
