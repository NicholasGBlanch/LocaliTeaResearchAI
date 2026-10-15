import Link from "next/link";
import { getCurrentUser } from "@/lib/auth/session";

export const metadata = { title: "Logged out" };

// Confirm the session has ended (the header's Log out button ends it).
export default async function LogoutPage() {
  const user = await getCurrentUser();
  return (
    <main id="main" className="page auth-page">
      <section className="auth-card centered">
        {user ? (
          <>
            <h1>You&apos;re still logged in.</h1>
            <p>Use the Log out button at the top of the page to end your session.</p>
          </>
        ) : (
          <>
            <h1>You&apos;re logged out.</h1>
            <p>Your session has ended on this device.</p>
            <Link className="button full-width" href="/login">
              Log in again
            </Link>
          </>
        )}
        <Link className="guest-link" href="/home">
          Explore destinations
        </Link>
      </section>
    </main>
  );
}
