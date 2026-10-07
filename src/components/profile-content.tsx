import Link from "next/link";

// Preview the profile layout until accounts and saved trips are available.
export function ProfileContent() {
  return (
    <main id="main" className="page profile-page">
      <h1>Profile</h1>
      <div className="profile-layout">
        <section className="profile-card">
          <div className="profile-card-heading">
            <h2>Your profile</h2>
          </div>
          <div className="stack-form">
            <label>
              Display name
              <input
                name="name"
                maxLength={50}
                placeholder="What should we call you?"
                autoComplete="nickname"
              />
              <span className="field-hint">
                This is the name shown on your community posts.
              </span>
            </label>
            <button className="button" type="button" disabled>
              Save changes
            </button>
          </div>
          <p className="demo-note">
            Profiles and saved activity are not available yet. Changes to this
            form are not saved.
          </p>
        </section>
        <aside className="profile-summary">
          <h2>Your activity</h2>
          <div className="profile-stats">
            <div>
              <strong>0</strong>
              <span>planned trips</span>
            </div>
            <div>
              <strong>0</strong>
              <span>shared stories</span>
            </div>
          </div>
          <Link className="button button-outline full-width" href="/home">
            Explore destinations
          </Link>
        </aside>
      </div>
    </main>
  );
}
