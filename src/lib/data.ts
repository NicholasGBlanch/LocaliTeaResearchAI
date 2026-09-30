export type Destination = { slug: string; name: string; country: string; image?: string };
export const destinations: readonly Destination[] = [
  { slug: "tilted-towers", name: "Tilted Towers", country: "Fortnite", image: "/images/tilted-towers.png" },
  { slug: "pleasant-park", name: "Pleasant Park", country: "Fortnite", image: "/images/pleasant-park.webp" },
  { slug: "salty-springs", name: "Salty Springs", country: "Fortnite", image: "/images/salty-springs.jpg" },
];
// previous destinations
const previousDestinations: readonly Destination[] = [
  { slug: "geneva", name: "Geneva", country: "Switzerland" },
  { slug: "ulanbaatar", name: "Ulanbaatar", country: "Mongolia" },
  { slug: "rio de jenerio", name: "Rio de Janerio", country: "Brazil" },
];
export function getDestination(slug: string) {
  return destinations.find(destination => destination.slug === slug)
    ?? previousDestinations.find(destination => destination.slug === slug);
}
export type Trip = { id: string; destination: string; startDate: string; endDate: string; budget: string; interests: string[]; activities: string[]; age: string; allergies: string[]; alcohol: string; safety: string[] };
export type Post = { id: string; name: string; destination: string; date: string; text: string; sample?: boolean };
export const samplePosts: Post[] = [
  { id: "sample-1", name: "Ryan F.", destination: "tilted-towers", date: "2026-09-15", text: "Dropped a 30 bomb by landing here. Travel here if you want a high elimination game.", sample: true },
  { id: "sample-2", name: "Samantha S.", destination: "pleasant-park", date: "2026-09-16", text: "Just landed here and found some good loot. Not too many other people landed here.", sample: true },
  { id: "sample-3", name: "Nicholas B..", destination: "salty-springs", date: "2026-09-14", text: "Help.", sample: true },
];
export function formatDate(date: string) { return new Date(`${date}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }); }
export function tripDates(trip: Trip) { return `${formatDate(trip.startDate)} – ${formatDate(trip.endDate)}`; }
