import Link from "next/link";

export const metadata = { title: "Sources & limits" };

// Explain where LocaliTea's information comes from and its limits.
export default function SourcesPage() {
  return (
    <main id="main" className="page sources-page">
      <section className="page-heading">
        <h1>Sources &amp; limits</h1>
      </section>
      <div className="prose-card">
        <h2>Where the information comes from</h2>
        <ul className="note-list">
          <li>
            <strong>World map:</strong>{" "}
            <a href="https://www.naturalearthdata.com/">Natural Earth</a>{" "}
            country boundaries, populated places, and satellite-derived{" "}
            <a href="https://www.naturalearthdata.com/downloads/50m-raster-data/50m-natural-earth-1/">land cover and shaded relief</a>{" "}
            (public domain), with
            additional settlement coordinates from{" "}
            <a href="https://www.geonames.org/">GeoNames</a>{" "}
            (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>).
            The local snapshots are projected and simplified for display; city
            pins are a selection of capitals and larger settlements, not a live
            travel ranking. Boundaries follow Natural Earth’s default treatment
            of disputed territories. Flag artwork is from{" "}
            <a href="https://github.com/lipis/flag-icons">flag-icons</a> (MIT).
          </li>
          <li>
            <strong>Cafés:</strong>{" "}
            <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>{" "}
            (© OpenStreetMap contributors, ODbL), read through the Overpass API,
            and café listings from{" "}
            <a href="https://en.wikivoyage.org">Wikivoyage</a> city articles
            (CC BY-SA). Nearby parks, galleries, bookshops, viewpoints, public
            transport and nightlife also come from OpenStreetMap.
          </li>
          <li>
            <strong>Customs and etiquette:</strong> the “Respect” and
            “Tipping” sections of Wikivoyage country articles, and the “Laws and
            cultural differences” section of{" "}
            <a href="https://www.gov.uk/foreign-travel-advice">
              GOV.UK foreign travel advice
            </a>{" "}
            (Open Government Licence v3.0).
          </li>
          <li>
            <strong>Weather:</strong>{" "}
            <a href="https://open-meteo.com">Open-Meteo</a> (CC BY 4.0): a live
            forecast for trips starting within 16 days, and typical conditions
            from ten years of historical data otherwise.
          </li>
          <li>
            <strong>Packing evidence:</strong> health and insurance passages from
            GOV.UK travel advice and Wikivoyage, and plug types from Wikipedia’s{" "}
            <a href="https://en.wikipedia.org/wiki/Mains_electricity_by_country">
              Mains electricity by country
            </a>{" "}
            (CC BY-SA). Each item shows the text it is based on.
          </li>
          <li>
            <strong>LocaliTea team notes:</strong> a few notes written by the
            team are labelled as such and are not linked to an external source.
          </li>
        </ul>
        <h2>How it is collected</h2>
        <p>
          LocaliTea only uses documented public APIs or public pages whose
          robots.txt allows automated access. It identifies itself, sends one
          request at a time, and stores where and when each record was
          retrieved. Data is reused while fresh (cafés for 14 days, etiquette
          and packing evidence for 30 days, climate data for 180 days) and
          refreshed when you generate a guide after that.
        </p>
        <h2>Double-check the important things</h2>
        <p>
          Café details change: places close, move or change their hours. Our
          sources have no ratings, and only some Wikivoyage listings have a
          price level. Weather averages are not forecasts. Customs vary by
          region, community and situation, and GOV.UK advice is written for
          British travellers. Confirm anything important with official sources
          and the venues themselves.
        </p>
        <h2>Allergies</h2>
        <p>
          Allergy reminders never mean a venue is allergen-free. When a listing
          says a café offers gluten-free, lactose-free or vegan options, we say
          so, but you still need to ask staff about your allergies.
        </p>
        <h2>Your information</h2>
        <p>
          Your preferences and trips are stored in your account so you can come
          back to them. They are used only to tailor your guide and are never
          sent to the data sources: LocaliTea asks the sources about
          destinations, not about you.
        </p>
        <h2>Community</h2>
        <p>
          The community currently contains labelled sample posts. Publishing
          stories is not available yet.
        </p>
        <Link className="button" href="/home">
          Back to exploring
        </Link>
      </div>
    </main>
  );
}
