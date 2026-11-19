"use client";

import { useCallback, useEffect, useRef } from "react";
import type { CountrySummary } from "@/lib/world-map/types";
import { countryAtlasUrl } from "@/lib/world-map/country-atlases";
import styles from "./country-atlas-dialog.module.css";

// Retained country-click integrations open the real atlas, never the former
// outline-only preview and its small list of notable cities.
export function CountryFocus({ country, onDismiss }: {
  country: CountrySummary;
  onDismiss: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const atlasUrl = countryAtlasUrl(country.id);

  const dismiss = useCallback(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("country") === country.id) {
      url.searchParams.delete("country");
      url.searchParams.delete("place");
      window.history.replaceState(null, "", url);
    }
    onDismiss();
  }, [country.id, onDismiss]);

  useEffect(() => {
    const dialog = dialogRef.current!;
    const opener = document.activeElement;
    const overflow = document.body.style.overflow;
    dialog.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      dialog.close();
      document.body.style.overflow = overflow;
      if (opener instanceof HTMLElement || opener instanceof SVGElement) opener.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    function receive(event: MessageEvent) {
      if (event.origin !== window.location.origin || event.source !== frameRef.current?.contentWindow) return;
      const message = event.data;
      if (message?.type === "atlas:close") dismiss();
      if (message?.type === "atlas:place" && message.country === country.id &&
          (typeof message.place === "string" || message.place === null)) {
        const url = new URL(window.location.href);
        url.searchParams.set("country", country.id);
        if (message.place) url.searchParams.set("place", message.place);
        else url.searchParams.delete("place");
        window.history.replaceState(null, "", url);
      }
    }
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [country.id, dismiss]);

  return (
    <dialog ref={dialogRef} className={styles.dialog} aria-labelledby="selected-country-name"
      onCancel={(event) => { event.preventDefault(); dismiss(); }}>
      <div className={styles.bar}>
        <button type="button" onClick={dismiss} autoFocus aria-label="Back to world map">← World map</button>
        <h2 id="selected-country-name">{country.name}</h2>
      </div>
      {atlasUrl ? (
        <iframe ref={frameRef} className={styles.frame} src={atlasUrl} title={`${country.name} settlement map`} />
      ) : (
        <p className={styles.unavailable}>The detailed settlement map for {country.name} is not available yet.</p>
      )}
    </dialog>
  );
}
