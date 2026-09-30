export type Destination = { slug: string; name: string; country: string; image?: string };
export const destinations: readonly Destination[] = [
  { slug: "tilted-towers", name: "Tilted Towers", country: "Fortnite", image: "/images/tilted-towers.png" },
  { slug: "pleasant-park", name: "Pleasant Park", country: "Fortnite", image: "/images/pleasant-park.webp" },
  { slug: "salty-springs", name: "Salty Springs", country: "Fortnite", image: "/images/salty-springs.jpg" },
];
// Keep previously saved trips and their links readable after changing the featured destinations.
const previousDestinations: readonly Destination[] = [
  { slug: "lisbon", name: "Lisbon", country: "Portugal" },
  { slug: "kyoto", name: "Kyoto", country: "Japan" },
  { slug: "copenhagen", name: "Copenhagen", country: "Denmark" },
];
export function getDestination(slug: string) {
  return destinations.find(destination => destination.slug === slug)
    ?? previousDestinations.find(destination => destination.slug === slug);
}
export type Trip = { id: string; destination: string; startDate: string; endDate: string; budget: string; interests: string[]; activities: string[]; age: string; allergies: string[]; alcohol: string; safety: string[] };
export type Post = { id: string; name: string; destination: string; date: string; text: string; sample?: boolean };
export const samplePosts: Post[] = [
  { id: "sample-1", name: "Sophie M.", destination: "tilted-towers", date: "2026-09-18", text: "My favorite travel ritual: leaving one morning completely unplanned. A coffee, a notebook, and a walk with no particular destination. What’s your way of getting to know a new city?", sample: true },
  { id: "sample-2", name: "Jamie L.", destination: "pleasant-park", date: "2026-09-16", text: "Learning a few words before a trip always makes the little interactions more memorable. I keep a tiny list in my notebook. What phrases do you learn first?", sample: true },
  { id: "sample-3", name: "Alex R.", destination: "salty-springs", date: "2026-09-14", text: "Trying to pack lighter for my next city break. One pair of comfortable shoes and layers are staying on the list. What’s the one thing you never leave behind?", sample: true },
];
export function formatDate(date: string) { return new Date(`${date}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }); }
export function tripDates(trip: Trip) { return `${formatDate(trip.startDate)} – ${formatDate(trip.endDate)}`; }
