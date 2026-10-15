-- =========================================
-- LocaliTea seed data
-- Run AFTER schema.sql, on a fresh database
-- =========================================

-- ---------- LOOKUP TABLES ----------
insert into interests (name) values
  ('Food'), ('History'), ('Nightlife'), ('Nature'), ('Shopping');

insert into activities (name) values
  ('Hiking'), ('Museums'), ('Beach'), ('Live music');

insert into allergens (type) values
  ('Peanuts'), ('Gluten'), ('Dairy'), ('Shellfish');

-- ids: 1 Tipping, 2 Gestures, 3 Mosquito, 4 Water, 5 Theft, 6 Cash, 7 Quiet hours
insert into safetyTopics (category, label) values
  ('Etiquette', 'Tipping'),
  ('Etiquette', 'Hand gestures'),
  ('Health',    'Mosquito-borne illness'),
  ('Health',    'Drinking water'),
  ('Security',  'Petty theft'),
  ('Money',     'Cash vs card'),
  ('Etiquette', 'Noise and quiet hours');

-- ids: 1 Passport, 2 Adapter, 3 Shoes, 4 Rain jacket, 5 Sunscreen,
--      6 Repellent, 7 Warm layers, 8 Cash, 9 Water tablets, 10 Light clothing
insert into packingItem (itemName, category) values
  ('Passport', 'Documents'),
  ('Power adapter', 'Electronics'),
  ('Comfortable walking shoes', 'Clothing'),
  ('Rain jacket', 'Clothing'),
  ('Sunscreen', 'Toiletries'),
  ('Insect repellent', 'Toiletries'),
  ('Warm layers', 'Clothing'),
  ('Cash in local currency', 'Money'),
  ('Water purification tablets', 'Health'),
  ('Lightweight breathable clothing', 'Clothing');

-- ---------- DESTINATIONS ----------
-- ids: 1 Mongolia, 2 Brazil, 3 Switzerland
insert into destinations (name, country, continent, climate) values
  ('Mongolia',    'Mongolia',    'Asia',          'Continental'),
  ('Brazil',      'Brazil',      'South America', 'Tropical'),
  ('Switzerland', 'Switzerland', 'Europe',        'Alpine');

-- ---------- PACKING LISTS ----------
insert into destinationPackingItems (destinationId, itemId, note) values
  -- Mongolia
  (1, 1, null),
  (1, 2, 'Type C and E plugs'),
  (1, 7, 'Big temperature swings, even in summer'),
  (1, 5, 'Strong sun at high altitude'),
  (1, 8, 'Few ATMs outside the capital'),
  (1, 9, null),
  -- Brazil
  (2, 1, null),
  (2, 2, 'Type N plugs; voltage varies by region'),
  (2, 6, 'Dengue is present in many areas'),
  (2, 5, null),
  (2, 10, null),
  (2, 4, 'Frequent tropical rain'),
  -- Switzerland
  (3, 1, null),
  (3, 2, 'Type J plugs'),
  (3, 3, 'Cobblestones and hiking trails'),
  (3, 7, 'Mountains get cold even in summer'),
  (3, 4, null);

-- ---------- CULTURAL NOTES ----------
insert into culturalNotes (destinationId, topic, description) values
  (1, 'Ger etiquette', 'Don''t step on the door threshold of a ger, and move clockwise once inside.'),
  (1, 'Hospitality',   'Accept offered food or drink with your right hand and at least take a small taste.'),
  (2, 'Greetings',     'Friends often greet with a kiss on the cheek; handshakes are normal in business.'),
  (2, 'Dining',        'A 10% service charge is often already included on restaurant bills.'),
  (3, 'Punctuality',   'Being on time matters a lot. Trains and appointments run to the minute.'),
  (3, 'Recycling',     'Sort your trash; many towns require official paid trash bags.');

-- ---------- SAFETY ----------
insert into destinationSafety (destinationId, topicId, severity, note) values
  (1, 4, 'practical',   'Drink bottled or boiled water, especially outside Ulaanbaatar.'),
  (1, 6, 'practical',   'Cards work in Ulaanbaatar, but bring cash for rural areas.'),
  (2, 3, 'practical',   'Use repellent and check if a yellow fever vaccine is recommended for your route.'),
  (2, 5, 'practical',   'Petty theft is common in crowded areas. Keep your phone out of sight.'),
  (2, 2, 'social_risk', 'The "OK" hand sign is considered rude.'),
  (3, 7, 'social_risk', 'Quiet hours are taken seriously, especially Sundays and late evenings.'),
  (3, 1, 'practical',   'Service is included in prices; rounding up is plenty.');

-- ---------- CAFES ----------
-- TODO: replace with real cafés once cities are picked
insert into cafes (destinationId, name, address, priceLevel, sourceName) values
  (1, 'PLACEHOLDER Mongolia cafe',    'TODO', 2, 'TODO'),
  (2, 'PLACEHOLDER Brazil cafe',      'TODO', 2, 'TODO'),
  (3, 'PLACEHOLDER Switzerland cafe', 'TODO', 3, 'TODO');