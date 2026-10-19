"use client";
import { useState } from "react";
import { samplePosts, formatDate } from "@/lib/data";
import { InfoNote } from "./site-shell";

// Filter sample community posts by destination.
export function CommunityContent({
  countries,
}: {
  countries: { slug: string; name: string }[];
}) {
  const [filter, setFilter] = useState("all");
  const posts = samplePosts.filter(
    (post) => filter === "all" || post.destination === filter,
  );
  const countryName = (slug: string) =>
    countries.find((country) => country.slug === slug)?.name ?? slug;

  return (
    <main id="main" className="page community-page">
      <h1>Community</h1>
      <InfoNote community />
      <div className="community-toolbar">
        <label className="filter-label">
          <select
            aria-label="Filter by destination"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          >
            <option value="all">All destinations</option>
            {countries.map((country) => (
              <option value={country.slug} key={country.slug}>
                {country.name}
              </option>
            ))}
          </select>
        </label>
        <button className="button" disabled>
          New post
        </button>
      </div>
      <p className="demo-note">
        Browse the sample stories below. Posting is not available yet.
      </p>
      <div className="community-layout">
        <section aria-label="Community posts" className="post-list">
          {posts.map((post) => (
            <article className="post-card" key={post.id}>
              <div className="post-header">
                <div>
                  <h2>{post.name}</h2>
                  <p>
                    {countryName(post.destination)} <span>·</span>{" "}
                    {formatDate(post.date)}
                  </p>
                </div>
                <span className="post-badge">Sample post</span>
              </div>
              <p className="post-text">{post.text}</p>
            </article>
          ))}
          {posts.length === 0 && (
            <p className="empty-state">No posts for this destination yet.</p>
          )}
        </section>
      </div>
    </main>
  );
}
