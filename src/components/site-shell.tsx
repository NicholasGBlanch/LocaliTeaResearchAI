"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";

// Choose navigation links based on the current page and session.
export function SiteHeader({ signedIn }: { signedIn: boolean }) {
  const path = usePathname();
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);
  const publicPage = ["/", "/login", "/signup", "/logout"].includes(path);

  async function logOut() {
    setLoggingOut(true);
    await fetch("/api/auth/logout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    }).catch(() => null);
    setLoggingOut(false);
    router.push("/logout");
    router.refresh();
  }

  return (
    <header className="site-header">
      <Link className="brand" href={signedIn ? "/home" : "/"}>
        LocaliTea
      </Link>
      <nav aria-label="Main navigation" className="main-nav">
        {!signedIn && publicPage ? (
          <>
            {path !== "/login" && <Link href="/login">Log in</Link>}
            {path !== "/signup" && (
              <Link
                className={path === "/" ? "button button-small" : ""}
                href="/signup"
              >
                Create account
              </Link>
            )}
          </>
        ) : (
          <>
            <Link
              href="/home"
              aria-current={path === "/home" ? "page" : undefined}
            >
              Home
            </Link>
            <Link
              href="/community"
              aria-current={path === "/community" ? "page" : undefined}
            >
              Community
            </Link>
            {signedIn ? (
              <>
                <Link
                  href="/profile"
                  aria-current={path === "/profile" ? "page" : undefined}
                >
                  Profile
                </Link>
                <button
                  type="button"
                  className="link-button"
                  onClick={logOut}
                  disabled={loggingOut}
                >
                  {loggingOut ? "Logging out…" : "Log out"}
                </button>
              </>
            ) : (
              <Link href="/login">Log in</Link>
            )}
          </>
        )}
      </nav>
    </header>
  );
}
// Show the relevant disclaimer for travel advice or community posts.
export function InfoNote({ community = false }: { community?: boolean }) {
  return (
    <aside className="info-note">
      {community ? (
        "Community posts are not verified travel information."
      ) : (
        <>
          [mascot] Info may be incomplete, outdated or inaccurate. Verify
          anything important. <Link href="/sources">Sources &amp; limits</Link>
        </>
      )}
    </aside>
  );
}
