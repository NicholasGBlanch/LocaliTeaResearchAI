"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useLocalStore } from "./local-store";

export function AuthForm({ signup = false }: { signup?: boolean }) {
  const [error, setError] = useState("");
  const { update, ready } = useLocalStore();
  const router = useRouter();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (signup && !String(form.get("name")).trim()) { setError("Please enter a display name."); return; }
    if (signup && form.get("password") !== form.get("confirm")) { setError("Those passwords don’t match. Give it another try."); return; }
    update(current => ({ ...current, name: signup ? String(form.get("name")).trim() : current.name || "Fellow traveler" }));
    router.push("/home");
  }
  return <main id="main" className="page auth-page">
    <section className="auth-card">
      <h1>{signup ? "Create account" : "Log in"}</h1>
      <form onSubmit={submit} className="stack-form">
        {signup && <label>Display name<input name="name" autoComplete="nickname" maxLength={50} required /></label>}
        <label>Email<input name="email" type="email" autoComplete="email" required /></label>
        <label>Password<input name="password" type="password" autoComplete={signup ? "new-password" : "current-password"} minLength={signup ? 6 : 1} required /></label>
        {signup && <label>Confirm password<input name="confirm" type="password" autoComplete="new-password" required /></label>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <div><button className="button" disabled={!ready} type="submit">{signup ? "Create account" : "Log in"}</button></div>
      </form>
      <p className="auth-switch">{signup && "Have an account? "}<Link href={signup ? "/login" : "/signup"}>{signup ? "Log in" : "Create account"}</Link></p>
      <p className="demo-note">Demo only. No authentication. Email and passwords are not stored.</p>
    </section>
  </main>;
}
