import Link from "next/link";

// Explain why guides are unavailable and link back to destinations.
export function GuideContent() {
  return (
    <main id="main" className="page">
      <h1>Guides are not available yet.</h1>
      <Link href="/home">Explore destinations</Link>
    </main>
  );
}
