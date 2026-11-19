import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { mapDestinationFromSearch } from '@/lib/research-agent/map-destination';

test('selected towns in every country atlas carry their exact names and countries into trip research', async () => {
  const script = await readFile('public/maps/embedded.js', 'utf8');
  const atlases = { switzerland: 'CH', mongolia: 'MN', brazil: 'BR', argentina: 'AR', belgium: 'BE', 'south-africa': 'ZA' };
  for (const [atlas, code] of Object.entries(atlases)) {
    const window = {} as { atlasTripResearchUrl: (place: { name: string }) => string };
    vm.runInNewContext(script, { window, parent: window, document: { body: { dataset: { atlas } }, getElementById: () => null }, URLSearchParams });
    for (const name of ['Zürich', 'St. Gallen', "L'Abbaye", 'A & B / ?destination=wrong#place']) {
      const url = new URL(window.atlasTripResearchUrl({ name }), 'https://localitea.test');
      assert.equal(url.origin, 'https://localitea.test');
      assert.equal(url.pathname, '/research-agent');
      assert.equal(url.hash, '');
      assert.deepEqual([...url.searchParams.keys()].sort(), ['destination', 'destinationCountry']);
      const selection = mapDestinationFromSearch(Object.fromEntries(url.searchParams));
      assert.equal(selection?.name, name);
      assert.equal(selection?.countryCode, code);
    }
  }
});

test('direct destination links support Swiss defaults and keep non-Swiss map selections distinct', () => {
  assert.deepEqual(mapDestinationFromSearch({ destination: '  Interlaken  ' }), { name: 'Interlaken', countryCode: 'CH', countryName: 'Switzerland' });
  assert.deepEqual(mapDestinationFromSearch({ destination: 'Waterloo', destinationCountry: 'be' }), { name: 'Waterloo', countryCode: 'BE', countryName: 'Belgium' });
  assert.equal(mapDestinationFromSearch({}), null);
  for (const destination of ['', ' ', 'a'.repeat(121), 'Zurich\nGeneva', ['Zurich', 'Geneva']]) {
    assert.equal(mapDestinationFromSearch({ destination }), null);
  }
  for (const destinationCountry of ['unknown', 'constructor', ['CH', 'BE']]) {
    assert.equal(mapDestinationFromSearch({ destination: 'Zurich', destinationCountry }), null);
  }
});
