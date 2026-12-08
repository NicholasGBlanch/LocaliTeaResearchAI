import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  MEMORY_KEY,
  saveTravelMemory,
  loadTravelMemory,
  clearTravelMemory,
  type MemoryStorage
} from '../../src/lib/research-agent/memory';

import { ALL_MODES } from '../../src/lib/research-agent/travel-modes';

function fixture() {
  const values = new Map<string, string>();

  const storage: MemoryStorage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
    removeItem: key => {
      values.delete(key);
    }
  };

  return { storage, values };
}

const preferences = {
  origin: 'Zurich',
  preference: 'fastest' as const,
  modes: { ...ALL_MODES, air: false }
};

test('memory saves approved travel preferences', () => {
  const f = fixture();

  const result = saveTravelMemory(
    f.storage, preferences, true
  );

  assert.equal(result.ok, true);
  assert.ok(f.values.has(MEMORY_KEY));
});

test('memory retrieves previously saved preferences', () => {
  const f = fixture();

  saveTravelMemory(f.storage, preferences, true);

  const result = loadTravelMemory(f.storage, true);

  assert.equal(result.ok, true);

  if (result.ok) {
    assert.equal(result.memory?.origin, 'Zurich');
    assert.equal(result.memory?.preference, 'fastest');
    assert.equal(result.memory?.modes.air, false);
  }
});

test('memory denies unauthorized storage', () => {
  const f = fixture();

  const result = saveTravelMemory(
    f.storage, preferences, false
  );

  assert.equal(result.ok, false);
  assert.equal(f.values.size, 0);
});

test('memory denies unauthorized retrieval', () => {
  const f = fixture();

  saveTravelMemory(f.storage, preferences, true);

  const result = loadTravelMemory(f.storage, false);

  assert.equal(result.ok, false);
});

test('memory clears approved stored preferences', () => {
  const f = fixture();

  saveTravelMemory(f.storage, preferences, true);

  const result = clearTravelMemory(f.storage, true);

  assert.equal(result.ok, true);
  assert.equal(f.values.has(MEMORY_KEY), false);
});

test('memory denies unauthorized deletion', () => {
  const f = fixture();

  saveTravelMemory(f.storage, preferences, true);

  const result = clearTravelMemory(f.storage, false);

  assert.equal(result.ok, false);
  assert.equal(f.values.has(MEMORY_KEY), true);
});

test('memory rejects corrupted stored JSON', () => {
  const f = fixture();

  f.storage.setItem(MEMORY_KEY, 'invalid json');

  const result = loadTravelMemory(f.storage, true);

  assert.equal(result.ok, false);
});

test('memory rejects invalid preference records', () => {
  const f = fixture();

  f.storage.setItem(
    MEMORY_KEY,
    JSON.stringify({
      version: 1,
      origin: 'Zurich',
      preference: 'invalid'
    })
  );

  assert.equal(
    loadTravelMemory(f.storage, true).ok,
    false
  );
});

test('memory handles empty storage', () => {
  const f = fixture();

  const result = loadTravelMemory(f.storage, true);

  assert.equal(result.ok, true);

  if (result.ok) {
    assert.equal(result.memory, null);
  }
});

test('memory updates previously saved preferences', () => {
  const f = fixture();

  saveTravelMemory(f.storage, preferences, true);

  saveTravelMemory(
    f.storage,
    { ...preferences, origin: 'Geneva' },
    true
  );

  const result = loadTravelMemory(f.storage, true);

  assert.equal(result.ok, true);

  if (result.ok) {
    assert.equal(result.memory?.origin, 'Geneva');
  }
});

test('memory handles storage failures safely', () => {
  const storage: MemoryStorage = {
    getItem: () => { throw new Error('Unavailable'); },
    setItem: () => { throw new Error('Unavailable'); },
    removeItem: () => { throw new Error('Unavailable'); }
  };

  assert.equal(
    saveTravelMemory(storage, preferences, true).ok,
    false
  );

  assert.equal(
    loadTravelMemory(storage, true).ok,
    false
  );

  assert.equal(
    clearTravelMemory(storage, true).ok,
    false
  );
});