"use client";
import { useState } from "react";
import type { Destination } from "@/lib/data";

// Render selectable tags for one trip preference.
function TagField({
  legend,
  hint,
  options,
  selected,
  onChange,
}: {
  legend: string;
  hint: string;
  options: string[];
  selected: string[];
  onChange: (values: string[]) => void;
}) {
  return (
    <fieldset className="tag-field">
      <legend>{legend}</legend>
      <p className="field-hint">{hint}</p>
      <div className="tag-options">
        {options.map((option) => (
          <button
            type="button"
            className={`tag ${selected.includes(option) ? "selected" : ""}`}
            key={option}
            aria-pressed={selected.includes(option)}
            onClick={() =>
              onChange(
                selected.includes(option)
                  ? selected.filter((value) => value !== option)
                  : [...selected, option],
              )
            }
          >
            {option}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

// Keep trip preferences in page state while saving is unavailable.
export function TripForm({ destination }: { destination: Destination }) {
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [budget, setBudget] = useState("Moderate");
  const [interests, setInterests] = useState<string[]>([]);
  const [activities, setActivities] = useState<string[]>([]);
  const [allergies, setAllergies] = useState<string[]>([]);
  const [safety, setSafety] = useState<string[]>([]);
  return (
    <main id="main" className="page trip-page">
      <h1>Your trip to {destination.name}</h1>
      <p className="demo-note">
        Try the preferences below. Saving trips and generating guides are not
        available yet.
      </p>
      <form className="trip-form" onSubmit={(event) => event.preventDefault()}>
        <section className="form-section">
          <div className="form-row">
            <label>
              Start date
              <input
                type="date"
                name="startDate"
                required
                value={startDate}
                onChange={(event) => setStartDate(event.target.value)}
              />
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
              />
            </label>
          </div>
          <label>
            Price range
            <select
              value={budget}
              onChange={(event) => setBudget(event.target.value)}
            >
              {["Budget", "Moderate", "Expensive", "Luxury"].map((option) => (
                <option key={option}>{option}</option>
              ))}
            </select>
          </label>
          <TagField
            legend="Interests and hobbies"
            hint="Why we ask: to match café ideas to your interests. Skip any you like."
            options={[
              "Coffee & tea",
              "Food & baking",
              "Art & design",
              "Books & quiet corners",
              "Nature",
              "Photography",
            ]}
            selected={interests}
            onChange={setInterests}
          />
          <TagField
            legend="Planned activities (optional)"
            hint="Why we ask: to suggest useful items for your packing list."
            options={[
              "City walks",
              "Museums",
              "Hiking",
              "Cycling",
              "Dining out",
            ]}
            selected={activities}
            onChange={setActivities}
          />
        </section>
        <section className="form-section">
          <h2>Optional personalization</h2>
          <label>
            Age range
            <select name="age" defaultValue="">
              <option value="">Skip</option>
              <option>Under 18</option>
              <option>18–24</option>
              <option>25–34</option>
              <option>35–54</option>
              <option>55+</option>
            </select>
            <span className="field-hint">
              Why we ask: for future age-aware suggestions. This does not affect
              the demo guide.
            </span>
          </label>
          <TagField
            legend="Allergies"
            hint="Why we ask: to add a reminder to discuss your needs with each venue. Allergen-free options cannot be guaranteed."
            options={[
              "Peanuts",
              "Tree nuts",
              "Dairy",
              "Gluten",
              "Eggs",
              "Soy",
              "Shellfish",
            ]}
            selected={allergies}
            onChange={setAllergies}
          />
          <label>
            Interested in alcohol venues?
            <select name="alcohol" defaultValue="Skip">
              <option>Skip</option>
              <option>Yes</option>
              <option>No</option>
            </select>
            <span className="field-hint">
              Why we ask: for future venue preferences. The demo includes café
              ideas only.
            </span>
          </label>
          <TagField
            legend="Safety preferences"
            hint="Why we ask: to add personal planning reminders, not verified safety ratings."
            options={[
              "Daytime exploring",
              "Step-free access",
              "Quieter spaces",
              "Well-connected areas",
            ]}
            selected={safety}
            onChange={setSafety}
          />
        </section>
        <p className="field-hint">
          Dates determine your trip length and seasonal packing ideas. All
          personalization fields are optional.
        </p>
        <div className="form-end">
          <button className="button" type="submit" disabled>
            Generate my guide
          </button>
        </div>
      </form>
    </main>
  );
}
