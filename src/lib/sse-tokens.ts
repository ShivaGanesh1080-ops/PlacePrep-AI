/**
 * Safely extracts text tokens from Cloudflare Workers AI / OpenAI-compatible SSE payloads.
 * Preserves numeric zero (`0`) tokens that would otherwise be dropped by falsy checks (`if (token)`).
 */
export function extractSseTokenFromPayload(payload: string): string {
  const trimmed = payload.trim();
  if (!trimmed || trimmed === "[DONE]") return "";

  try {
    const parsed = JSON.parse(trimmed) as {
      response?: unknown;
      choices?: Array<{ delta?: { content?: unknown } }>;
    };

    const raw =
      parsed.response !== undefined && parsed.response !== null
        ? parsed.response
        : parsed.choices?.[0]?.delta?.content;

    if (raw === undefined || raw === null) return "";
    return typeof raw === "string" ? raw : String(raw);
  } catch {
    return "";
  }
}
