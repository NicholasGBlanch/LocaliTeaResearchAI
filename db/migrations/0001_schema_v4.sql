-- =====================================================================
-- LocaliTea — PostgreSQL schema v4
-- Matches ERD: 19 tables, 22 relationships
--
-- Change from v3: preferences moved from user-level to trip-level
-- (matches wireframe screen 5). Added activities, culturalNotes,
-- tripPackingItem, tripCafeRecommendation. Dropped userProfile,
-- userTrips, aiUsage, attractions.
-- =====================================================================

-- ---------------------------------------------------------------------
-- USERS
-- ---------------------------------------------------------------------

create table users (
    userId       serial primary key,
    name         varchar(50),
    email        varchar(255) not null unique,
    passwordHash text,
    homeCity     varchar(100)
);


-- ---------------------------------------------------------------------
-- LOOKUP TABLES (seeded by the team; users only select from these)
-- ---------------------------------------------------------------------

create table interests (
    id   serial primary key,
    name varchar(50) not null
);

create table activities (
    activityId serial primary key,
    name       varchar(50) not null
);

create table allergens (
    allergenId serial primary key,
    type       varchar(50) not null
);

create table safetyTopics (
    id       serial primary key,
    category varchar(50),
    label    varchar(100) not null
);

create table packingItem (
    itemId   serial primary key,
    itemName varchar(100) not null,
    category varchar(50)
);


-- ---------------------------------------------------------------------
-- DESTINATIONS (reference content, shared by all users)
-- ---------------------------------------------------------------------

create table destinations (
    destinationId serial primary key,
    name          varchar(100) not null,
    country       varchar(100),
    continent     varchar(50),
    climate       varchar(50)
);

-- severity: 'legal_risk' | 'social_risk' | 'practical'
create table destinationSafety (
    destinationId int not null references destinations(destinationId) on delete cascade,
    topicId       int not null references safetyTopics(id),
    severity      varchar(20),
    note          text,
    primary key (destinationId, topicId)
);

create table destinationPackingItems (
    destinationId int not null references destinations(destinationId) on delete cascade,
    itemId        int not null references packingItem(itemId),
    note          text,
    primary key (destinationId, itemId)
);

create table culturalNotes (
    noteId        serial primary key,
    destinationId int not null references destinations(destinationId) on delete cascade,
    topic         varchar(100) not null,
    description   text not null,
    scopeNote     text,
    sourceName    varchar(150)
);

create table cafes (
    cafeId         serial primary key,
    destinationId  int references destinations(destinationId),
    name           varchar(150),
    address        varchar(255),
    priceLevel     smallint check (priceLevel between 1 and 4),
    photoUrl       text,
    sourceName     varchar(150),
    lastVerifiedAt timestamptz
);


-- ---------------------------------------------------------------------
-- TRIPS
-- Preferences are captured per trip, not per user.
-- ---------------------------------------------------------------------

create table trip (
    tripId        serial primary key,
    userId        int references users(userId) on delete cascade,
    destinationId int references destinations(destinationId),
    startDate     date,
    endDate       date,
    priceRange    varchar(20),     -- 'budget','moderate','expensive','luxury'
    ageRange      varchar(10),     -- '18-24','25-34',...
    alcohol       boolean,
    createdAt     timestamptz not null default now()
);

create table tripInterests (
    tripId     int not null references trip(tripId) on delete cascade,
    interestId int not null references interests(id),
    primary key (tripId, interestId)
);

create table tripActivities (
    tripId     int not null references trip(tripId) on delete cascade,
    activityId int not null references activities(activityId),
    primary key (tripId, activityId)
);

create table tripAllergens (
    tripId     int not null references trip(tripId) on delete cascade,
    allergenId int not null references allergens(allergenId),
    primary key (tripId, allergenId)
);

create table tripSafety (
    tripId  int not null references trip(tripId) on delete cascade,
    topicId int not null references safetyTopics(id),
    primary key (tripId, topicId)
);


-- ---------------------------------------------------------------------
-- GENERATED REPORT
-- Frozen at generation time so a saved report doesn't change when the
-- reference tables are edited later.
-- ---------------------------------------------------------------------

create table tripPackingItem (
    tripId     int not null references trip(tripId) on delete cascade,
    itemId     int not null references packingItem(itemId),
    isChecked  boolean not null default false,
    reasonText text,
    primary key (tripId, itemId)
);

create table tripCafeRecommendation (
    tripId     int not null references trip(tripId) on delete cascade,
    cafeId     int not null references cafes(cafeId) on delete cascade,
    rank       smallint,
    reasonText text,
    primary key (tripId, cafeId)
);


-- ---------------------------------------------------------------------
-- COMMUNITY
-- ---------------------------------------------------------------------

create table communityPost (
    postId        serial primary key,
    userId        int references users(userId) on delete set null,
    destinationId int references destinations(destinationId),
    contents      text not null,
    createdAt     timestamptz not null default now()
);


-- ---------------------------------------------------------------------
-- INDEXES
-- ---------------------------------------------------------------------

create index on trip (userId);
create index on trip (destinationId);
create index on cafes (destinationId);
create index on culturalNotes (destinationId);
create index on tripCafeRecommendation (tripId, rank);
create index on communityPost (destinationId, createdAt desc);
