import Link from "next/link";

// Share the disabled form layout between login and signup previews.
export function AuthForm({ signup = false }: { signup?: boolean }) {
  return (
    <main id="main" className="page auth-page">
      <section className="auth-card">
        <h1>{signup ? "Create account" : "Log in"}</h1>
        <p className="demo-note">
          Accounts are not available yet. You can still explore the preview.
        </p>
        <form className="stack-form">
          {signup && (
            <label>
              Display name
              <input name="name" autoComplete="nickname" disabled />
            </label>
          )}
          <label>
            Email
            <input name="email" type="email" autoComplete="email" disabled />
          </label>
          <label>
            Password
            <input
              name="password"
              type="password"
              autoComplete={signup ? "new-password" : "current-password"}
              disabled
            />
          </label>
          {signup && (
            <label>
              Confirm password
              <input
                name="confirm"
                type="password"
                autoComplete="new-password"
                disabled
              />
            </label>
          )}
          <div>
            <button className="button" type="submit" disabled>
              {signup ? "Create account" : "Log in"}
            </button>
          </div>
        </form>
        <p className="auth-switch">
          <Link href={signup ? "/login" : "/signup"}>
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
