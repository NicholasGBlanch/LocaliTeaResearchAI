import "server-only";
import worldData from "@/lib/world-map/world-data.json";
import projection from "@/lib/world-map/world-projection.json";
import type { WorldCountry } from "@/lib/world-map/types";
import styles from "./world-map.module.css";

export function WorldMapGeometry() {
  // Draw small geometries last so their invisible hit padding remains usable.
  const countries = (worldData as WorldCountry[]).filter((country) => country.path).toSorted((a, b) =>
    (b.bounds[2] - b.bounds[0]) * (b.bounds[3] - b.bounds[1]) -
    (a.bounds[2] - a.bounds[0]) * (a.bounds[3] - a.bounds[1]),
  );
  return (
    <>
      <defs>
        <pattern id="world-terrain" patternUnits="userSpaceOnUse" width={projection.viewBox[2]} height={projection.viewBox[3]}>
          <image href="/maps/terrain.webp" width={projection.viewBox[2]} height={projection.viewBox[3]} />
        </pattern>
        {countries.map((country) => <path key={country.id} id={`country-shape-${country.id}`} d={country.path} />)}
      </defs>
      {countries.map((country) => {
        const small = Math.max(country.bounds[2] - country.bounds[0], country.bounds[3] - country.bounds[1]) < 9;
        return (
          <g
            key={country.id}
            className={styles.country}
            data-country={country.id}
            data-name={country.name}
            data-flag={country.flagId?.toUpperCase()}
            data-bounds={country.bounds.join(",")}
            role="button"
            aria-label={`Explore ${country.name}`}
            aria-haspopup="dialog"
            tabIndex={country.id === "US" ? 0 : -1}
          >
            <use className={styles.countryBase} href={`#country-shape-${country.id}`} fill="url(#world-terrain) #a9bd82" />
            {small && <use className={styles.countryHitArea} href={`#country-shape-${country.id}`} />}
          </g>
        );
      })}
    </>
  );
}
