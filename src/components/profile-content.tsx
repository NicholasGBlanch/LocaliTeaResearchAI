"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useLocalStore } from "./local-store";
export function ProfileContent() {
  const { data, ready, update } = useLocalStore();
  const [status, setStatus] = useState("");
  function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); const name = String(new FormData(event.currentTarget).get("name")).trim(); if (!name) { setStatus("Please enter a display name."); return; } update(current => ({ ...current, name })); setStatus("Your profile has been updated."); }
  return <main id="main" className="page profile-page"><h1>Profile</h1><div className="profile-layout"><section className="profile-card"><div className="profile-card-heading"><div><h2>Your profile</h2></div></div>{ready && <form className="stack-form" onSubmit={submit}><label>Display name<input key={data.name} name="name" defaultValue={data.name} maxLength={50} required placeholder="What should we call you?" autoComplete="nickname" /><span className="field-hint">This is the name shown on your community posts.</span></label><button className="button" type="submit">Save changes </button>{status && <p role="status" className="success-message">{status}</p>}</form>}<div className="demo-note">Your display name, trips, and posts are saved only in this browser. This demo has no authentication and stores no email or password.</div></section><aside className="profile-summary"><h2>Your activity</h2><div className="profile-stats"><div><strong>{data.trips.length}</strong><span>planned trips</span></div><div><strong>{data.posts.length}</strong><span>shared stories</span></div></div><Link className="button button-outline full-width" href="/home">Explore your trips </Link><Link className="guest-link" href="/logout">Log out </Link></aside></div></main>;
}
