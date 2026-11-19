"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import styles from "./homepage-navigation.module.css";

type HomepageHeaderProps = {
  signedIn: boolean;
  loggingOut: boolean;
  onLogOut: () => Promise<void>;
};

function HomepageHeader({ signedIn, loggingOut, onLogOut }: HomepageHeaderProps) {
  const [openDisclosure, setOpenDisclosure] = useState<"menu" | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const path = usePathname();

  useEffect(() => {
    if (!openDisclosure) return;

    const container = menuRef;
    const trigger = menuButtonRef;
    function dismissOutside(event: PointerEvent | FocusEvent) {
      if (event.target instanceof Node && !container.current?.contains(event.target)) {
        setOpenDisclosure(null);
      }
    }
    function dismissWithEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpenDisclosure(null);
        trigger.current?.focus();
      }
    }
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("focusin", dismissOutside);
    document.addEventListener("keydown", dismissWithEscape);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("focusin", dismissOutside);
      document.removeEventListener("keydown", dismissWithEscape);
    };
  }, [openDisclosure]);

  return (
    <header className={styles.header}>
      <div className={styles.menuContainer} ref={menuRef}>
        <button
          type="button"
          className={styles.menuButton}
          ref={menuButtonRef}
          aria-label="Navigation menu"
          aria-expanded={openDisclosure === "menu"}
          aria-controls="homepage-navigation-menu"
          onClick={() => setOpenDisclosure(openDisclosure === "menu" ? null : "menu")}
        >
          <svg width="34" height="28" viewBox="0 0 34 28" fill="none" aria-hidden="true">
            <path d="M1 3H33M1 14H33M1 25H33" stroke="currentColor" strokeWidth="2.5" />
          </svg>
        </button>
        {openDisclosure === "menu" && (
          <nav id="homepage-navigation-menu" className={styles.menu} aria-label="All navigation">
            <Link href="/">{path === "/assistant" ? "World map" : "Explore"}</Link>
            <Link href="/home">Plan a Trip</Link>
            <Link href="/research-agent" aria-current={path === "/research-agent" ? "page" : undefined}>Travel Research</Link>
            <Link href="/community">Community</Link>
            <Link href="/assistant" onClick={() => setOpenDisclosure(null)} aria-current={path === "/assistant" ? "page" : undefined}>AI Travel Assistant</Link>
            <Link href="/sources">About</Link>
            <div className={styles.menuAccount}>
              {signedIn ? (
                <>
                  <Link href="/profile">Profile</Link>
                  <button type="button" onClick={onLogOut} disabled={loggingOut}>
                    {loggingOut ? "Logging out…" : "Log out"}
                  </button>
                </>
              ) : (
                <>
                  <Link href="/login">Log in</Link>
                  <Link href="/signup">Create account</Link>
                </>
              )}
            </div>
          </nav>
        )}
      </div>
      <nav className={styles.links} aria-label="Main navigation">
        <Link href="/">{path === "/assistant" ? "World map" : "Explore"}</Link>
        <Link href="/home">Plan a Trip</Link>
            <Link href="/research-agent" aria-current={path === "/research-agent" ? "page" : undefined}>Travel Research</Link>
        <Link href="/community">Community</Link>
        <Link href="/assistant" aria-current={path === "/assistant" ? "page" : undefined}>AI Travel Assistant</Link>
        <Link href="/sources">About</Link>
      </nav>
      <div className={styles.account}>
        {signedIn ? (
          <>
            <Link className={styles.profile} href="/profile">Profile</Link>
            <button type="button" className={styles.login} onClick={onLogOut} disabled={loggingOut}>
              {loggingOut ? "Logging out…" : "Log out"}
            </button>
          </>
        ) : (
          <Link className={styles.login} href="/login">Log in</Link>
        )}
      </div>
      <Link className={styles.brand} href="/" aria-label="LocaliTea home">
        <svg width="29" height="38" viewBox="0 0 29 38" fill="none" aria-hidden="true">
          <path d="M14.5 1C7 1 1 7 1 14.5C1 24 14.5 37 14.5 37S28 24 28 14.5C28 7 22 1 14.5 1Z" fill="currentColor" />
          <circle cx="14.5" cy="14" r="5.5" fill="white" />
        </svg>
        <span>LocaliTea</span>
      </Link>
    </header>
  );
}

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

  if (path === "/" || path === "/assistant" || path === "/research-agent") {
    return <HomepageHeader signedIn={signedIn} loggingOut={loggingOut} onLogOut={logOut} />;
  }

  return (
    <header className="site-header">
      <Link className="brand" href="/">
        LocaliTea
      </Link>
      <nav aria-label="Main navigation" className="main-nav">
        <Link href="/" aria-current={path === "/" ? "page" : undefined}>World map</Link>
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
        <Link href="/assistant">AI Travel Assistant</Link>
        <Link href="/research-agent" aria-current={path === "/research-agent" ? "page" : undefined}>Travel Research</Link>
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
