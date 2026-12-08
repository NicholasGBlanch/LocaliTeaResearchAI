import type { JourneyPlan, JourneyRequest } from './journey-types';
import { sameModes, ALL_MODES } from './travel-modes';

export type VerificationFinding = {
  severity: 'error' | 'warning';
  code: string;
  message: string;
};

export type VerificationResult = {
  agent: string;
  passed: boolean;
  checksPerformed: number;
  findings: VerificationFinding[];
  durationMs: number;
};

export function verifyJourney(
  journey: JourneyPlan,
  approved?: JourneyRequest
): VerificationResult {
  const start = Date.now();
  const findings: VerificationFinding[] = [];
  let checksPerformed = 0;

  function check(
    condition: boolean,
    code: string,
    message: string,
    severity: 'error' | 'warning' = 'error'
  ) {
    checksPerformed++;

    if (!condition) {
      findings.push({ severity, code, message });
    }
  }

  check(
    journey.destination.countryCode.toUpperCase() === 'CH',
    'DESTINATION_SCOPE',
    'The destination must be within Switzerland.'
  );

  if (approved) {
    check(
      journey.date === approved.date,
      'DATE_MISMATCH',
      'The journey date differs from the approved date.'
    );

    check(
      journey.preference === approved.preference,
      'PREFERENCE_MISMATCH',
      'The route preference has been changed.'
    );

    check(
      sameModes(journey.allowedModes, approved.modes),
      'MODE_MISMATCH',
      'The approved transportation settings have changed.'
    );
  }

  const allowedModes =
    approved?.modes ?? journey.allowedModes ?? ALL_MODES;

  const segmentIds = new Set<string>();

  for (const segment of journey.segments) {
    check(
      allowedModes[segment.mode] === true,
      'DISABLED_TRANSPORT',
      `Segment ${segment.id} uses disabled transport: ${segment.mode}.`
    );

    check(
      !segmentIds.has(segment.id),
      'DUPLICATE_SEGMENT',
      `Duplicate segment identifier: ${segment.id}.`
    );

    segmentIds.add(segment.id);

    check(
      segment.from.trim().length > 0 &&
      segment.to.trim().length > 0,
      'MISSING_LOCATION',
      `Segment ${segment.id} has a missing location.`
    );

    check(
      segment.durationMinutes === null ||
      (
        Number.isFinite(segment.durationMinutes) &&
        segment.durationMinutes >= 0
      ),
      'INVALID_DURATION',
      `Segment ${segment.id} has an invalid duration.`
    );

    if (segment.status === 'timetable') {
      check(
        Boolean(segment.source),
        'MISSING_SOURCE',
        `Timetable segment ${segment.id} lacks a source.`,
        'warning'
      );
    }

    if (segment.departure && segment.arrival) {
      const departure = Date.parse(segment.departure);
      const arrival = Date.parse(segment.arrival);

      check(
        Number.isFinite(departure) &&
        Number.isFinite(arrival) &&
        arrival >= departure,
        'INVALID_TIMING',
        `Segment ${segment.id} has inconsistent timestamps.`
      );
    }
  }

  check(
    allowedModes.air || journey.flightSearches.length === 0,
    'UNAUTHORIZED_FLIGHT_SEARCH',
    'Flight searches were returned despite air travel being disabled.'
  );

  check(
    !journey.duration.complete || journey.gaps.length === 0,
    'UNRESOLVED_GAPS',
    'The journey claims completeness despite unresolved gaps.'
  );

  return {
    agent: 'Journey Verification Agent',
    passed: !findings.some(f => f.severity === 'error'),
    checksPerformed,
    findings,
    durationMs: Date.now() - start
  };
}
