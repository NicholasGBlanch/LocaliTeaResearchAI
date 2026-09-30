"use client";
import { useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { Destination, Trip } from "@/lib/data";
import { useLocalStore } from "./local-store";

function TagField({ legend, hint, options, selected, onChange }: { legend: string; hint: string; options: string[]; selected: string[]; onChange: (values: string[]) => void }) {
  return <fieldset className="tag-field"><legend>{legend}</legend><p className="field-hint">{hint}</p><div className="tag-options">{options.map(option => <button type="button" className={`tag ${selected.includes(option) ? "selected" : ""}`} key={option} aria-pressed={selected.includes(option)} onClick={() => onChange(selected.includes(option) ? selected.filter(value => value !== option) : [...selected, option])}>{option}</button>)}</div></fieldset>;
}

export function TripForm({ destination }: { destination: Destination }) {
  const { data, ready } = useLocalStore();
  const searchParams = useSearchParams();
  const editId = searchParams.get("edit");
  if (!ready) return <main id="main" className="page"><p className="loading-state">Getting your trip ready…</p></main>;
  const existing = data.trips.find(trip => trip.id === editId && trip.destination === destination.slug);
  return <TripFields key={existing?.id || destination.slug} destination={destination} existing={existing} />;
}

function TripFields({ destination, existing }: { destination: Destination; existing?: Trip }) {
  const { update } = useLocalStore();
  const router = useRouter();
  const [startDate, setStartDate] = useState(existing?.startDate || "");
  const [endDate, setEndDate] = useState(existing?.endDate || "");
  const [budget, setBudget] = useState(existing?.budget || "Moderate");
  const [interests, setInterests] = useState(existing?.interests || []);
  const [activities, setActivities] = useState(existing?.activities || []);
  const [allergies, setAllergies] = useState(existing?.allergies || []);
  const [safety, setSafety] = useState(existing?.safety || []);
  const [error, setError] = useState("");
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!startDate || !endDate || endDate < startDate) { setError("Choose an end date on or after your start date."); return; }
    const form = new FormData(event.currentTarget);
    const trip: Trip = { id: existing?.id || crypto.randomUUID(), destination: destination.slug, startDate, endDate, budget, interests, activities, allergies, safety, age: String(form.get("age") || ""), alcohol: String(form.get("alcohol") || "Skip") };
    update(current => ({ ...current, trips: existing ? current.trips.map(item => item.id === trip.id ? trip : item) : [trip, ...current.trips] }));
    router.push(`/guide/${trip.id}`);
  }
  return (
    <main id="main" className="page trip-page">
      <h1>Your trip to {destination.name}</h1>
      <form className="trip-form" onSubmit={submit}>
        <section className="form-section">
          <div className="form-row">
            <label>Start date<input type="date" name="startDate" required value={startDate} onChange={event => setStartDate(event.target.value)} /></label>
            <label>End date<input type="date" name="endDate" required min={startDate || undefined} value={endDate} onChange={event => setEndDate(event.target.value)} /></label>
          </div>
          <label>Price range
            <select value={budget} onChange={event => setBudget(event.target.value)}>
              {["Budget", "Moderate", "Expensive", "Luxury"].map(option => <option key={option}>{option}</option>)}
            </select>
          </label>
          <TagField legend="Interests and hobbies" hint="Why we ask: to match café ideas to your interests. Skip any you like." options={["Coffee & tea", "Food & baking", "Art & design", "Books & quiet corners", "Nature", "Photography"]} selected={interests} onChange={setInterests} />
          <TagField legend="Planned activities (optional)" hint="Why we ask: to suggest useful items for your packing list." options={["City walks", "Museums", "Hiking", "Cycling", "Dining out"]} selected={activities} onChange={setActivities} />
        </section>
        <section className="form-section">
          <h2>Optional personalization</h2>
          <label>Age range<select name="age" defaultValue={existing?.age || ""}><option value="">Skip</option><option>Under 18</option><option>18–24</option><option>25–34</option><option>35–54</option><option>55+</option></select><span className="field-hint">Why we ask: for future age-aware suggestions. This does not affect the demo guide.</span></label>
          <TagField legend="Allergies" hint="Why we ask: to add a reminder to discuss your needs with each venue. Allergen-free options cannot be guaranteed." options={["Peanuts", "Tree nuts", "Dairy", "Gluten", "Eggs", "Soy", "Shellfish"]} selected={allergies} onChange={setAllergies} />
          <label>Interested in alcohol venues?<select name="alcohol" defaultValue={existing?.alcohol || "Skip"}><option>Skip</option><option>Yes</option><option>No</option></select><span className="field-hint">Why we ask: for future venue preferences. The demo includes café ideas only.</span></label>
          <TagField legend="Safety preferences" hint="Why we ask: to add personal planning reminders, not verified safety ratings." options={["Daytime exploring", "Step-free access", "Quieter spaces", "Well-connected areas"]} selected={safety} onChange={setSafety} />
        </section>
        <p className="field-hint">Dates determine your trip length and seasonal packing ideas. All personalization fields are optional.</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="form-end"><button className="button" type="submit">{existing ? "Update my guide" : "Generate my guide"}</button></div>
      </form>
    </main>
  );
}
