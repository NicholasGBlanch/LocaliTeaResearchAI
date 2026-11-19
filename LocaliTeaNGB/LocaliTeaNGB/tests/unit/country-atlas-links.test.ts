import { test } from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { countryAtlasUrl, COUNTRY_ATLASES } from '@/lib/world-map/country-atlases';

test('retained country links resolve to all six real settlement atlases', async () => {
  const world=JSON.parse(await readFile('public/maps/world/world.json','utf8'));
  assert.deepEqual(COUNTRY_ATLASES, world.available);
  for (const code of Object.keys(COUNTRY_ATLASES)) {
    const url=countryAtlasUrl(code);
    assert.ok(url);
    assert.equal(countryAtlasUrl(code.toLowerCase()), url);
    await access('public'+url);
  }
});

test('country links safely preserve place IDs and reject unavailable or inherited names', () => {
  assert.equal(countryAtlasUrl('AR','a b/#?é'),'/maps/argentina/index.html#place=a%20b%2F%23%3F%C3%A9');
  for (const code of ['US','JP','__proto__','constructor','../argentina','']) assert.equal(countryAtlasUrl(code),null);
});
