"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { CountryDTO, TripDTO } from "@/lib/dto";
import { formatDateRange } from "@/lib/client-api";

// Lowercase without accents, so "Zurich" finds "Zürich" and "sao paulo" finds "São Paulo".
const fold = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .trim();

const PRICE_LABELS: Record<string, string> = {
  budget: "Budget",
  moderate: "Moderate",
  expensive: "Expensive",
  luxury: "Luxury",
};

// Show destination search, the supported destinations and saved trips.
export function HomeContent({
  countries,
  trips,
}: {
  countries: CountryDTO[];
  trips: TripDTO[] | null;
}) {
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const router = useRouter();
  const supported = countries
    .map(
      (country) =>
        `${country.name} (${country.cities.map((city) => city.name).join(", ")})`,
    )
    .join("; ");

  // Open a unique country or city match, or explain what is supported.
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = fold(query.replace(/,.*$/, ""));
    if (!value) {
      setError("Enter a destination, or choose one below.");
      return;
    }
    const country = countries.find((item) => fold(item.name) === value);
    if (country) {
      router.push(`/trip/${country.slug}`);
      return;
    }
    const cities = countries.flatMap((item) =>
      item.cities
        .filter((city) => fold(city.name).includes(value))
        .map((city) => ({ city, country: item })),
    );
    const partialCountries = countries.filter((item) =>
      fold(item.name).includes(value),
    );
    if (cities.length === 1) {
      router.push(`/trip/${cities[0].country.slug}?city=${cities[0].city.slug}`);
    } else if (!cities.length && partialCountries.length === 1) {
      router.push(`/trip/${partialCountries[0].slug}`);
    } else if (cities.length > 1) {
      setError(
        `Several cities match: ${cities.map(({ city }) => city.name).join(", ")}. Type more of the name.`,
      );
    } else {
      setError(
        `“${query.trim()}” isn’t supported yet. LocaliTea currently covers ${supported}.`,
      );
    }
  }

  return (
    <main id="main" className="page home-page">
      <h1>Where are you going?</h1>
      <form className="search-form" onSubmit={search}>
        <div className="search-input">
          <input
            aria-label="Search destination"
            list="destinations"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setError("");
            }}
            placeholder="Search a country or city"
          />
          <datalist id="destinations">
            {countries.map((country) => (
              <option key={country.slug} value={country.name} />
            ))}
            {countries.flatMap((country) =>
              country.cities.map((city) => (
                <option key={city.slug} value={`${city.name}, ${country.name}`} />
              )),
            )}
          </datalist>
        </div>
        <button className="button" type="submit">
          Search
        </button>
      </form>
      {error && (
        <p className="form-error search-error" role="alert">
          {error}
        </p>
      )}
      <section className="section-space">
        <h2>Available destinations</h2>
        {countries.length ? (
          <div className="destination-grid">
            {countries.map((country) => (
              <Link
                className="destination-card"
                href={`/trip/${country.slug}`}
                key={country.slug}
              >
                <span className="destination-name">
                  {country.name}
                  <span className="destination-cities">
                    {country.cities.map((city) => city.name).join(" · ")}
                  </span>
                </span>
              </Link>
            ))}
          </div>
        ) : (
          <div className="empty-state">
            No destinations are set up yet. Run the database migrations (see
            README).
          </div>
        )}
      </section>
      <section className="section-space">
        <h2>Your trips</h2>
        {trips === null ? (
          <div className="empty-state">
            <p>
              <Link href="/login?next=/home">Log in</Link> to see your saved
              trips, or <Link href="/signup">create an account</Link> to plan
              one.
            </p>
          </div>
        ) : trips.length ? (
          <div className="saved-trips">
            {trips.map((trip) => (
              <Link
                className="saved-trip"
                href={
                  trip.hasResults
                    ? `/guide/${trip.id}`
                    : `/trip/${trip.countrySlug}?edit=${trip.id}`
                }
                key={trip.id}
              >
                <div>
                  <p>
                    <strong>
                      {trip.cityName}, {trip.countryName}
                    </strong>
                  </p>
                  <p>{formatDateRange(trip.startDate, trip.endDate)}</p>
                </div>
                <span className="trip-budget">
                  {trip.hasResults ? "View guide" : "Finish planning"}
                  {trip.priceRange ? ` · ${PRICE_LABELS[trip.priceRange]}` : ""}
                </span>
              </Link>
            ))}
          </div>
        ) : (
          <div className="empty-state">
            No saved trips yet. Choose a destination above to plan one.
          </div>
        )}
      </section>
    </main>
  );
}
