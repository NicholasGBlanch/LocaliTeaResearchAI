"use client";

import { useState, type FormEvent } from "react";
import { countries, findCountry } from "@/lib/world-map/country-data";
import styles from "./world-map.module.css";

export function DestinationSearch({ onSelect }: { onSelect: (id: string) => void }) {
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!query.trim()) {
      setError("Enter a country name to explore the map.");
      return;
    }
    const match = findCountry(query);
    if (match) {
      setError("");
      onSelect(match.id);
    } else {
      setError(`No country found for “${query.trim()}”. Try a full country name, such as Japan. City and experience search is coming later.`);
    }
  }

  return (
    <div className={styles.searchArea}>
      <form className={styles.search} onSubmit={search} role="search" aria-label="Explore countries">
        <svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <circle cx="10.5" cy="10.5" r="7.2" />
          <path d="m16 16 5 5" />
        </svg>
        <input
          type="search"
          aria-label="Search destinations"
          aria-describedby={error ? "destination-search-feedback" : undefined}
          aria-invalid={Boolean(error)}
          list="world-countries"
          placeholder="Search destinations, cities, or experiences..."
          autoComplete="off"
          value={query}
          onChange={(event) => { setQuery(event.target.value); setError(""); }}
        />
        <datalist id="world-countries">
          {countries.map((country) => <option key={country.id} value={country.name} />)}
        </datalist>
        <button type="submit">Search</button>
      </form>
      <p id="destination-search-feedback" className={styles.searchFeedback} role="status">{error}</p>
    </div>
  );
}
