"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api, RequestError } from "@/lib/client-api";

// Share the form layout between login and signup.
export function AuthForm({
  signup = false,
  next = "/home",
}: {
  signup?: boolean;
  next?: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    setPending(true);
    setError("");
    setFields({});
    try {
      await api(signup ? "/api/auth/signup" : "/api/auth/login", "POST", form);
      router.push(next);
      router.refresh();
    } catch (problem) {
      setPending(false);
      if (problem instanceof RequestError) {
        setFields(problem.fields);
        setError(problem.message);
      } else {
        setError("Something went wrong. Please try again.");
      }
    }
  }

  const fieldError = (name: string) =>
    fields[name] && (
      <span className="field-error" id={`${name}-error`}>
        {fields[name]}
      </span>
    );

  return (
    <main id="main" className="page auth-page">
      <section className="auth-card">
        <h1>{signup ? "Create account" : "Log in"}</h1>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <form className="stack-form section-space" onSubmit={submit} noValidate>
          {signup && (
            <label>
              Display name
              <input
                name="name"
                autoComplete="nickname"
                maxLength={50}
                required
                aria-invalid={Boolean(fields.name)}
                aria-describedby={fields.name ? "name-error" : undefined}
              />
              {fieldError("name")}
            </label>
          )}
          <label>
            Email
            <input
              name="email"
              type="email"
              autoComplete="email"
              required
              aria-invalid={Boolean(fields.email)}
              aria-describedby={fields.email ? "email-error" : undefined}
            />
            {fieldError("email")}
          </label>
          <label>
            Password
            <input
              name="password"
              type="password"
              autoComplete={signup ? "new-password" : "current-password"}
              required
              aria-invalid={Boolean(fields.password)}
              aria-describedby={fields.password ? "password-error" : undefined}
            />
            {signup && !fields.password && (
              <span className="field-hint">
                At least 10 characters, with a letter and a number.
              </span>
            )}
            {fieldError("password")}
          </label>
          {signup && (
            <label>
              Confirm password
              <input
                name="confirm"
                type="password"
                autoComplete="new-password"
                required
                aria-invalid={Boolean(fields.confirm)}
                aria-describedby={fields.confirm ? "confirm-error" : undefined}
              />
              {fieldError("confirm")}
            </label>
          )}
          <div>
            <button className="button" type="submit" disabled={pending}>
              {pending
                ? signup
                  ? "Creating account…"
                  : "Logging in…"
                : signup
                  ? "Create account"
                  : "Log in"}
            </button>
          </div>
        </form>
        <p className="auth-switch">
          <Link
            href={`${signup ? "/login" : "/signup"}${next !== "/home" ? `?next=${encodeURIComponent(next)}` : ""}`}
          >
            {signup ? "Log in" : "Create account"}
          </Link>
        </p>
        <Link className="guest-link" href="/home">
          Explore destinations
        </Link>
      </section>
    </main>
  );
}
