"use client";

import { useEffect, useId, useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import projection from "@/lib/world-map/world-projection.json";
import { createHoverRenderer, type FlagArtwork } from "@/lib/world-map/hover-renderer";
import styles from "./world-map.module.css";

function countryElement(target: EventTarget | null) {
  return target instanceof Element ? target.closest<SVGGElement>("[data-country]") : null;
}

export function InteractiveWorldMap({ children, selectedId, onSelect }: {
  children: ReactNode;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const mapRef = useRef<SVGSVGElement>(null);
  const overlayRef = useRef<SVGSVGElement>(null);
  const rendererRef = useRef<ReturnType<typeof createHoverRenderer> | null>(null);
  const overlayId = useId();
  const tooltipRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<SVGGElement | null>(null);
  const tooltipSizeRef = useRef({ width: 0, height: 0 });
  const frameRef = useRef<number | null>(null);
  const pendingRef = useRef<{ country: SVGGElement; x: number; y: number; keyboard: boolean } | null>(null);
  const keyboardItemsRef = useRef<SVGGElement[]>([]);

  useEffect(() => {
    const renderer = createHoverRenderer(overlayRef.current!, `hover-${overlayId}`);
    rendererRef.current = renderer;
    keyboardItemsRef.current = Array.from(mapRef.current!.querySelectorAll<SVGGElement>("[data-country]"))
      .sort((a, b) => (a.dataset.name ?? "").localeCompare(b.dataset.name ?? ""));
    const controller = new AbortController();
    // One compact bundle on mount; only two isolated flag images can be decoded.
    // Hover never starts a fetch. Navigation releases artwork and aborts loading.
    fetch("/maps/flag-artwork.json", { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Flag artwork is unavailable");
        const artwork: FlagArtwork = await response.json();
        if (artwork.width !== 512 || artwork.height !== 384 || !artwork.flags) throw new Error("Invalid flag artwork");
        renderer.setArtwork(artwork);
      })
      .catch(() => { /* A failed asset leaves usable outlines and neutral highlighting. */ });
    return () => {
      controller.abort(); renderer.destroy(); rendererRef.current = null;
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      frameRef.current = null; pendingRef.current = null; activeRef.current = null;
      keyboardItemsRef.current = [];
    };
  }, [overlayId]);

  useEffect(() => {
    const map = mapRef.current;
    const selected = selectedId ? map?.querySelector(`[data-country="${selectedId}"]`) : null;
    selected?.setAttribute("data-selected", "true");
    if (selectedId) {
      rendererRef.current?.clear(true);
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      frameRef.current = null; pendingRef.current = null;
      if (tooltipRef.current) tooltipRef.current.hidden = true;
      activeRef.current = null;
    }
    return () => selected?.removeAttribute("data-selected");
  }, [selectedId]);

  function hideTooltip(immediate = false) {
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    frameRef.current = null; pendingRef.current = null;
    rendererRef.current?.clear(immediate);
    if (tooltipRef.current) tooltipRef.current.hidden = true;
    activeRef.current = null;
  }

  function placeTooltip(country: SVGGElement, x: number, y: number) {
    const tooltip = tooltipRef.current;
    if (!tooltip) return;
    // Pointer motion only moves one DOM node; it never updates React state.
    if (activeRef.current !== country) {
      tooltip.textContent = country.getAttribute("data-name");
      activeRef.current = country;
      tooltip.hidden = false;
      tooltipSizeRef.current = { width: tooltip.offsetWidth, height: tooltip.offsetHeight };
    }
    const left = Math.max(8, Math.min(x + 14, window.innerWidth - tooltipSizeRef.current.width - 8));
    const top = Math.max(8, Math.min(y + 16, window.innerHeight - tooltipSizeRef.current.height - 8));
    tooltip.style.transform = `translate3d(${left}px, ${top}px, 0)`;
  }

  function pointerMove(event: PointerEvent<SVGSVGElement>) {
    if (event.pointerType === "touch") return;
    const country = countryElement(event.target);
    if (country) queueHover(country, event.clientX, event.clientY);
    else hideTooltip();
  }

  function queueHover(country: SVGGElement, x: number, y: number, keyboard = false) {
    pendingRef.current = { country, x, y, keyboard };
    if (frameRef.current !== null) return;
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = null;
      const pending = pendingRef.current;
      pendingRef.current = null;
      if (!pending) return;
      rendererRef.current?.show(pending.country, pending.keyboard);
      placeTooltip(pending.country, pending.x, pending.y);
    });
  }

  function navigate(event: KeyboardEvent<SVGSVGElement>) {
    const country = countryElement(event.target);
    if (!country) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      hideTooltip(true);
      onSelect(country.dataset.country!);
      return;
    }
    if (!["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const items = keyboardItemsRef.current;
    const index = items.indexOf(country);
    const nextIndex = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1
      : (index + (["ArrowRight", "ArrowDown"].includes(event.key) ? 1 : -1) + items.length) % items.length;
    country.setAttribute("tabindex", "-1");
    items[nextIndex].setAttribute("tabindex", "0");
    items[nextIndex].focus({ preventScroll: true });
  }

  return (
    <div className={styles.mapContainer}>
      <p id="world-map-instructions" className={styles.srOnly}>
        Interactive world map. Use arrow keys to move between countries alphabetically, Home or End to jump,
        and Enter or Space to explore. You can also search for a country above. Press Escape to return to the map.
      </p>
      <svg
        ref={mapRef}
        className={styles.worldMap}
        viewBox={projection.viewBox.join(" ")}
        preserveAspectRatio="xMidYMin meet"
        aria-label="Interactive world map"
        aria-describedby="world-map-instructions"
        role="group"
        onPointerMove={pointerMove}
        onPointerLeave={() => hideTooltip()}
        onBlur={() => hideTooltip()}
        onFocus={(event) => {
          const country = countryElement(event.target);
          if (!country) return;
          const previous = mapRef.current?.querySelector('[data-country][tabindex="0"]');
          if (previous !== country) previous?.setAttribute("tabindex", "-1");
          country.setAttribute("tabindex", "0");
          const bounds = country.getBoundingClientRect();
          queueHover(country, bounds.left + bounds.width / 2, bounds.top + bounds.height / 2, true);
        }}
        onClick={(event) => {
          const country = countryElement(event.target);
          if (country) { hideTooltip(true); onSelect(country.dataset.country!); }
        }}
        onKeyDown={navigate}
      >
        {children}
      </svg>
      <svg ref={overlayRef} className={styles.hoverLayer} viewBox={projection.viewBox.join(" ")} preserveAspectRatio="xMidYMin meet" aria-hidden="true" />
      <div ref={tooltipRef} className={styles.tooltip} role="tooltip" hidden />
    </div>
  );
}
