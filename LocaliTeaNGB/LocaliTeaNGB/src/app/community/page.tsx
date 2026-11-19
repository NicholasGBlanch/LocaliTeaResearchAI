import { CommunityContent } from "@/components/community-content";
import { listDestinations } from "@/lib/server/lookups";

export const metadata = { title: "Community" };

export default async function CommunityPage() {
  const countries = await listDestinations();
  return (
    <CommunityContent
      countries={countries.map(({ slug, name }) => ({ slug, name }))}
    />
  );
}
