"use client";
import Link from "next/link";
import Image from "next/image";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { destinations } from "@/lib/data";

// Show destination search and the available trip previews.
export function HomeContent() {
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const router = useRouter();

  // Open a unique destination match or show a search hint.
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = query.trim().toLowerCase();
    const matches = destinations.filter(
      (destination) =>
        value &&
        `${destination.name} ${destination.country}`
          .toLowerCase()
          .includes(value),
    );
    if (matches.length === 1) {
      router.push(`/trip/${matches[0].slug}`);
    } else {
      const availableNames = destinations
        .map((destination) => destination.name)
        .join(", ");

      setError(
        value
          ? `That destination isn’t available. Try ${availableNames} below.`
          : "Enter a destination, or choose one below.",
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
            placeholder="Search destination"
          />
          <datalist id="destinations">
            {destinations.map((destination) => (
              <option key={destination.slug} value={destination.name} />
            ))}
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
        <div className="destination-grid">
          {destinations.map((destination) => (
            <Link
              className="destination-card"
              href={`/trip/${destination.slug}`}
              key={destination.slug}
            >
              {destination.image && (
                <Image
                  src={destination.image}
                  alt=""
                  fill
                  sizes="(max-width: 600px) 33vw, (max-width: 1050px) 30vw, 350px"
                  className="destination-image"
                />
              )}
              <span className="destination-name">{destination.name}</span>
            </Link>
          ))}
        </div>
      </section>
      <section className="section-space">
        <h2>Your trips</h2>
        <div className="empty-state">
          Saved trips are not available yet. You can still explore destinations
          and try the trip form.
        </div>
      </section>
    </main>
  );
}
