import { readJsonBounded } from './tools';

export type ProviderFailure = { httpStatus: number; category: string; detail: string };

// Inspect only the provider's message to classify the failure. Do not echo its
// raw body/message: upstream errors can contain request text or credentials.
export async function classifyProviderError(response: Response): Promise<ProviderFailure> {
  let message = '';
  try {
    const body = await readJsonBounded(response, 64_000);
    if (body && typeof body === 'object' && 'error' in body) {
      const error = body.error;
      if (error && typeof error === 'object' && 'message' in error && typeof error.message === 'string') message = error.message;
    }
  } catch { /* HTML, oversized or empty errors still get an HTTP-specific hint. */ }
  const httpStatus = response.status;
  if (httpStatus === 401) return { httpStatus, category: 'AUTHENTICATION', detail: 'OpenRouter rejected the credentials. Check OPENROUTER_API_KEY in your local .env.local and restart the server.' };
  if (httpStatus === 402) return { httpStatus, category: 'CREDITS', detail: 'OpenRouter reports insufficient credits or a spending limit. Check your account balance and key limit.' };
  if (httpStatus === 429) return { httpStatus, category: 'RATE_LIMIT', detail: 'OpenRouter or its provider rate-limited the request. Wait before retrying.' };
  if (httpStatus === 404) {
    if (/data\s*(polic|collection)|privacy|\bzdr\b|retention|training|data region/i.test(message)) return { httpStatus, category: 'ACCOUNT_POLICY_FILTER', detail: 'The provider reports that account privacy, retention or region settings exclude eligible endpoints. Review your OpenRouter provider/privacy settings; this app does not change them.' };
    if (/not a valid model|invalid model|model[^.\n]*(not found|does not exist|not exist)|unknown model/i.test(message)) return { httpStatus, category: 'MODEL_NOT_FOUND', detail: 'The provider reports an unavailable or invalid model ID. Set OPENROUTER_AGENT_MODEL=openai/gpt-4o-mini in .env.local, save and restart.' };
    if (/no endpoints|support[^.\n]*(tool|parameter)|tool[^.\n]*support/i.test(message)) return { httpStatus, category: 'NO_COMPATIBLE_ENDPOINTS', detail: 'OpenRouter found no eligible provider for this model and tool request. Check OPENROUTER_AGENT_MODEL and allowed providers in your account. This app keeps tool support required and does not bypass account policies.' };
    return { httpStatus, category: 'RESOURCE_OR_ROUTING_NOT_FOUND', detail: 'OpenRouter returned 404. The response did not identify a recognized cause. Check the selected model ID and your account provider restrictions; inspect the failed request in OpenRouter Activity for the full provider explanation.' };
  }
  if (httpStatus === 400 || httpStatus === 422) return { httpStatus, category: 'UNSUPPORTED_REQUEST', detail: 'The provider rejected the request format or parameters. Use a model supporting function tools and tool_choice; review the failed request in OpenRouter Activity.' };
  return { httpStatus, category: 'PROVIDER_UNAVAILABLE', detail: 'The model provider could not complete this request. Retry later or review the failed request in OpenRouter Activity.' };
}
