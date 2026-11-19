import { handleAssistantChat } from '@/lib/assistant/server';
export const runtime = 'nodejs';
export const maxDuration = 65;
export async function POST(request: Request) {
  return handleAssistantChat(request);
}
