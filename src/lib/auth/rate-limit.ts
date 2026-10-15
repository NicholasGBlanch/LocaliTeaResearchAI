// In-memory limit on failed logins per email, to slow down password
// guessing. It resets when the server restarts; a multi-server deployment
// would need a shared store instead.

const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 10;
const failures = new Map<string, number[]>();

function recent(key: string) {
  const now = Date.now();
  const list = (failures.get(key) ?? []).filter((time) => now - time < WINDOW_MS);
  failures.set(key, list);
  return list;
}

export function isLoginBlocked(email: string) {
  return recent(email.toLowerCase()).length >= MAX_FAILURES;
}

export function recordLoginFailure(email: string) {
  recent(email.toLowerCase()).push(Date.now());
}

export function clearLoginFailures(email: string) {
  failures.delete(email.toLowerCase());
}
