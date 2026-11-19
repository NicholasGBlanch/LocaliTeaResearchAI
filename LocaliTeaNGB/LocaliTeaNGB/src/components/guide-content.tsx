"use client";
import Link from "next/link";
import { useState } from "react";
import type { CafeResultDTO, PackingItemDTO, Reason, ResultsDTO } from "@/lib/dto";
import { api, formatDate, formatDateRange } from "@/lib/client-api";
import { InfoNote } from "./site-shell";

const PRICE_LABELS: Record<string, string> = { budget: "Budget", moderate: "Moderate", expensive: "Expensive", luxury: "Luxury" };
const PRICE_TIERS = ["", "Budget", "Mid-range", "Splurge", "Splurge"];
const KIND_LABELS: Record<string, string> = { cafes: "Cafés", culture: "Etiquette", packing: "Packing", climate: "Climate" };
const CAFES_SHOWN = 3;

// Render a source name, linked when there is a URL.
function SourceLink({ name, url }: { name?: string; url?: string | null }) {
  if (!name) return null;
  return url ? (
    <a href={url} target="_blank" rel="noopener noreferrer">
      {name}
    </a>
  ) : (
    <>{name}</>
  );
}

// Notes can contain bullet lines ("• …"); show those as a list.
function NoteText({ text }: { text: string }) {
  const lines = text.split("\n").filter(Boolean);
  const bullets = lines.filter((line) => line.startsWith("• "));
  if (!bullets.length) return <p>{text}</p>;
  const intro = lines.filter((line) => !line.startsWith("• "));
  return (
    <>
      {intro.map((line, index) => (
        <p key={index}>{line}</p>
      ))}
      <ul className="note-list">
        {bullets.map((line, index) => (
          <li key={index}>{line.slice(2)}</li>
        ))}
      </ul>
    </>
  );
}

function CafeCard({ cafe, allergies, showStrength }: { cafe: CafeResultDTO; allergies: string; showStrength: boolean }) {
  const matches = cafe.reasons.filter((reason) => reason.kind !== "conflict");
  const conflicts = cafe.reasons.filter((reason) => reason.kind === "conflict");
  return (
    <article className="cafe-card">
      <div className="cafe-placeholder">
        {cafe.mapUrl ? (
          <a href={cafe.mapUrl} target="_blank" rel="noopener noreferrer">
            View map
          </a>
        ) : (
          "No map"
        )}
      </div>
      <div className="cafe-body">
        <h3>
          {cafe.name}{" "}
          {showStrength && cafe.matchStrength === "weak" && <span className="pill">Weaker match</span>}
        </h3>
        {cafe.description && <p>{cafe.description}</p>}
        <p className="cafe-facts">
          {cafe.address ?? "Address not listed in our sources"}
          {cafe.openingHours && <> · Hours: {cafe.openingHours}</>}
          {cafe.priceLevel !== null && <> · Price level: {PRICE_TIERS[cafe.priceLevel]} (Wikivoyage)</>}
          {cafe.priceText && <> · Listed prices: {cafe.priceText}</>}
          {cafe.website && (
            <>
              {" "}
              ·{" "}
              <a href={cafe.website} target="_blank" rel="noopener noreferrer">
                Website
              </a>
            </>
          )}
        </p>
        {matches.length > 0 && (
          <ul className="cafe-reason">
            {matches.map((reason) => (
              <li key={reason.text}>{reason.text}</li>
            ))}
          </ul>
        )}
        {conflicts.length > 0 && (
          <ul className="cafe-reason cafe-conflict">
            {conflicts.map((reason) => (
              <li key={reason.text}>Heads-up: {reason.text}</li>
            ))}
          </ul>
        )}
        <span className="source-line">
          {cafe.sources.map((source, index) => (
            <span key={source.url}>
              {index > 0 && " · "}
              Source: <SourceLink name={source.name} url={source.url} />, retrieved {formatDate(source.retrievedAt)}
              {source.sourceUpdatedAt && <>, last edited there {formatDate(source.sourceUpdatedAt)}</>}
              {source.lastVerifiedAt && <>, checked on the ground {formatDate(source.lastVerifiedAt)}</>}
            </span>
          ))}
          {" · No ratings available"}
        </span>
        {allergies && (
          <p className="allergy-note">
            Your allergy reminder: {allergies}. Discuss these with the venue;
            allergen-free food cannot be guaranteed.
          </p>
        )}
      </div>
    </article>
  );
}

function ReasonList({ reasons }: { reasons: Reason[] }) {
  return (
    <small>
      {reasons.map((reason, index) => (
        <span key={reason.text}>
          {index > 0 && " "}
          {reason.text}
          {reason.sourceName && (
            <>
              {" "}
              (<SourceLink name={reason.sourceName} url={reason.sourceUrl} />)
            </>
          )}
        </span>
      ))}
    </small>
  );
}

// Show a saved trip's café ideas, packing list and customs.
export function GuideContent({ initial, labels }: { initial: ResultsDTO; labels: Record<string, string> }) {
  const [results, setResults] = useState(initial);
  const [showAll, setShowAll] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const [packingError, setPackingError] = useState("");
  const [saving, setSaving] = useState<number | null>(null);

  const { trip, report, cafes, packing, culture } = results;
  const label = (key: string) => labels[key] ?? key;
  const allergies = trip.allergies.map(label).join(", ");
  const packedCount = packing.filter((item) => item.isChecked).length;
  const groups = [...new Set(packing.map((item) => item.category))];

  async function generate() {
    setGenerating(true);
    setError("");
    try {
      setResults(await api<ResultsDTO>(`/api/trips/${trip.id}/results`, "POST", {}));
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "The guide couldn't be generated.");
    } finally {
      setGenerating(false);
    }
  }

  async function toggle(item: PackingItemDTO) {
    const checked = !item.isChecked;
    const update = (value: boolean) =>
      setResults((current) => ({
        ...current,
        packing: current.packing.map((entry) => (entry.itemId === item.itemId ? { ...entry, isChecked: value } : entry)),
      }));
    update(checked);
    setSaving(item.itemId);
    setPackingError("");
    try {
      await api(`/api/trips/${trip.id}/packing/${item.itemId}`, "PATCH", { checked });
    } catch (problem) {
      update(!checked);
      setPackingError(`“${item.name}” couldn't be saved: ${problem instanceof Error ? problem.message : "unknown error"}`);
    } finally {
      setSaving(null);
    }
  }

  const heading = (
    <div className="guide-heading">
      <div className="page-heading">
        <h1>
          {trip.cityName} guide
        </h1>
        <p className="guide-dates">
          {trip.countryName} · {formatDateRange(trip.startDate, trip.endDate)}
          <span>·</span>
          <Link href={`/trip/${trip.countrySlug}?edit=${trip.id}`}>Edit trip</Link>
        </p>
      </div>
    </div>
  );

  if (!report) {
    return (
      <main id="main" className="page guide-page">
        {heading}
        <div className="empty-state section-space">
          <p>This trip doesn&apos;t have a guide yet.</p>
          <button className="button" type="button" onClick={generate} disabled={generating}>
            {generating ? "Building your guide…" : "Generate my guide"}
          </button>
          {generating && (
            <p className="loading-note" role="status">
              Checking café, weather and etiquette data. This can take up to a
              minute if sources need refreshing.
            </p>
          )}
          {error && (
            <p className="form-error section-space" role="alert">
              {error}
            </p>
          )}
        </div>
      </main>
    );
  }

  const visibleCafes = cafes.slice(0, showAll ? cafes.length : CAFES_SHOWN);
  const showStrength = !report.cafeSummary.noPreferences;
  const preferenceUse = [
    trip.interests.length > 0 && `Interests (${trip.interests.map(label).join(", ")}): used to match cafés, using mapped features such as nearby parks, galleries, bookshops and viewpoints.`,
    trip.priceRange && `Price range (${PRICE_LABELS[trip.priceRange]}): used for the ${report.cafeSummary.priceKnownCount} café${report.cafeSummary.priceKnownCount === 1 ? "" : "s"} with a known price level.`,
    trip.activities.length > 0 && `Activities (${trip.activities.map(label).join(", ")}): used for packing items and to show the most relevant etiquette first.`,
    trip.allergies.length > 0 && `Allergies (${allergies}): used only for reminders. No café is described as allergen-free.`,
    trip.alcohol !== null && `Alcohol venues (${trip.alcohol ? "yes" : "no"}): cafés listed as serving alcohol are ${trip.alcohol ? "noted" : "ranked lower"}.`,
    trip.safety.length > 0 && `Safety preferences (${trip.safety.map(label).join(", ")}): used to rank cafés where wheelchair access, public transport, nearby nightlife or opening hours are mapped. These are not safety ratings.`,
    trip.ageRange && "Age range: saved, but not used for suggestions yet.",
  ].filter(Boolean) as string[];

  return (
    <main id="main" className="page guide-page">
      {heading}
      <InfoNote />
      {report.isOutdated && (
        <div className="limited-note section-space" role="status">
          You changed this trip after this guide was made, so it may not match
          your current preferences.{" "}
          <button className="link-button" type="button" onClick={generate} disabled={generating}>
            {generating ? "Updating…" : "Update my guide"}
          </button>
        </div>
      )}
      {error && (
        <p className="form-error section-space" role="alert">
          {error}
        </p>
      )}
      {generating && (
        <p className="loading-note section-space" role="status">
          Updating your guide. This can take up to a minute if sources need
          refreshing…
        </p>
      )}
      {report.warnings.length > 0 && (
        <div className="limited-note section-space" role="status">
          <strong>Some sources had problems:</strong>
          <ul className="note-list">
            {report.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </div>
      )}

      <section className="section-space">
        <div className="section-heading">
          <div>
            <h2>Café recommendations</h2>
          </div>
          {trip.priceRange && <span className="pill">{PRICE_LABELS[trip.priceRange]}</span>}
        </div>
        <div className="limited-note">
          {report.cafeSummary.messages.map((message) => (
            <p key={message}>{message}</p>
          ))}
          <p>
            Café listings come from OpenStreetMap and Wikivoyage. Our sources
            have no ratings, opening hours change, and places close: check
            before you go.
          </p>
        </div>
        {cafes.length ? (
          <>
            <div className="cafe-list">
              {visibleCafes.map((cafe) => (
                <CafeCard cafe={cafe} allergies={allergies} showStrength={showStrength} key={cafe.cafeId} />
              ))}
            </div>
            {cafes.length > CAFES_SHOWN && (
              <button className="button button-outline" type="button" onClick={() => setShowAll(!showAll)}>
                {showAll ? "Show fewer cafés" : `Show more cafés (${cafes.length - CAFES_SHOWN})`}
              </button>
            )}
          </>
        ) : (
          <div className="empty-state">
            No cafés in {trip.cityName} are in our sources yet. Try updating the
            guide later.
          </div>
        )}
      </section>

      <section className="guide-accordions">
        <details className="guide-accordion" open>
          <summary>
            <span>
              <strong>Packing list</strong>
            </span>
            <span className="packing-count">
              {packedCount}/{packing.length} packed
            </span>
          </summary>
          <div className="accordion-body">
            <div className="limited-note">
              {report.weather.lines.map((line) => (
                <p key={line}>{line}</p>
              ))}
              {report.weather.problems.map((problem) => (
                <p key={problem}>{problem}</p>
              ))}
              {report.weather.sources.length > 0 && (
                <p>
                  Weather data:{" "}
                  {report.weather.sources.map((source, index) => (
                    <span key={source.url}>
                      {index > 0 && ", "}
                      <SourceLink name={source.name} url={source.url} /> (retrieved {formatDate(source.retrievedAt)})
                    </span>
                  ))}
                </p>
              )}
            </div>
            {packingError && (
              <p className="form-error" role="alert">
                {packingError}
              </p>
            )}
            {packing.length ? (
              <div className="packing-grid">
                {groups.map((group) => (
                  <div key={group}>
                    <h3>{group}</h3>
                    {packing
                      .filter((item) => item.category === group)
                      .map((item) => (
                        <label className={`packing-item ${item.isChecked ? "packed" : ""}`} key={item.itemId}>
                          <input
                            type="checkbox"
                            checked={item.isChecked}
                            disabled={saving === item.itemId}
                            onChange={() => toggle(item)}
                          />
                          <span>
                            <strong>{item.name}</strong>
                            <ReasonList reasons={item.reasons} />
                          </span>
                        </label>
                      ))}
                  </div>
                ))}
              </div>
            ) : (
              <div className="empty-state">No packing suggestions could be made for this trip.</div>
            )}
            <p className="field-hint">This list may not cover everything you need. Ticks are saved to your account.</p>
          </div>
        </details>

        <details className="guide-accordion">
          <summary>
            <span>
              <strong>Social customs and etiquette</strong>
            </span>
          </summary>
          <div className="accordion-body">
            <div className="limited-note">{culture.limitations}</div>
            {culture.groups.length ? (
              culture.groups.map((group) => (
                <section className="custom-group" key={group.category}>
                  <h3>{group.label}</h3>
                  {group.highlight && <p className="field-hint">{group.highlight}</p>}
                  {group.notes.map((note) => (
                    <article className="custom-item" key={note.noteId}>
                      <h4>{note.topic}</h4>
                      <NoteText text={note.description} />
                      <small>
                        Source: <SourceLink name={note.sourceName} url={note.sourceUrl} />
                        {note.sourceSection && <> ({note.sourceSection})</>}
                        {note.retrievedAt && <>, retrieved {formatDate(note.retrievedAt)}</>}
                        {note.scopeNote && <>. {note.scopeNote}</>}
                      </small>
                    </article>
                  ))}
                </section>
              ))
            ) : (
              <div className="empty-state">
                No etiquette notes have been collected for {trip.countryName}{" "}
                yet.
              </div>
            )}
          </div>
        </details>

        <details className="guide-accordion">
          <summary>
            <span>
              <strong>How your preferences were used</strong>
            </span>
          </summary>
          <div className="accordion-body">
            {preferenceUse.length ? (
              <ul className="note-list">
                {preferenceUse.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            ) : (
              <p>
                You didn&apos;t set any preferences for this trip, so the
                suggestions are general. <Link href={`/trip/${trip.countrySlug}?edit=${trip.id}`}>Add some</Link>.
              </p>
            )}
          </div>
        </details>

        <details className="guide-accordion">
          <summary>
            <span>
              <strong>Sources and freshness</strong>
            </span>
          </summary>
          <div className="accordion-body">
            <p>
              Guide generated {formatDate(report.generatedAt)}.{" "}
              <button className="link-button" type="button" onClick={generate} disabled={generating}>
                {generating ? "Updating…" : "Update now"}
              </button>
            </p>
            <ul className="note-list">
              {results.freshness.map((row) => (
                <li key={`${row.kind}-${row.sourceName}`}>
                  {KIND_LABELS[row.kind] ?? row.kind} from {row.sourceName}:{" "}
                  {row.lastRetrievedAt ? `retrieved ${formatDate(row.lastRetrievedAt)}` : "not collected yet"}
                  {row.isStale && " (may be out of date)"}
                </li>
              ))}
            </ul>
            <ul className="note-list">
              {results.sources
                .filter((source) => source.license)
                .map((source) => (
                  <li key={source.name}>
                    <SourceLink name={source.name} url={source.url} />: {source.attribution}.{" "}
                    <SourceLink name={source.license ?? undefined} url={source.licenseUrl} />
                  </li>
                ))}
            </ul>
            <p>
              <Link href="/sources">How LocaliTea collects and uses this data</Link>
            </p>
          </div>
        </details>
      </section>
    </main>
  );
}
