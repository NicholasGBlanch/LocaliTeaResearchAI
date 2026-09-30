import Link from "next/link";
export default function NotFound() { return <main id="main" className="page auth-page"><div className="empty-state"><h1>Page not found</h1><p>This page or destination isn’t available yet.</p><Link className="button" href="/home">Explore destinations </Link></div></main>; }
