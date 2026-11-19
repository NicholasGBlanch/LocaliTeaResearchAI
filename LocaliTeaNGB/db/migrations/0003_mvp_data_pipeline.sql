-- =====================================================================
-- LocaliTea — migration 0003: MVP data pipeline, accounts, results
--
-- Additive only: no tables, columns or rows are dropped. Rows that no
-- longer fit (placeholder cafés, lookup values the UI does not offer)
-- are marked inactive instead of deleted.
--
-- Adds:
--   * countries vs. cities in destinations (kind + parentId + slug)
--   * dataSources registry and collectionRuns log (source metadata,
--     retrieval timestamps, freshness)
--   * source metadata on cafes, culturalNotes, destinationPackingItems
--   * destinationClimate (monthly normals from historical weather data)
--   * sessions and reusable user-level preferences
--   * stable keys for lookup tables, aligned with the wireframe options
--   * tripReport and richer trip result rows
--   * constraints and indexes
-- =====================================================================


-- ---------------------------------------------------------------------
-- DATA SOURCES
-- ---------------------------------------------------------------------

create table dataSources (
    sourceId     serial primary key,
    sourceKey    varchar(50)  not null unique,   -- stable id used in code
    name         varchar(150) not null,
    homepageUrl  text,
    accessMethod text         not null,          -- how LocaliTea reads it
    license      varchar(100),
    licenseUrl   text,
    termsUrl     text,
    attribution  text                            -- text shown next to the data
);

insert into dataSources (sourceKey, name, homepageUrl, accessMethod, license, licenseUrl, termsUrl, attribution) values
  ('osm-overpass', 'OpenStreetMap', 'https://www.openstreetmap.org',
   'Overpass API queries (documented public API), at most one query at a time',
   'ODbL 1.0', 'https://opendatacommons.org/licenses/odbl/1-0/',
   'https://wiki.openstreetmap.org/wiki/Overpass_API#Public_Overpass_API_instances',
   '© OpenStreetMap contributors'),
  ('wikivoyage', 'Wikivoyage', 'https://en.wikivoyage.org',
   'Public /wiki/ article pages only (allowed by robots.txt for low-speed bots); one request at a time with a delay',
   'CC BY-SA 4.0', 'https://creativecommons.org/licenses/by-sa/4.0/',
   'https://foundation.wikimedia.org/wiki/Policy:Terms_of_Use',
   'Wikivoyage contributors'),
  ('govuk-fcdo', 'GOV.UK foreign travel advice (FCDO)', 'https://www.gov.uk/foreign-travel-advice',
   'GOV.UK Content API (documented public API)',
   'Open Government Licence v3.0', 'https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/',
   'https://www.gov.uk/help/terms-conditions',
   'Contains public sector information licensed under the Open Government Licence v3.0'),
  ('open-meteo', 'Open-Meteo', 'https://open-meteo.com',
   'Forecast and Historical Weather APIs (documented public APIs, free non-commercial tier)',
   'CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/',
   'https://open-meteo.com/en/terms',
   'Weather data by Open-Meteo.com'),
  ('wikipedia-mains', 'Wikipedia: Mains electricity by country', 'https://en.wikipedia.org/wiki/Mains_electricity_by_country',
   'Public /wiki/ article page only (allowed by robots.txt for low-speed bots)',
   'CC BY-SA 4.0', 'https://creativecommons.org/licenses/by-sa/4.0/',
   'https://foundation.wikimedia.org/wiki/Policy:Terms_of_Use',
   'Wikipedia contributors'),
  ('localitea-editorial', 'LocaliTea team note', null,
   'Written by the LocaliTea team in the original seed data; not linked to an external source',
   null, null, null,
   'LocaliTea team (not linked to an external source)');

-- One row per attempt to collect data, so freshness and failures are visible.
create table collectionRuns (
    runId           serial primary key,
    sourceId        int not null references dataSources(sourceId),
    destinationId   int not null references destinations(destinationId) on delete cascade,
    dataKind        varchar(20) not null
                    check (dataKind in ('cafes', 'culture', 'climate', 'packing')),
    startedAt       timestamptz not null default now(),
    finishedAt      timestamptz,
    status          varchar(10) not null default 'running'
                    check (status in ('running', 'succeeded', 'partial', 'failed')),
    recordsFound    int not null default 0,
    recordsStored   int not null default 0,
    recordsRejected int not null default 0,
    errorMessage    text,
    requestUrl      text
);

create index on collectionRuns (destinationId, dataKind, sourceId, startedAt desc);


-- ---------------------------------------------------------------------
-- DESTINATIONS: countries and the cities inside them
-- ---------------------------------------------------------------------

alter table destinations
    add column slug           varchar(80),
    add column kind           varchar(10) not null default 'country',
    add column parentId       int references destinations(destinationId),
    add column countryCode    char(2),
    add column latitude       numeric(9, 6),
    add column longitude      numeric(9, 6),
    add column timezone       varchar(50),
    add column searchRadiusM  int,          -- café search radius around the city centre
    add column wikivoyagePage varchar(150), -- country: etiquette; city: café listings
    add column wikivoyageExtraPages text[] not null default '{}', -- e.g. district articles
    add column govukSlug      varchar(100), -- /foreign-travel-advice/{slug}
    add column sortOrder      smallint not null default 0,
    add column isSupported    boolean not null default true;

update destinations set slug = 'mongolia', countryCode = 'MN', govukSlug = 'mongolia',
       wikivoyagePage = 'Mongolia', sortOrder = 1
 where name = 'Mongolia' and slug is null;
update destinations set slug = 'switzerland', countryCode = 'CH', govukSlug = 'switzerland',
       wikivoyagePage = 'Switzerland', sortOrder = 2
 where name = 'Switzerland' and slug is null;
update destinations set slug = 'brazil', countryCode = 'BR', govukSlug = 'brazil',
       wikivoyagePage = 'Brazil', sortOrder = 3
 where name = 'Brazil' and slug is null;

-- Any other pre-existing row gets a slug derived from its id so the
-- not-null and unique constraints below can be added safely.
update destinations set slug = 'destination-' || destinationId where slug is null;

alter table destinations
    alter column slug set not null,
    add constraint destinations_slug_key unique (slug),
    add constraint destinations_kind_check check (kind in ('country', 'region', 'city')),
    add constraint destinations_parent_check check (
        (kind = 'country' and parentId is null) or (kind <> 'country' and parentId is not null)
    ),
    add constraint destinations_radius_check check (searchRadiusM is null or searchRadiusM between 500 and 10000);

create index on destinations (parentId);

-- MVP cities. Coordinates are the commonly published city-centre points
-- and only define where cafés and weather are looked up.
insert into destinations
    (name, country, continent, climate, slug, kind, parentId, countryCode,
     latitude, longitude, timezone, searchRadiusM, wikivoyagePage, wikivoyageExtraPages, sortOrder)
select v.name, p.name, p.continent, p.climate, v.slug, 'city', p.destinationId, p.countryCode,
       v.lat, v.lon, v.tz, v.radius, v.wv, v.wvExtra, v.sortOrder
  from (values
    ('Ulaanbaatar',    'ulaanbaatar',    'mongolia',     47.918400, 106.917700, 'Asia/Ulaanbaatar',  4000, 'Ulaanbaatar',    '{}'::text[], 1),
    ('Geneva',         'geneva',         'switzerland',  46.204400,   6.143200, 'Europe/Zurich',     3000, 'Geneva',         '{}'::text[], 1),
    ('Zürich',         'zurich',         'switzerland',  47.376900,   8.541700, 'Europe/Zurich',     3000, 'Zurich',         '{}'::text[], 2),
    ('Rio de Janeiro', 'rio-de-janeiro', 'brazil',      -22.906800, -43.172900, 'America/Sao_Paulo', 5000, 'Rio_de_Janeiro', '{}'::text[], 1),
    ('São Paulo',      'sao-paulo',      'brazil',      -23.550500, -46.633300, 'America/Sao_Paulo', 4000, 'São_Paulo',      '{}'::text[], 2)
  ) as v(name, slug, parentSlug, lat, lon, tz, radius, wv, wvExtra, sortOrder)
  join destinations p on p.slug = v.parentSlug and p.kind = 'country'
on conflict (slug) do nothing;


-- ---------------------------------------------------------------------
-- LOOKUP TABLES: stable keys, aligned with the wireframe options.
-- Values the wireframe does not offer are kept but marked inactive.
-- ---------------------------------------------------------------------

alter table interests
    add column key       varchar(50),
    add column sortOrder smallint not null default 0,
    add column isActive  boolean  not null default true;

update interests set key = 'nature', sortOrder = 5 where name = 'Nature' and key is null;
update interests set key = lower(regexp_replace(name, '[^a-zA-Z0-9]+', '-', 'g')), isActive = false
 where key is null;
insert into interests (name, key, sortOrder) values
  ('Coffee & tea',          'coffee-tea',   1),
  ('Food & baking',         'food-baking',  2),
  ('Art & design',          'art-design',   3),
  ('Books & quiet corners', 'books-quiet',  4),
  ('Photography',           'photography',  6);
alter table interests alter column key set not null, add constraint interests_key_key unique (key);

alter table activities
    add column key       varchar(50),
    add column sortOrder smallint not null default 0,
    add column isActive  boolean  not null default true;

update activities set key = 'museums', sortOrder = 2 where name = 'Museums' and key is null;
update activities set key = 'hiking',  sortOrder = 3 where name = 'Hiking'  and key is null;
update activities set key = 'beach',   sortOrder = 6 where name = 'Beach'   and key is null;
update activities set key = lower(regexp_replace(name, '[^a-zA-Z0-9]+', '-', 'g')), isActive = false
 where key is null;
insert into activities (name, key, sortOrder) values
  ('City walks', 'city-walks', 1),
  ('Cycling',    'cycling',    4),
  ('Dining out', 'dining-out', 5);
alter table activities alter column key set not null, add constraint activities_key_key unique (key);

alter table allergens
    add column key       varchar(50),
    add column sortOrder smallint not null default 0,
    add column isActive  boolean  not null default true;

update allergens set key = 'peanuts',   sortOrder = 1 where type = 'Peanuts'   and key is null;
update allergens set key = 'dairy',     sortOrder = 3 where type = 'Dairy'     and key is null;
update allergens set key = 'gluten',    sortOrder = 4 where type = 'Gluten'    and key is null;
update allergens set key = 'shellfish', sortOrder = 7 where type = 'Shellfish' and key is null;
update allergens set key = lower(regexp_replace(type, '[^a-zA-Z0-9]+', '-', 'g')), isActive = false
 where key is null;
insert into allergens (type, key, sortOrder) values
  ('Tree nuts', 'tree-nuts', 2),
  ('Eggs',      'eggs',      5),
  ('Soy',       'soy',       6);
alter table allergens alter column key set not null, add constraint allergens_key_key unique (key);

-- safetyTopics holds two kinds of rows: destination topics (used by
-- destinationSafety) and traveler preferences (chosen on the trip form,
-- stored in tripSafety / userSafety).
alter table safetyTopics
    add column key       varchar(50),
    add column kind      varchar(12) not null default 'destination',
    add column sortOrder smallint not null default 0,
    add column isActive  boolean  not null default true;

update safetyTopics set key = lower(regexp_replace(label, '[^a-zA-Z0-9]+', '-', 'g')) where key is null;
insert into safetyTopics (category, label, key, kind, sortOrder) values
  ('Traveler preference', 'Daytime exploring',    'daytime',       'traveler', 1),
  ('Traveler preference', 'Step-free access',     'step-free',     'traveler', 2),
  ('Traveler preference', 'Quieter spaces',       'quiet',         'traveler', 3),
  ('Traveler preference', 'Well-connected areas', 'well-connected','traveler', 4);
alter table safetyTopics
    alter column key set not null,
    add constraint safetytopics_key_key unique (key),
    add constraint safetytopics_kind_check check (kind in ('destination', 'traveler'));

alter table packingItem add column itemKey varchar(50);

update packingItem set itemKey = case itemName
    when 'Passport'                        then 'passport'
    when 'Power adapter'                   then 'power-adapter'
    when 'Comfortable walking shoes'       then 'walking-shoes'
    when 'Rain jacket'                     then 'rain-jacket'
    when 'Sunscreen'                       then 'sunscreen'
    when 'Insect repellent'                then 'insect-repellent'
    when 'Warm layers'                     then 'warm-layers'
    when 'Cash in local currency'          then 'local-cash'
    when 'Water purification tablets'      then 'water-purification'
    when 'Lightweight breathable clothing' then 'light-clothing'
  end
 where itemKey is null;
update packingItem set itemKey = 'item-' || itemId where itemKey is null;

insert into packingItem (itemName, category, itemKey) values
  ('Travel insurance details',            'Documents',   'travel-insurance'),
  ('Mix-and-match outfits',               'Clothing',    'outfits'),
  ('Insulated winter jacket',             'Clothing',    'insulated-jacket'),
  ('Warm hat and gloves',                 'Clothing',    'hat-gloves'),
  ('Thermal base layers',                 'Clothing',    'thermal-layers'),
  ('Waterproof boots',                    'Clothing',    'waterproof-boots'),
  ('Compact umbrella',                    'Gear',        'umbrella'),
  ('Sun hat',                             'Clothing',    'sun-hat'),
  ('Sunglasses',                          'Accessories', 'sunglasses'),
  ('Hiking boots or trail shoes',         'Clothing',    'hiking-boots'),
  ('Daypack',                             'Gear',        'daypack'),
  ('Reusable water bottle',               'Gear',        'water-bottle'),
  ('Small first-aid kit',                 'Health',      'first-aid'),
  ('Swimwear',                            'Clothing',    'swimwear'),
  ('Quick-dry towel',                     'Gear',        'quick-dry-towel'),
  ('Sandals',                             'Clothing',    'sandals'),
  ('Cycling helmet (or plan to rent one)','Gear',        'cycling-helmet'),
  ('One smart-casual outfit',             'Clothing',    'smart-outfit'),
  ('Phone charger',                       'Electronics', 'phone-charger'),
  ('Allergy card in the local language',  'Health',      'allergy-card'),
  ('Your usual allergy medication',       'Health',      'allergy-medication');

alter table packingItem
    alter column itemKey set not null,
    add constraint packingitem_itemkey_key unique (itemKey);


-- ---------------------------------------------------------------------
-- SOURCED REFERENCE CONTENT
-- ---------------------------------------------------------------------

alter table cafes
    add column sourceId        int references dataSources(sourceId),
    add column externalId      varchar(200),   -- e.g. 'node/123' or a Wikivoyage listing id
    add column sourceUrl       text,           -- page the record came from
    add column website         text,
    add column description     text,
    add column city            varchar(100),
    add column countryCode     char(2),
    add column latitude        numeric(9, 6),
    add column longitude       numeric(9, 6),
    add column categories      text[] not null default '{}',
    add column attributes      jsonb  not null default '{}',  -- normalized source tags
    add column nearby          jsonb  not null default '{}',  -- nearby mapped features
    add column priceText       text,                          -- price exactly as the source gives it
    add column rating          numeric(3, 2) check (rating between 0 and 5),
    add column ratingCount     int check (ratingCount >= 0),
    add column retrievedAt     timestamptz,                   -- when LocaliTea last fetched it
    add column sourceUpdatedAt timestamptz,                   -- when the source record was last edited
    add column missingFields   text[] not null default '{}',
    add column canonicalCafeId int references cafes(cafeId) on delete set null, -- same place from another source
    add column isActive        boolean not null default true,
    add column createdAt       timestamptz not null default now();

comment on column cafes.lastVerifiedAt is
    'Date the source says the place was last checked on the ground (e.g. OSM check_date). Null when no check is recorded.';

-- Placeholder rows from the v4 seed are hidden, not deleted.
update cafes
   set isActive = false,
       missingFields = array['placeholder']
 where name like 'PLACEHOLDER%' or sourceName = 'TODO';

create unique index cafes_source_external_key on cafes (sourceId, externalId);
create index on cafes (destinationId, isActive);

alter table culturalNotes
    add column sourceId        int references dataSources(sourceId),
    add column sourceUrl       text,
    add column sourceSection   varchar(150),
    add column category        varchar(30),
    add column contentHash     char(64),     -- sha-256 of the normalized text, for de-duplication
    add column retrievedAt     timestamptz,
    add column sourceUpdatedAt timestamptz,
    add column sortOrder       int not null default 0,
    add column isActive        boolean not null default true;

update culturalNotes
   set sourceId = (select sourceId from dataSources where sourceKey = 'localitea-editorial'),
       sourceName = coalesce(sourceName, 'LocaliTea team note'),
       scopeNote = coalesce(scopeNote, 'Written by the LocaliTea team; not linked to an external source.'),
       contentHash = encode(sha256(convert_to(
                         lower(regexp_replace(trim(description), '\s+', ' ', 'g')), 'UTF8')), 'hex')
 where sourceId is null;

create unique index culturalnotes_dedupe_key on culturalNotes (destinationId, sourceId, contentHash);

alter table destinationPackingItems
    add column sourceId    int references dataSources(sourceId),
    add column sourceUrl   text,
    add column evidence    text,          -- the source text the suggestion is based on
    add column retrievedAt timestamptz,
    add column isActive    boolean not null default true;

update destinationPackingItems
   set sourceId = (select sourceId from dataSources where sourceKey = 'localitea-editorial')
 where sourceId is null;

-- Monthly climate normals computed from daily historical weather data.
create table destinationClimate (
    destinationId   int not null references destinations(destinationId) on delete cascade,
    month           smallint not null check (month between 1 and 12),
    avgHighC        numeric(4, 1) not null,
    avgLowC         numeric(4, 1) not null,
    precipitationMm numeric(6, 1) not null,  -- average monthly total
    wetDays         numeric(4, 1) not null,  -- average days with >= 1 mm
    snowDays        numeric(4, 1) not null,  -- average days with any snowfall
    sunshineHours   numeric(4, 1),           -- average hours of sunshine per day
    yearFrom        smallint not null,
    yearTo          smallint not null,
    sourceId        int not null references dataSources(sourceId),
    sourceUrl       text not null,
    retrievedAt     timestamptz not null,
    primary key (destinationId, month)
);


-- ---------------------------------------------------------------------
-- ACCOUNTS
-- ---------------------------------------------------------------------

alter table users
    add column createdAt timestamptz not null default now(),
    add column updatedAt timestamptz not null default now();

create unique index users_email_lower_key on users (lower(email));

-- The cookie holds a random token; only its sha-256 hash is stored.
create table sessions (
    sessionId  char(64) primary key,
    userId     int not null references users(userId) on delete cascade,
    createdAt  timestamptz not null default now(),
    expiresAt  timestamptz not null
);

create index on sessions (userId);
create index on sessions (expiresAt);

-- Reusable preferences. New trips start from these; each trip keeps its
-- own copy (tripInterests, tripAllergens, tripSafety, trip columns).
create table userPreferences (
    userId     int primary key references users(userId) on delete cascade,
    priceRange varchar(20)
               check (priceRange in ('budget', 'moderate', 'expensive', 'luxury')),
    ageRange   varchar(10)
               check (ageRange in ('under-18', '18-24', '25-34', '35-54', '55+')),
    alcohol    boolean,
    updatedAt  timestamptz not null default now()
);

create table userInterests (
    userId     int not null references users(userId) on delete cascade,
    interestId int not null references interests(id),
    primary key (userId, interestId)
);

create table userAllergens (
    userId     int not null references users(userId) on delete cascade,
    allergenId int not null references allergens(allergenId),
    primary key (userId, allergenId)
);

create table userSafety (
    userId  int not null references users(userId) on delete cascade,
    topicId int not null references safetyTopics(id),
    primary key (userId, topicId)
);


-- ---------------------------------------------------------------------
-- TRIPS AND GENERATED RESULTS
-- ---------------------------------------------------------------------

alter table trip
    add column updatedAt timestamptz not null default now();

alter table trip
    alter column userId        set not null,
    alter column destinationId set not null,
    alter column startDate     set not null,
    alter column endDate       set not null,
    add constraint trip_dates_check check (endDate >= startDate),
    add constraint trip_length_check check (endDate - startDate <= 365),
    add constraint trip_price_check
        check (priceRange is null or priceRange in ('budget', 'moderate', 'expensive', 'luxury')),
    add constraint trip_age_check
        check (ageRange is null or ageRange in ('under-18', '18-24', '25-34', '35-54', '55+'));

create index on trip (userId, createdAt desc);

-- One report per trip; inputsHash records which trip inputs it was built from.
create table tripReport (
    tripId      int primary key references trip(tripId) on delete cascade,
    generatedAt timestamptz not null default now(),
    inputsHash  char(64) not null,
    weather     jsonb,
    cafeSummary jsonb not null default '{}',
    warnings    jsonb not null default '[]'
);

alter table tripCafeRecommendation
    add column matchStrength varchar(10) not null default 'strong'
               check (matchStrength in ('strong', 'weak')),
    add column score   numeric(6, 2),
    add column reasons jsonb not null default '[]';

alter table tripPackingItem
    add column reasons   jsonb not null default '[]',  -- [{ text, sourceName, sourceUrl }]
    add column sortOrder int   not null default 0,
    add column checkedAt timestamptz;

create index on tripPackingItem (tripId, sortOrder);
