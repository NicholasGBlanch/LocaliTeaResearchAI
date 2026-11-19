// Static posts for the community preview. Posting is not built yet, so
// these are labelled as samples wherever they appear.
export const samplePosts = [
  {
    id: "sample-1",
    name: "Sophie M.",
    destination: "switzerland",
    date: "2026-09-18",
    text: "My favorite travel ritual: leaving one morning completely unplanned. A coffee, a notebook, and a walk with no particular destination. What’s your way of getting to know a new city?",
    sample: true,
  },
  {
    id: "sample-2",
    name: "Jamie L.",
    destination: "mongolia",
    date: "2026-09-16",
    text: "Learning a few words before a trip always makes the little interactions more memorable. I keep a tiny list in my notebook. What phrases do you learn first?",
    sample: true,
  },
  {
    id: "sample-3",
    name: "Alex R.",
    destination: "brazil",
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
