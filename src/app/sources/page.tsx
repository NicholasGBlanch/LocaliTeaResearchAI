import Link from "next/link";

export const metadata = { title: "Sources & limits" };

// Explain the preview's data sources and limitations.
export default function SourcesPage() {
  return (
    <main id="main" className="page sources-page">
      <section className="page-heading">
        <h1>Sources &amp; limits</h1>
      </section>
      <div className="prose-card">
        <h2>A preview with sample content</h2>
        <p>
          LocaliTea is a travel-planning preview. Café ideas are illustrative,
          not actual business listings or verified recommendations. Venue
          addresses, opening hours, prices, and live weather are not connected.
        </p>
        <h2>Planning features</h2>
        <p>
          You can explore destinations and try the trip preference form. Saving
          trips, generating saved guides, and saving packing checks are not
          available yet.
        </p>
        <h2>Double-check the important things</h2>
        <p>
          Confirm travel details with official destination resources and the
          venues themselves. Allergy reminders do not mean a venue is
          allergen-free. Customs, etiquette, and packing suggestions are general
          guidance.
        </p>
        <h2>Sample community stories</h2>
        <p>
          The community currently contains labeled sample posts. Publishing
          stories is not available yet.
        </p>
        <h2>Accounts and saved information</h2>
        <p>
          Accounts and saving are not connected yet. Form entries are not saved
          or submitted.
        </p>
        <Link className="button" href="/home">
          Back to exploring
        </Link>
      </div>
    </main>
  );
}
