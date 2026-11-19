import { assistantJson } from '@/lib/assistant/server';
import { demoGuide } from '@/lib/assistant/travel-data';
export const runtime = 'nodejs';
export async function GET() {
  return assistantJson({ ...demoGuide, mode: 'demo' });
}
