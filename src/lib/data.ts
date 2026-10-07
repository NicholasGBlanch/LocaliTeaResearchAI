export type Destination = {
  slug: string;
  name: string;
  country: string;
  image?: string;
};
export const destinations: readonly Destination[] = [
  {
    slug: "tilted-towers",
    name: "Tilted Towers",
    country: "Fortnite",
    image: "/images/tilted-towers.png",
  },
  {
    slug: "pleasant-park",
    name: "Pleasant Park",
    country: "Fortnite",
    image: "/images/pleasant-park.webp",
  },
  {
    slug: "salty-springs",
    name: "Salty Springs",
    country: "Fortnite",
    image: "/images/salty-springs.jpg",
  },
];
// Look up a featured destination by its URL slug.
export function getDestination(slug: string) {
  return destinations.find((destination) => destination.slug === slug);
}
// Static posts for the community preview.
export const samplePosts = [
  {
    id: "sample-1",
    name: "Sophie M.",
    destination: "tilted-towers",
    date: "2026-09-18",
    text: "My favorite travel ritual: leaving one morning completely unplanned. A coffee, a notebook, and a walk with no particular destination. What’s your way of getting to know a new city?",
    sample: true,
  },
  {
    id: "sample-2",
    name: "Jamie L.",
    destination: "pleasant-park",
    date: "2026-09-16",
    text: "Learning a few words before a trip always makes the little interactions more memorable. I keep a tiny list in my notebook. What phrases do you learn first?",
    sample: true,
  },
  {
    id: "sample-3",
    name: "Alex R.",
    destination: "salty-springs",
    date: "2026-09-14",
    text: "Trying to pack lighter for my next city break. One pair of comfortable shoes and layers are staying on the list. What’s the one thing you never leave behind?",
    sample: true,
  },
];
// Format a date-only value for display, using local noon.
export function formatDate(date: string) {
  return new Date(`${date}T12:00:00`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}
