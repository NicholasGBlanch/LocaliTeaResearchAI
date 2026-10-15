"use client"; // Error boundaries must be Client Components
import Link from "next/link";
import { useEffect } from "react";

// Shown when a page fails to load, e.g. when the database is unreachable.
export default function PageError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main id="main" className="page auth-page">
      <div className="empty-state" role="alert">
        <h1>We couldn’t load this page.</h1>
        <p>
          LocaliTea couldn’t reach its data just now. Please try again in a
          moment.
        </p>
        <button className="button" type="button" onClick={() => retry()}>
          Try again
        </button>{" "}
        <Link className="button button-outline" href="/home">
          Back to destinations
        </Link>
      </div>
    </main>
  );
}
