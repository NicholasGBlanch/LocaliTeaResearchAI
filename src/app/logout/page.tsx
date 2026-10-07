import Link from "next/link";

// Explain that the preview has no account session to sign out of.
export default function LogoutPage() {
  return (
    <main id="main" className="page auth-page">
      <section className="auth-card centered">
        <h1>Accounts are not available yet.</h1>
        <p>There is no active account session in this preview.</p>
        <Link className="button full-width" href="/home">
          Explore destinations
        </Link>
      </section>
    </main>
  );
}
