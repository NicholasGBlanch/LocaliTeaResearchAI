import type { Metadata } from 'next';
import ResearchAgent from './research-agent';
import { mapDestinationFromSearch } from '@/lib/research-agent/map-destination';
export const metadata: Metadata = { title: 'Travel Research Agent' };
export default async function ResearchAgentPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const destination = mapDestinationFromSearch(await searchParams);
  return <ResearchAgent initialDestination={destination} />;
}
