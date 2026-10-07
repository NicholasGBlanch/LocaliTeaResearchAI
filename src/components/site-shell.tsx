"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

// Choose navigation links based on the current page.
export function SiteHeader() {
  const path = usePathname();
  const publicPage = ["/", "/login", "/signup", "/logout"].includes(path);
  return (
    <header className="site-header">
      <Link className="brand" href={publicPage ? "/" : "/home"}>
        LocaliTea
      </Link>
      <nav aria-label="Main navigation" className="main-nav">
        {publicPage ? (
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
            <Link
              href="/profile"
              aria-current={path === "/profile" ? "page" : undefined}
            >
              Profile
            </Link>
            <Link href="/login">Log in</Link>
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
