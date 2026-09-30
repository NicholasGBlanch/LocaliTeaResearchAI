import type { Metadata } from "next";
import { SiteHeader } from "@/components/site-shell";
import { LocalStore } from "@/components/local-store";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "LocaliTea", template: "%s | LocaliTea" },
  description: "Cafés, packing list and local etiquette in one place.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body><LocalStore><a className="skip-link" href="#main">Skip to content</a><div className="site-frame"><SiteHeader />{children}</div></LocalStore></body>
    </html>
  );
}
