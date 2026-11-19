// Only allow redirects to paths on this site ("/guide/3"), never to other
// hosts ("//evil.example" or "https://…").
export function safeNext(value: string | string[] | undefined, fallback = "/home") {
  const next = Array.isArray(value) ? value[0] : value;
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : fallback;
}
