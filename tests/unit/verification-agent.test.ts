import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verifyJourney } from '../../src/lib/research-agent/verification-agent';
import { ALL_MODES } from '../../src/lib/research-agent/travel-modes';
import type {
  JourneyPlan,
  JourneyRequest
} from '../../src/lib/research-agent/journey-types';

const approved: JourneyRequest = {
  origin: 'Zurich',
  destination: 'Bern',
  date: '2030-05-20',
  preference: 'fastest',
  modes: { ...ALL_MODES, air: false }
};

function validJourney(): JourneyPlan {
  return {
    kind: 'swiss-journey',
    origin: {
      name: 'Zurich',
      country: 'Switzerland',
      countryCode: 'CH',
      latitude: 47.3769,
      longitude: 8.5417
    },
    destination: {
      name: 'Bern',
      country: 'Switzerland',
      countryCode: 'CH',
      latitude: 46.948,
      longitude: 7.4474
    },
    date: approved.date,
    preference: approved.preference,
    createdAt: new Date().toISOString(),
    status: 'ground_route',
    allowedModes: { ...approved.modes! },
    gaps: [],
    title: 'Zurich to Bern',
    summary: 'Train journey',
    segments: [
      {
        id: 'train-1',
        mode: 'train',
        from: 'Zurich',
        to: 'Bern',
        service: 'Fixture train',
        durationMinutes: 60,
        status: 'timetable',
        departure: '2030-05-20T10:00:00+02:00',
        arrival: '2030-05-20T11:00:00+02:00',
        notes: [],
        links: [],
        source: 'Test fixture'
      }
    ],
    flightSearches: [],
    duration: {
      minutes: 60,
      complete: true,
      label: '60 minutes'
    },
    warnings: [],
    research: [],
    sources: []
  };
}

test('verification accepts a valid journey', () => {
  const result = verifyJourney(validJourney(), approved);
  assert.equal(result.passed, true);
  assert.equal(result.findings.length, 0);
  assert.ok(result.checksPerformed > 0);
});

test('verification rejects a foreign destination', () => {
  const journey = validJourney();
  journey.destination.countryCode = 'FR';

  const result = verifyJourney(journey, approved);
  assert.equal(result.passed, false);
  assert.ok(result.findings.some(
    f => f.code === 'DESTINATION_SCOPE'
  ));
});

test('verification rejects disabled transport', () => {
  const journey = validJourney();
  journey.segments[0].mode = 'air';

  const result = verifyJourney(journey, approved);
  assert.equal(result.passed, false);
  assert.ok(result.findings.some(
    f => f.code === 'DISABLED_TRANSPORT'
  ));
});

test('verification rejects an unauthorized date change', () => {
  const journey = validJourney();
  journey.date = '2030-05-21';

  const result = verifyJourney(journey, approved);
  assert.equal(result.passed, false);
  assert.ok(result.findings.some(
    f => f.code === 'DATE_MISMATCH'
  ));
});

test('verification rejects an unauthorized preference change', () => {
  const journey = validJourney();
  journey.preference = 'cheapest';

  const result = verifyJourney(journey, approved);
  assert.equal(result.passed, false);
  assert.ok(result.findings.some(
    f => f.code === 'PREFERENCE_MISMATCH'
  ));
});

test('verification rejects duplicate segment IDs', () => {
  const journey = validJourney();
  journey.segments.push({ ...journey.segments[0] });

  const result = verifyJourney(journey, approved);
  assert.equal(result.passed, false);
  assert.ok(result.findings.some(
    f => f.code === 'DUPLICATE_SEGMENT'
  ));
});

test('verification rejects negative travel duration', () => {
  const journey = validJourney();
  journey.segments[0].durationMinutes = -60;

  const result = verifyJourney(journey, approved);
  assert.equal(result.passed, false);
  assert.ok(result.findings.some(
    f => f.code === 'INVALID_DURATION'
  ));
});

test('verification rejects impossible timestamps', () => {
  const journey = validJourney();
  journey.segments[0].arrival =
    '2030-05-20T09:00:00+02:00';

  const result = verifyJourney(journey, approved);
  assert.equal(result.passed, false);
  assert.ok(result.findings.some(
    f => f.code === 'INVALID_TIMING'
  ));
});

test('verification flags missing timetable sources', () => {
  const journey = validJourney();
  delete journey.segments[0].source;

  const result = verifyJourney(journey, approved);
  assert.equal(result.passed, true);
  assert.ok(result.findings.some(
    f => f.code === 'MISSING_SOURCE' &&
         f.severity === 'warning'
  ));
});

test('verification rejects false journey completeness', () => {
  const journey = validJourney();
  journey.gaps.push({
    from: 'Zurich',
    to: 'Bern',
    reason: 'Missing connection'
  });

  const result = verifyJourney(journey, approved);
  assert.equal(result.passed, false);
  assert.ok(result.findings.some(
    f => f.code === 'UNRESOLVED_GAPS'
  ));
});
