-- =====================================================================
-- LocaliTea — migration 0004
--
-- * destinationPackingItems: one row per destination, item AND source, so
--   a team note and sourced evidence for the same item can coexist.
--   The primary key is replaced; no rows are removed.
-- * New packing item for air-pollution evidence.
-- * Café search areas: Rio de Janeiro's search centre moves from Centro to
--   Botafogo so the radius covers Centro, Copacabana and Ipanema; district
--   articles are listed for the two Brazilian cities, whose main Wikivoyage
--   articles have no café listings.
-- =====================================================================

alter table destinationPackingItems alter column sourceId set not null;
alter table destinationPackingItems drop constraint destinationpackingitems_pkey;
alter table destinationPackingItems add primary key (destinationId, itemId, sourceId);

insert into packingItem (itemName, category, itemKey)
values ('Face mask for air pollution', 'Health', 'face-mask')
on conflict (itemKey) do nothing;

update destinations
   set latitude = -22.950000, longitude = -43.185000, searchRadiusM = 7000,
       wikivoyageExtraPages = array['Rio_de_Janeiro/Centro', 'Rio_de_Janeiro/Zona_Sul']
 where slug = 'rio-de-janeiro';

update destinations
   set wikivoyageExtraPages = array['São_Paulo/Downtown', 'São_Paulo/Paulista']
 where slug = 'sao-paulo';
