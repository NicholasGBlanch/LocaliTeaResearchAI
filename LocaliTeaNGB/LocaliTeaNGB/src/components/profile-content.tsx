"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import type { Options, PreferencesDTO, UserDTO } from "@/lib/dto";
import { api, RequestError } from "@/lib/client-api";
import { AGE_OPTIONS, PRICE_OPTIONS, TagField } from "./trip-form";

// Edit the display name and the preferences new trips start from.
export function ProfileContent({
  user,
  preferences,
  tripCount,
  options,
}: {
  user: UserDTO;
  preferences: PreferencesDTO;
  tripCount: number;
  options: Options;
}) {
  const [name, setName] = useState(user.name ?? "");
  const [priceRange, setPriceRange] = useState(preferences.priceRange ?? "");
  const [ageRange, setAgeRange] = useState(preferences.ageRange ?? "");
  const [alcohol, setAlcohol] = useState(preferences.alcohol === null ? "" : preferences.alcohol ? "yes" : "no");
  const [interests, setInterests] = useState(preferences.interests);
  const [allergies, setAllergies] = useState(preferences.allergies);
  const [safety, setSafety] = useState(preferences.safety);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    setError("");
    setFields({});
    try {
      await api("/api/profile", "PUT", {
        name,
        priceRange: priceRange || null,
        ageRange: ageRange || null,
        alcohol: alcohol === "" ? null : alcohol === "yes",
        interests,
        allergies,
        safety,
      });
      setMessage("Saved. New trips will start with these preferences.");
    } catch (problem) {
      if (problem instanceof RequestError) setFields(problem.fields);
      setError(problem instanceof Error ? problem.message : "Your changes couldn't be saved.");
    } finally {
      setPending(false);
    }
  }

  return (
    <main id="main" className="page profile-page">
      <h1>Profile</h1>
      <div className="profile-layout">
        <section className="profile-card">
          <div className="profile-card-heading">
            <h2>Your profile</h2>
          </div>
          <form className="stack-form" onSubmit={save} noValidate>
            <label>
              Display name
              <input
                name="name"
                maxLength={50}
                placeholder="What should we call you?"
                autoComplete="nickname"
                value={name}
                onChange={(event) => setName(event.target.value)}
                aria-invalid={Boolean(fields.name)}
              />
              <span className="field-hint">
                This is the name shown on your community posts.
              </span>
              {fields.name && <span className="field-error">{fields.name}</span>}
            </label>
            <p className="field-hint">Signed in as {user.email}</p>
            <h2>Default trip preferences</h2>
            <p className="field-hint">
              New trips start with these. You can still change them for each
              trip. Allergies are stored only so we can show reminders; they
              are never sent to other services.
            </p>
            <label>
              Price range
              <select value={priceRange} onChange={(event) => setPriceRange(event.target.value)}>
                <option value="">No preference</option>
                {PRICE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <TagField
              legend="Interests and hobbies"
              hint="Used to match café ideas."
              options={options.interests}
              selected={interests}
              onChange={setInterests}
              error={fields.interests}
            />
            <TagField
              legend="Allergies"
              hint="Used for reminders only. Allergen-free options cannot be guaranteed."
              options={options.allergens}
              selected={allergies}
              onChange={setAllergies}
              error={fields.allergies}
            />
            <label>
              Interested in alcohol venues?
              <select value={alcohol} onChange={(event) => setAlcohol(event.target.value)}>
                <option value="">Skip</option>
                <option value="yes">Yes</option>
                <option value="no">No</option>
              </select>
            </label>
            <TagField
              legend="Safety preferences"
              hint="Used to favour cafés where access, transport or quieter streets are mapped."
              options={options.safety}
              selected={safety}
              onChange={setSafety}
              error={fields.safety}
            />
            <label>
              Age range
              <select value={ageRange} onChange={(event) => setAgeRange(event.target.value)}>
                <option value="">Skip</option>
                {AGE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <span className="field-hint">Not used for suggestions yet.</span>
            </label>
            {message && (
              <p className="success-message" role="status">
                {message}
              </p>
            )}
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <div>
              <button className="button" type="submit" disabled={pending}>
                {pending ? "Saving…" : "Save changes"}
              </button>
            </div>
          </form>
        </section>
        <aside className="profile-summary">
          <h2>Your activity</h2>
          <div className="profile-stats">
            <div>
              <strong>{tripCount}</strong>
              <span>planned trip{tripCount === 1 ? "" : "s"}</span>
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
