/** Imperative SVG overlay: two slots, two image URLs, no per-pointer React work. */
export interface FlagArtwork {
  width: number;
  height: number;
  flags: Record<string, string>;
}

const namespace = "http://www.w3.org/2000/svg";
const duration = 200;

export function createHoverRenderer(svg: SVGSVGElement, prefix: string) {
  function node<K extends keyof SVGElementTagNameMap>(tag: K, attributes: Record<string, string>) {
    const element = document.createElementNS(namespace, tag);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
    return element;
  }
  const slots = [0, 1].map((index) => {
    const group = node("g", { opacity: "0" });
    const pattern = node("pattern", { id: `${prefix}-${index}`, patternUnits: "userSpaceOnUse", preserveAspectRatio: "none" });
    const image = node("image", { preserveAspectRatio: "none" });
    const defs = node("defs", {});
    const shape = node("use", { stroke: "#111", "stroke-width": "1.35", "vector-effect": "non-scaling-stroke" });
    pattern.append(image); defs.append(pattern); group.append(defs, shape); svg.append(group);
    return { group, pattern, image, shape, url: null as string | null, animation: null as Animation | null, country: null as SVGGElement | null };
  });
  type Slot = typeof slots[number];
  let active: Slot | null = null;
  let artwork: FlagArtwork | null = null;
  let destroyed = false;
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");

  function release(slot: Slot) {
    slot.animation?.cancel(); slot.animation = null;
    slot.group.setAttribute("opacity", "0");
    slot.group.removeAttribute("data-hover-country");
    slot.image.removeAttribute("href");
    slot.shape.removeAttribute("href");
    if (slot.url) URL.revokeObjectURL(slot.url);
    slot.url = null; slot.country = null;
  }
  function fade(slot: Slot, opacity: number) {
    const from = Number(getComputedStyle(slot.group).opacity);
    slot.animation?.cancel(); slot.animation = null;
    slot.group.setAttribute("opacity", String(opacity));
    if (motion.matches) { if (!opacity) release(slot); return; }
    const animation = slot.group.animate([{ opacity: from }, { opacity }], { duration, easing: "ease" });
    slot.animation = animation;
    animation.onfinish = () => {
      if (slot.animation !== animation) return;
      slot.animation = null; animation.cancel();
      if (!opacity) release(slot);
    };
  }
  function setImage(slot: Slot) {
    if (slot.url || !slot.country || !artwork) return;
    const id = slot.country.dataset.flag;
    const encoded = id ? artwork.flags[id] : undefined;
    if (!encoded) return;
    const bytes = Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0));
    slot.url = URL.createObjectURL(new Blob([bytes], { type: "image/webp" }));
    slot.pattern.setAttribute("viewBox", `0 0 ${artwork.width} ${artwork.height}`);
    slot.image.setAttribute("width", String(artwork.width));
    slot.image.setAttribute("height", String(artwork.height));
    slot.image.setAttribute("href", slot.url);
    slot.shape.setAttribute("fill", `url(#${slot.pattern.id})`);
  }
  function show(country: SVGGElement, keyboard = false) {
    if (destroyed) return;
    if (active?.country === country) {
      active.shape.setAttribute("stroke-width", keyboard ? "2.5" : "1.35");
      return;
    }
    const next = slots.find((slot) => slot !== active)!;
    release(next); // Rapid motion replaces the previous outgoing fade; never queue it.
    if (active) fade(active, 0);
    active = next; next.country = country;
    const [x, y, right, bottom] = country.dataset.bounds!.split(",").map(Number);
    for (const [key, value] of Object.entries({ x, y, width: Math.max(right - x, .01), height: Math.max(bottom - y, .01) })) next.pattern.setAttribute(key, String(value));
    next.group.setAttribute("data-hover-country", country.dataset.country!);
    next.shape.setAttribute("href", `#country-shape-${country.dataset.country}`);
    next.shape.setAttribute("stroke-width", keyboard ? "2.5" : "1.35");
    next.shape.setAttribute("fill", "#e0e0e0");
    setImage(next); fade(next, 1);
  }
  function clear(immediate = false) {
    if (immediate) slots.forEach(release);
    else if (active) fade(active, 0);
    active = null;
  }
  function reduceMotion() {
    if (!motion.matches) return;
    for (const slot of slots) {
      if (slot === active) { slot.animation?.cancel(); slot.animation = null; slot.group.setAttribute("opacity", "1"); }
      else release(slot);
    }
  }
  motion.addEventListener("change", reduceMotion);
  return {
    show, clear,
    setArtwork(value: FlagArtwork) {
      if (!destroyed) { artwork = value; if (active) setImage(active); svg.dataset.flagsReady = "true"; }
    },
    destroy() {
      destroyed = true; clear(true); artwork = null;
      motion.removeEventListener("change", reduceMotion);
      delete svg.dataset.flagsReady;
      slots.forEach((slot) => slot.group.remove());
    },
  };
}
