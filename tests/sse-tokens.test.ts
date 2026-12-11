import { describe, expect, it } from "vitest";
import { extractSseTokenFromPayload } from "@/lib/sse-tokens";

describe("extractSseTokenFromPayload", () => {
  it("preserves numeric zero tokens from Cloudflare Workers AI SSE chunks", () => {
    expect(extractSseTokenFromPayload('{"response":0}')).toBe("0");
    expect(extractSseTokenFromPayload('{"response":"0"}')).toBe("0");
    expect(
      extractSseTokenFromPayload('{"choices":[{"delta":{"content":0}}]}')
    ).toBe("0");
  });

  it("reconstructs range(0, n - i - 1) and [64, 90] cleanly across numeric zero chunks", () => {
    const ssePayloads = [
      '{"response":"for j in range("}',
      '{"response":0}',
      '{"response":", n-i-1):\\narr = [64, 9"}',
      '{"response":0}',
      '{"response":"]"}',
      "[DONE]",
    ];

    const reconstructed = ssePayloads.map(extractSseTokenFromPayload).join("");
    expect(reconstructed).toBe("for j in range(0, n-i-1):\narr = [64, 90]");
  });

  it("ignores empty, done, and malformed payloads safely", () => {
    expect(extractSseTokenFromPayload("")).toBe("");
    expect(extractSseTokenFromPayload("[DONE]")).toBe("");
    expect(extractSseTokenFromPayload("{partial")).toBe("");
    expect(extractSseTokenFromPayload('{"response":null}')).toBe("");
  });
});
