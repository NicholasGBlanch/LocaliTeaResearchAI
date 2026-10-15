"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import type { CountryDTO, Option, Options, PreferencesDTO, TripDTO } from "@/lib/dto";
import { api, RequestError } from "@/lib/client-api";

// Render selectable tags for one trip preference.
export function TagField({
  legend,
  hint,
  options,
  selected,
  onChange,
  error,
}: {
  legend: string;
  hint: string;
  options: Option[];
  selected: string[];
  onChange: (values: string[]) => void;
  error?: string;
}) {
  return (
    <fieldset className="tag-field">
      <legend>{legend}</legend>
      <p className="field-hint">{hint}</p>
      <div className="tag-options">
        {options.map((option) => (
          <button
            type="button"
            className={`tag ${selected.includes(option.key) ? "selected" : ""}`}
            key={option.key}
            aria-pressed={selected.includes(option.key)}
            onClick={() =>
              onChange(
                selected.includes(option.key)
                  ? selected.filter((value) => value !== option.key)
                  : [...selected, option.key],
              )
            }
          >
            {option.label}
          </button>
        ))}
      </div>
      {error && <span className="field-error">{error}</span>}
    </fieldset>
  );
}

export const PRICE_OPTIONS = [
  { value: "budget", label: "Budget" },
  { value: "moderate", label: "Moderate" },
  { value: "expensive", label: "Expensive" },
  { value: "luxury", label: "Luxury" },
];

export const AGE_OPTIONS = [
  { value: "under-18", label: "Under 18" },
  { value: "18-24", label: "18–24" },
  { value: "25-34", label: "25–34" },
  { value: "35-54", label: "35–54" },
  { value: "55+", label: "55+" },
];

const today = () => new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD, local time

// Create or edit a trip, then generate its guide.
export function TripForm({
  country,
  options,
  defaults,
  trip,
  initialCity,
}: {
  country: CountryDTO;
  options: Options;
  defaults: PreferencesDTO;
  trip: TripDTO | null;
  initialCity?: string;
}) {
  const router = useRouter();
  const start = trip ?? defaults;
  const [citySlug, setCitySlug] = useState(trip?.citySlug ?? initialCity ?? country.cities[0]?.slug ?? "");
  const [startDate, setStartDate] = useState(trip?.startDate ?? "");
  const [endDate, setEndDate] = useState(trip?.endDate ?? "");
  const [priceRange, setPriceRange] = useState(start.priceRange ?? "");
  const [ageRange, setAgeRange] = useState(start.ageRange ?? "");
  const [alcohol, setAlcohol] = useState(start.alcohol === null ? "" : start.alcohol ? "yes" : "no");
  const [interests, setInterests] = useState<string[]>(start.interests);
  const [activities, setActivities] = useState<string[]>(trip?.activities ?? []);
  const [allergies, setAllergies] = useState<string[]>(start.allergies);
  const [safety, setSafety] = useState<string[]>(start.safety);
  const [stage, setStage] = useState<"idle" | "saving" | "generating" | "deleting">("idle");
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [savedTripId, setSavedTripId] = useState<number | null>(null);

  const usedProfileDefaults =
    !trip &&
    (defaults.interests.length > 0 ||
      defaults.allergies.length > 0 ||
      defaults.safety.length > 0 ||
      defaults.priceRange !== null ||
      defaults.alcohol !== null ||
      defaults.ageRange !== null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setFields({});
    const body = {
      citySlug,
      startDate,
      endDate,
      priceRange: priceRange || null,
      ageRange: ageRange || null,
      alcohol: alcohol === "" ? null : alcohol === "yes",
      interests,
      activities,
      allergies,
      safety,
    };
    let tripId = trip?.id ?? savedTripId;
    try {
      setStage("saving");
      const saved = await api<{ trip: TripDTO }>(
        tripId ? `/api/trips/${tripId}` : "/api/trips",
        tripId ? "PUT" : "POST",
        body,
      );
      tripId = saved.trip.id;
      setSavedTripId(tripId);
    } catch (problem) {
      setStage("idle");
      if (problem instanceof RequestError) {
        setFields(problem.fields);
        setError(problem.message);
      } else setError("Your trip couldn't be saved. Please try again.");
      return;
    }
    try {
      setStage("generating");
      await api(`/api/trips/${tripId}/results`, "POST", {});
      router.push(`/guide/${tripId}`);
      router.refresh();
    } catch (problem) {
      setStage("idle");
      setError(
        `Your trip was saved, but the guide couldn't be generated: ${
          problem instanceof Error ? problem.message : "unknown error"
        } You can try again here or from your guide page.`,
      );
    }
  }

  async function remove() {
    if (!trip || !window.confirm("Delete this trip and its guide? This can't be undone.")) return;
    setStage("deleting");
    try {
      await api(`/api/trips/${trip.id}`, "DELETE");
      router.push("/home");
      router.refresh();
    } catch (problem) {
      setStage("idle");
      setError(problem instanceof Error ? problem.message : "The trip couldn't be deleted.");
    }
  }

  const busy = stage !== "idle";
  const cities = country.cities;

  return (
    <main id="main" className="page trip-page">
      <h1>
        {trip ? "Edit your trip to" : "Your trip to"} {country.name}
      </h1>
      {usedProfileDefaults && (
        <p className="demo-note">
          Filled in from your <Link href="/profile">profile preferences</Link>.
          Changes here apply to this trip only.
        </p>
      )}
      {error && (
        <p className="form-error section-space" role="alert">
          {error}
          {savedTripId && !trip && (
            <>
              {" "}
              <Link href={`/guide/${savedTripId}`}>Open the saved trip</Link>
            </>
          )}
        </p>
      )}
      <form className="trip-form section-space" onSubmit={submit} noValidate>
        <section className="form-section">
          <label>
            City
            <select
              name="city"
              value={citySlug}
              onChange={(event) => setCitySlug(event.target.value)}
              required
            >
              {cities.map((city) => (
                <option key={city.slug} value={city.slug}>
                  {city.name}
                </option>
              ))}
            </select>
            <span className="field-hint">
              Cafés and weather are collected for these cities in{" "}
              {country.name}. More can be added later.
            </span>
            {fields.citySlug && <span className="field-error">{fields.citySlug}</span>}
          </label>
          <div className="form-row">
            <label>
              Start date
              <input
                type="date"
                name="startDate"
                required
                min={trip ? undefined : today()}
                value={startDate}
                onChange={(event) => setStartDate(event.target.value)}
                aria-invalid={Boolean(fields.startDate)}
              />
              {fields.startDate && <span className="field-error">{fields.startDate}</span>}
            </label>
            <label>
              End date
              <input
                type="date"
                name="endDate"
                required
                min={startDate || undefined}
                value={endDate}
                onChange={(event) => setEndDate(event.target.value)}
                aria-invalid={Boolean(fields.endDate)}
              />
              {fields.endDate && <span className="field-error">{fields.endDate}</span>}
            </label>
          </div>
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
            <span className="field-hint">
              Used for cafés whose price level is known (only some listings
              include one).
            </span>
          </label>
          <TagField
            legend="Interests and hobbies"
            hint="Why we ask: to match café ideas to your interests. Skip any you like."
            options={options.interests}
            selected={interests}
            onChange={setInterests}
            error={fields.interests}
          />
          <TagField
            legend="Planned activities (optional)"
            hint="Why we ask: to suggest useful items for your packing list and show the most relevant etiquette first."
            options={options.activities}
            selected={activities}
            onChange={setActivities}
            error={fields.activities}
          />
        </section>
        <section className="form-section">
          <h2>Optional personalization</h2>
          <label>
            Age range
            <select name="age" value={ageRange} onChange={(event) => setAgeRange(event.target.value)}>
              <option value="">Skip</option>
              {AGE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <span className="field-hint">
              Why we ask: for future age-aware suggestions. It does not change
              your guide yet.
            </span>
          </label>
          <TagField
            legend="Allergies"
            hint="Why we ask: to add reminders to your packing list and café notes. Allergen-free options cannot be guaranteed."
            options={options.allergens}
            selected={allergies}
            onChange={setAllergies}
            error={fields.allergies}
          />
          <label>
            Interested in alcohol venues?
            <select name="alcohol" value={alcohol} onChange={(event) => setAlcohol(event.target.value)}>
              <option value="">Skip</option>
              <option value="yes">Yes</option>
              <option value="no">No</option>
            </select>
            <span className="field-hint">
              Why we ask: cafés listed as also serving alcohol are ranked lower
              if you say No, and noted if you say Yes.
            </span>
          </label>
          <TagField
            legend="Safety preferences"
            hint="Why we ask: to favour cafés with step-free access, nearby public transport, quieter streets or listed opening hours when that is mapped. These are not verified safety ratings."
            options={options.safety}
            selected={safety}
            onChange={setSafety}
            error={fields.safety}
          />
        </section>
        <p className="field-hint">
          Dates set your trip length and seasonal packing ideas; trips starting
          within 16 days also use a live forecast. All personalization fields
          are optional.
        </p>
        <div className="form-end">
          <button className="button" type="submit" disabled={busy}>
            {stage === "saving"
              ? "Saving your trip…"
              : stage === "generating"
                ? "Building your guide…"
                : trip
                  ? "Save and update my guide"
                  : "Generate my guide"}
          </button>
          {trip && (
            <button
              className="button button-outline delete-trip"
              type="button"
              onClick={remove}
              disabled={busy}
            >
              {stage === "deleting" ? "Deleting…" : "Delete trip"}
            </button>
          )}
        </div>
        {stage === "generating" && (
          <p className="loading-note" role="status">
            Checking café, weather and etiquette data for your trip. If some of
            it needs refreshing from the online sources, this can take up to a
            minute.
          </p>
        )}
      </form>
    </main>
  );
}
