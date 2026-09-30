"use client";
import { useRef, useState, type FormEvent } from "react";
import { destinations, getDestination, samplePosts, formatDate, type Post } from "@/lib/data";
import { useLocalStore } from "./local-store";
import { InfoNote } from "./site-shell";

export function CommunityContent() {
  const { data, ready, update } = useLocalStore();
  const [filter, setFilter] = useState("all");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const posts = [...data.posts, ...samplePosts].filter(post => filter === "all" || post.destination === filter);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = String(form.get("text")).trim();
    if (text.length < 10) { setError("Share a little more — at least 10 characters."); return; }
    const post: Post = { id: crypto.randomUUID(), name: data.name || "Fellow traveler", destination: String(form.get("destination")), date: new Date().toISOString().slice(0, 10), text };
    update(current => ({ ...current, posts: [post, ...current.posts] }));
    setFilter(post.destination);
    dialog.current?.close();
    event.currentTarget.reset();
    setStatus("Your post is saved in this browser.");
  }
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
            {destinations.map((destination) => (
              <option value={destination.slug} key={destination.slug}>
                {destination.name}, {destination.country}
              </option>
            ))}
          </select>
        </label>
        <button
          className="button"
          disabled={!ready}
          onClick={() => {
            setError("");
            dialog.current?.showModal();
          }}
        >
          New post
        </button>
      </div>

      {status && (
        <p className="success-message" role="status">
          {status}
        </p>
      )}

      <div className="community-layout">
        <section aria-label="Community posts" className="post-list">
          {posts.map((post) => (
            <article className="post-card" key={post.id}>
              <div className="post-header">
                <div>
                  <h2>{post.name}</h2>
                  <p>
                    {getDestination(post.destination)?.name} <span>·</span>{" "}
                    {formatDate(post.date)}
                  </p>
                </div>
                <span className="post-badge">
                  {post.sample ? "Sample post" : "Your local post"}
                </span>
              </div>
              <p className="post-text">{post.text}</p>
            </article>
          ))}
        </section>
      </div>

      <dialog ref={dialog} className="post-dialog">
        <div className="dialog-heading">
          <div>
            <h2>New post</h2>
          </div>
          <button
            className="close-button"
            aria-label="Close new post"
            onClick={() => dialog.current?.close()}
          >
            ×
          </button>
        </div>

        <form className="stack-form" onSubmit={submit}>
          <label>
            Destination
            <select
              name="destination"
              defaultValue={filter === "all" ? destinations[0].slug : filter}
            >
              {destinations.map((destination) => (
                <option key={destination.slug} value={destination.slug}>
                  {destination.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Your story
            <textarea
              name="text"
              placeholder="A little discovery, a favorite moment, or a question for fellow travelers…"
              rows={6}
              required
              minLength={10}
              maxLength={1500}
            />
          </label>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <p className="field-hint">
            Posting as {data.name || "Fellow traveler"}. Saved only in this browser.
          </p>
          <button className="button" type="submit">
            Share post{" "}
          </button>
        </form>
      </dialog>
    </main>
  );
}
