import { handleResearchRequest } from '@/lib/research-agent/agent';
export const runtime = 'nodejs';
export const maxDuration = 110;
export async function POST(request: Request) {
  return handleResearchRequest(request);
}
