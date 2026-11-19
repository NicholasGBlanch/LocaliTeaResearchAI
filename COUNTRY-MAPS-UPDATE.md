# Add Argentina, Belgium and South Africa to LocaliTea

This update adds three detailed country atlases to the existing world map.
Click Argentina, Belgium or South Africa on the world map, or search for its
name. Brazil, Mongolia and Switzerland remain available through the same view.
Country names and pastel flags remain visible; other countries are muted.

## Included in this complete project

All six country maps, the world view, the AI assistant and the original website
are already combined in this ZIP. No separate country or chatbot update needs
to be applied. See the Windows instructions at the start of `README.md`.

Extract directly into the folder containing `package.json`. Keep your existing
`.env.local`. The dependencies have not changed; run `npm run dev` from that
same folder, or run `npm ci` first for a fresh installation.

## Controls

- Places strictly over 100,000 initially appear individually.
- Minimum/maximum population inputs, sliders and presets stay synchronized;
  the boundaries are exclusive. Unknown populations require their own checkbox.
- Matching sourced outlines appear for visible places over 50,000. Administrative
  areas and census main places are labeled; no invented circles or footprints.
- Passenger airports have independent International and Domestic/Regional
  category controls. These categories affect the overlay and access filter.
- Train-line geometry is real mapped infrastructure. Passenger station dots
  appear as you zoom; proximity to freight infrastructure alone does not count.
- The travel filter supports Either air or train, or Both, while retaining all
  population, search, province/region and language filters.
- Pastel language regions and the bottom legend describe the dated source's
  legal or predominant-language context, not exclusive spoken-language borders.
- Click a place for population/date/scope, language, qualified founding event,
  source references and nearby transport. Missing details display Unknown.
- World map returns to the overview. Reopening a previously visited atlas keeps
  that frame's filters, selected place and zoom until leaving/reloading the page.
  Browser Back/Forward and shared country/place links are supported.

## Coverage and dates

| Country | Settlement records | Known population facts | Initially over 100 k | Sourced outlines over 50 k | Passenger-stop representations | Passenger airports |
|---|---:|---:|---:|---:|---:|---:|
| Argentina | 21,421 | 2,385 | 88 | 140 | 1,180 | 48 |
| Belgium | 12,472 | 2,716 | 10 | 32 | 564 | 4 |
| South Africa | 14,050 | 3,620 | 76 | 156 | 479 | 19 |

These are gazetteer/census inventories, not claims that every present-day village
has been independently surveyed. Source-classified abandoned/historical places,
neighborhood-only records and relevant residual territories were excluded.

### Argentina

Official Georef locality/government boundaries, INDEC Census 2022 government
counts (revision 3 June 2026), GeoNames and OpenStreetMap are combined. Whole
administrative populations are assigned once to matching population centers;
they can include rural residents and other settlements. Gazetteer-only reported
counts keep an Unknown population year rather than using a record-update date.

Spanish national context and documented provincial alternative-official
languages are shown; this is not a spoken-language census boundary. Real OSM
rails and passenger-route/station evidence are supplied; official station
cross-checks use a dated 2018 inventory. Airport grouping distinguishes official
international designation from actual routes; passenger status and source
limitations are explained in each airport popup and Sources & coverage.

Fourteen additional GeoNames places above 50,000, mainly component settlements
in Greater Buenos Aires, lack a reliably matched individual outline. Their
points and population evidence remain available; the boundary field says
Unknown rather than inventing a footprint. Different border releases may not
reproduce exact census-year administrative geography.

### Belgium

All 565 current municipality codes and 2026 Statbel counts were checked. The
primary download was blocked by a verification challenge, so the documented
Statbel redistribution is used; its sum exactly matches the published national
11,867,634. Values are assigned once to 550 unambiguously matched named centers.
The remaining 15 municipalities are below 50,000; all 32 above 50,000 and all 10
above 100,000 have matched markers and outlines. Smaller reported gazetteer
populations have Unknown dates where their population year was not supplied.

The four legal language areas distinguish Dutch, French, the nine German-language
municipalities and the 19 bilingual Brussels municipalities. Real Infrabel rail
geometry and iRail passenger stations are included. All four qualifying airports
have international passenger routes; no domestic-only scheduled airport is
invented. Liège is excluded because the proposed winter 2026 passenger service
was canceled despite remaining on an older promotional page. Cross-border
foreign airports and complete urban-only metro/tram inventories are not included.

### South Africa

Primary point populations and true town outlines use Census 2011 MAIN PLACES.
Cape Town, Johannesburg, Soweto and other settlements therefore have counts for
that specific census geography, not their whole metropolitan municipalities.
Newer 2022 whole-municipality totals are shown separately as context for 13,794
points and never replace the town count used by the slider. For example, Durban
has 595,061 for its 2011 main place and a separate 4,239,901 for its 2022 municipality.

Language backgrounds show the largest named municipal home-language group in
2011, on historical municipal boundaries. A main place can differ from its
surrounding municipality; place notes explain that distinction. This does not
claim current/exclusive language territories or omit the existence of other
languages. Census residual NU areas are excluded from settlement counts.

The 19 airports,479 positively mapped commuter-stop representations and 11,873
railway geometries are source snapshots. Rail infrastructure and service change;
a map record is not proof that a journey is operating today.

## Evidence and reproducibility

Each map's Sources & coverage dialog contains linked sources, source dates,
licenses and limitations. Each country also contains `data/sources-and-coverage.md`.
The saved data use WGS 84 longitude/latitude. Distances use a 6371.0088 km mean-radius
sphere and select the nearest eligible station and airport per category.

The world boundary paths are the existing Natural Earth 5.1.2 geometry. Tiny local
128×96 flag textures derive from the existing flag-icons 7.3.2 artwork, with its
MIT license included. At most six country frames are retained and initialized
only when first visited. The country data and map libraries are local assets.

`map-data-build/scripts/` contains the public-data builders and distance
finalizer. Data-building tools are separate from the website runtime and require
Python packages including numpy/scipy, pandas, requests, shapely, geopandas,
pyogrio, osmium, openpyxl, lxml and Pillow. The scripts download large source
files into their own `data/<country>/raw` directory; none of those raw extracts
is bundled. The UI template/world builders also refer to the original supplied
LocaliTea/Travel AI source trees; those are retained source-preparation helpers,
not production installation steps. Run the app with npm as above.

## Validation

Dataset IDs, coordinates, source coverage, population scopes, language keys,
boundary geometry, spherical facility distances and package integrity were
checked. Automated DOM interaction tests ran the actual Leaflet/Supercluster
code for all three new countries: initial visibility,50 k preset, Unknown toggle,
search/place details, Either/Both filtering, category controls and rail loading.
World tests checked all six country links, all 251 labels, unavailable-country
feedback, retained frames and zoom controls. These are headless DOM tests with
a mocked canvas, not visual screenshots or a live browser rendering test.

Both the main world-map entry point and the retained country-click component
open the real settlement atlases. Explore and World map navigation return to
the world overview; Plan a Trip retains its own destination page.

Browser checks opened all six country maps and verified the three new atlases
through the retained country-click component. Population presets, airport and
rail overlays, travel-access filters and a sourced settlement detail panel
were exercised. Next route/type checks and production compilation passed.
The complete project has 84 passing unit tests. A full production prerender
and database-backed flows still require the original PostgreSQL setup.
