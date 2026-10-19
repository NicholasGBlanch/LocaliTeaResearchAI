import { notFound } from "next/navigation";
import { GuideContent } from "@/components/guide-content";
import { requireUser } from "@/lib/auth/session";
import { getLookups } from "@/lib/server/lookups";
import { getTripResults } from "@/lib/server/results";

export const metadata = { title: "Your travel guide" };

// A saved trip's guide; other users' trips are "not found".
export default async function GuidePage({ params }: PageProps<"/guide/[id]">) {
  const { id } = await params;
  const user = await requireUser(`/guide/${id}`);
  if (!/^\d{1,9}$/.test(id)) notFound();
  const [results, lookups] = await Promise.all([getTripResults(Number(id), user.id), getLookups()]);
  if (!results) notFound();
  return <GuideContent initial={results} labels={lookups.labels} />;
}
