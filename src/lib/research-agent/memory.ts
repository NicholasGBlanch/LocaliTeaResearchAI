import { MODE_KEYS } from './travel-modes';
import type { AllowedModes } from './travel-modes';
import type { Preference } from './journey-types';

export const MEMORY_KEY = 'localitea.research.preferences.v1';

export type TravelMemory = {
  version: 1;
  origin: string;
  preference: Preference;
  modes: AllowedModes;
  savedAt: string;
};

export type MemoryStorage = Pick<
  Storage,
  'getItem' | 'setItem' | 'removeItem'
>;

export type MemoryResult =
  | { ok: true; memory: TravelMemory | null }
  | { ok: false; error: string };

function isTravelMemory(value: unknown): value is TravelMemory {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const item = value as Record<string, unknown>;

  if (
    item.version !== 1 ||
    typeof item.origin !== 'string' ||
    item.origin.length > 120 ||
    item.origin.trim().length === 0 ||
    !['fastest', 'fewest_transfers', 'cheapest']
      .includes(String(item.preference)) ||
    typeof item.savedAt !== 'string' ||
    !Number.isFinite(Date.parse(item.savedAt)) ||
    !item.modes ||
    typeof item.modes !== 'object'
  ) {
    return false;
  }

  const modes = item.modes as Record<string, unknown>;

  return (
    MODE_KEYS.every(key => typeof modes[key] === 'boolean') &&
    MODE_KEYS.some(key => modes[key] === true)
  );
}

export function saveTravelMemory(
  storage: MemoryStorage,
  preferences: {
    origin: string;
    preference: Preference;
    modes: AllowedModes;
  },
  approved: boolean
): MemoryResult {
  if (!approved) {
    return {
      ok: false,
      error: 'Memory storage was not approved.'
    };
  }

  const memory: TravelMemory = {
    version: 1,
    origin: preferences.origin.trim(),
    preference: preferences.preference,
    modes: { ...preferences.modes },
    savedAt: new Date().toISOString()
  };

  if (!isTravelMemory(memory)) {
    return {
      ok: false,
      error: 'Invalid travel preferences.'
    };
  }

  try {
    storage.setItem(MEMORY_KEY, JSON.stringify(memory));

    return { ok: true, memory };

  } catch {
    return {
      ok: false,
      error: 'Persistent storage is unavailable.'
    };
  }
}

export function loadTravelMemory(
  storage: MemoryStorage,
  approved: boolean
): MemoryResult {
  if (!approved) {
    return {
      ok: false,
      error: 'Memory retrieval was not approved.'
    };
  }

  try {
    const raw = storage.getItem(MEMORY_KEY);

    if (raw === null) {
      return { ok: true, memory: null };
    }

    const parsed: unknown = JSON.parse(raw);

    if (!isTravelMemory(parsed)) {
      return {
        ok: false,
        error: 'Stored preferences are invalid.'
      };
    }

    return { ok: true, memory: parsed };

  } catch {
    return {
      ok: false,
      error: 'Stored preferences could not be retrieved.'
    };
  }
}

export function clearTravelMemory(
  storage: MemoryStorage,
  approved: boolean
): MemoryResult {
  if (!approved) {
    return {
      ok: false,
      error: 'Memory deletion was not approved.'
    };
  }

  try {
    storage.removeItem(MEMORY_KEY);

    return { ok: true, memory: null };

  } catch {
    return {
      ok: false,
      error: 'Stored preferences could not be cleared.'
    };
  }
}