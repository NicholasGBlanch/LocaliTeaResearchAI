"use client";
import Link from "next/link";
import Image from "next/image";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { destinations, getDestination, tripDates } from "@/lib/data";
import { useLocalStore } from "./local-store";

export function HomeContent() {
  const { data, ready } = useLocalStore();
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const router = useRouter();
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = query.trim().toLowerCase();
    const matches = destinations.filter(destination => value && `${destination.name} ${destination.country}`.toLowerCase().includes(value));
    if (matches.length === 1) router.push(`/trip/${matches[0].slug}`);
    else setError(value ? `That destination isn’t available. Try ${destinations.map(destination => destination.name).join(", ")} below.` : "Enter a destination, or choose one below.");
  }
  return (
    <main id="main" className="page home-page">
      <h1>Where are you going?</h1>
      <form className="search-form" onSubmit={search}>
        <div className="search-input">
          <input aria-label="Search destination" list="destinations" value={query} onChange={event => { setQuery(event.target.value); setError(""); }} placeholder="Search destination" />
          <datalist id="destinations">{destinations.map(destination => <option key={destination.slug} value={destination.name} />)}</datalist>
        </div>
        <button className="button" type="submit">Search</button>
      </form>
      {error && <p className="form-error search-error" role="alert">{error}</p>}
      <section className="section-space">
        <h2>Available destinations</h2>
        <div className="destination-grid">
          {destinations.map(destination => (
            <Link className="destination-card" href={`/trip/${destination.slug}`} key={destination.slug}>
              {destination.image && <Image src={destination.image} alt="" fill sizes="(max-width: 600px) 33vw, (max-width: 1050px) 30vw, 350px" className="destination-image" />}
              <span className="destination-name">{destination.name}</span>
            </Link>
          ))}
        </div>
      </section>
      <section className="section-space">
        <h2>Your trips</h2>
        {!ready ? <div className="empty-state">Loading your trips…</div> : data.trips.length ? <div className="saved-trips">{data.trips.map(trip => {
          const destination = getDestination(trip.destination);
          return destination && <Link href={`/guide/${trip.id}`} className="saved-trip" key={trip.id}><div><h3>{destination.name}</h3><p>{tripDates(trip)}</p></div><span className="trip-budget">{trip.budget}</span></Link>;
        })}</div> : <div className="empty-state">No trips yet. Search a destination to start.</div>}
      </section>
    </main>
  );
}
