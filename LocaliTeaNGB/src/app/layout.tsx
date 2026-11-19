import type { Metadata } from "next";
import { SiteHeader } from "@/components/site-shell";
import { getCurrentUser } from "@/lib/auth/session";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "LocaliTea", template: "%s | LocaliTea" },
  description: "Cafés, packing list and local etiquette in one place.",
};

// Wrap every page with shared navigation and a skip-to-content link.
export default async function RootLayout({ children }: LayoutProps<"/">) {
  // If the database is unreachable, render the header as signed out and let
  // the page's own error boundary explain the problem.
  const user = await getCurrentUser().catch(() => null);
  return (
    <html lang="en">
      <body>
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        <div className="site-frame">
          <SiteHeader signedIn={Boolean(user)} />
          {children}
        </div>
      </body>
    </html>
  );
}
