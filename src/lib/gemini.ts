import { GoogleGenerativeAI } from "@google/generative-ai";
import { z } from "zod";

function cleanEnv(val: string | undefined): string {
  if (!val) return "";
  let v = val.trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
    v = v.slice(1, -1);
  }
  return v.trim();
}

const OLLAMA_HOST = cleanEnv(process.env.OLLAMA_HOST);
const OLLAMA_MODEL = cleanEnv(process.env.OLLAMA_MODEL) || "gemma2:2b";
const GROQ_API_KEY = cleanEnv(process.env.GROQ_API_KEY);
const CLOUDFLARE_ACCOUNT_ID = cleanEnv(process.env.CLOUDFLARE_ACCOUNT_ID);
const CLOUDFLARE_API_TOKEN = cleanEnv(process.env.CLOUDFLARE_API_TOKEN);
const GEMINI_API_KEY = cleanEnv(process.env.GEMINI_API_KEY);
const GEMINI_MODEL = cleanEnv(process.env.GEMINI_MODEL) || "gemini-2.5-flash";

const genAI = new GoogleGenerativeAI(GEMINI_API_KEY);

function isPlaceholder(val: string): boolean {
  const lower = val.toLowerCase();
  return !lower || lower.startsWith("your_") || lower.startsWith("your-");
}

function hasValidGeminiKey(): boolean {
  return GEMINI_API_KEY.length > 15 && !isPlaceholder(GEMINI_API_KEY);
}

function hasValidCloudflare(): boolean {
  return (
    CLOUDFLARE_ACCOUNT_ID.length > 10 &&
    CLOUDFLARE_API_TOKEN.length > 10 &&
    !isPlaceholder(CLOUDFLARE_ACCOUNT_ID) &&
    !isPlaceholder(CLOUDFLARE_API_TOKEN)
  );
}

function shouldTryOllama(): boolean {
  if (OLLAMA_HOST.length > 0) return true;
  return process.env.NODE_ENV !== "production";
}

function effectiveOllamaHost(): string {
  return OLLAMA_HOST || "http://127.0.0.1:11434";
}

/**
 * Safely extracts text or JSON string from Cloudflare Workers AI response
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function extractCloudflareResponse(data: any): string | null {
  if (!data || typeof data !== "object") return null;
  if (data.result?.choices?.[0]?.message?.content) {
    return data.result.choices[0].message.content.trim();
  }
  const res = data.result?.response ?? data.result;
  if (typeof res === "string") return res.trim();
  if (res && typeof res === "object") {
    if (res.choices?.[0]?.message?.content) {
      return res.choices[0].message.content.trim();
    }
    return JSON.stringify(res);
  }
  if (res !== undefined && res !== null) return String(res).trim();
  return null;
}

/**
 * Extracts outermost valid JSON object or array from an LLM response,
 * handling markdown code fences and stray conversational preambles.
 */
export function extractJsonPayload(raw: string): unknown {
  const cleaned = raw
    .replace(/```json\s*/gi, "")
    .replace(/```\s*/g, "")
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    // Locate outermost balanced JSON object or array
    const firstBrace = cleaned.indexOf("{");
    const firstBracket = cleaned.indexOf("[");
    let start = -1;
    let openChar = "{";
    let closeChar = "}";

    if (firstBrace !== -1 && (firstBracket === -1 || firstBrace < firstBracket)) {
      start = firstBrace;
    } else if (firstBracket !== -1) {
      start = firstBracket;
      openChar = "[";
      closeChar = "]";
    }

    if (start === -1) {
      throw new Error("No JSON delimiters found in AI response");
    }

    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = start; i < cleaned.length; i++) {
      const ch = cleaned[i];
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === "\\") {
        escaped = true;
        continue;
      }
      if (ch === '"') {
        inString = !inString;
        continue;
      }
      if (!inString) {
        if (ch === openChar) depth++;
        else if (ch === closeChar) {
          depth--;
          if (depth === 0) {
            return JSON.parse(cleaned.slice(start, i + 1));
          }
        }
      }
    }

    throw new Error("Unbalanced JSON in AI response");
  }
}

/**
 * Call Cloudflare Workers AI with intelligent model cascade
 */
export async function callCloudflareAI(
  prompt: string,
  systemPrompt?: string,
  options?: { maxTokens?: number; timeoutMs?: number }
): Promise<string | null> {
  if (!hasValidCloudflare()) return null;

  const models = [
    "@cf/qwen/qwen2.5-coder-32b-instruct",
    "@cf/meta/llama-3.3-70b-instruct",
    "@cf/meta/llama-3.1-8b-instruct",
  ];

  const maxTokens = options?.maxTokens ?? 1800;
  const timeoutMs = options?.timeoutMs ?? 12000;

  for (const model of models) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), timeoutMs);

      const res = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/ai/run/${model}`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${CLOUDFLARE_API_TOKEN}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            messages: [
              ...(systemPrompt ? [{ role: "system", content: systemPrompt }] : []),
              { role: "user", content: prompt },
            ],
            max_tokens: maxTokens,
          }),
          signal: controller.signal,
        }
      );

      clearTimeout(timeout);
      if (res.ok) {
        const data = await res.json();
        const extracted = extractCloudflareResponse(data);
        if (extracted && extracted.trim().length > 0) {
          return extracted;
        }
      }
    } catch (err) {
      console.warn(`Cloudflare model ${model} failed, trying next:`, err);
    }
  }

  return null;
}

/**
 * Call Cloudflare Workers AI with multi-turn chat history
 */
async function callCloudflareChat(
  messages: Array<{ role: "user" | "assistant" | "system"; content: string; image?: string }>,
  systemPrompt?: string
): Promise<string | null> {
  if (!hasValidCloudflare()) return null;

  const formattedMessages = [
    ...(systemPrompt ? [{ role: "system", content: systemPrompt }] : []),
    ...messages.slice(-10).map((m) => ({
      role: m.role === "assistant" ? "assistant" : "user",
      content: m.image
        ? `${m.content}\n[Candidate attached a code/problem screenshot earlier in the conversation]`
        : m.content,
    })),
  ];

  const models = [
    "@cf/qwen/qwen2.5-coder-32b-instruct",
    "@cf/meta/llama-3.3-70b-instruct",
    "@cf/meta/llama-3.1-8b-instruct",
  ];

  for (const model of models) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 14000);

      const res = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/ai/run/${model}`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${CLOUDFLARE_API_TOKEN}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            messages: formattedMessages,
            max_tokens: 1800,
          }),
          signal: controller.signal,
        }
      );

      clearTimeout(timeout);
      if (res.ok) {
        const data = await res.json();
        const extracted = extractCloudflareResponse(data);
        if (extracted && extracted.trim().length > 0) {
          return extracted;
        }
      }
    } catch (err) {
      console.warn(`Cloudflare chat model ${model} failed, trying next:`, err);
    }
  }
  return null;
}

/**
 * Call Groq Cloud API (supports multi-turn chat and high token ceiling)
 */
async function callGroq(
  messages: Array<{ role: "user" | "assistant" | "system"; content: string }>,
  systemPrompt?: string,
  maxTokens = 2048
): Promise<string | null> {
  if (!GROQ_API_KEY) return null;
  const models = ["llama-3.3-70b-versatile", "llama-3.1-8b-instant"];

  for (const model of models) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);

      const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${GROQ_API_KEY}`,
        },
        body: JSON.stringify({
          model,
          messages: [
            ...(systemPrompt ? [{ role: "system", content: systemPrompt }] : []),
            ...messages.slice(-10),
          ],
          temperature: 0.5,
          max_tokens: maxTokens,
        }),
        signal: controller.signal,
      });

      clearTimeout(timeout);
      if (res.ok) {
        const data = await res.json();
        const content = data.choices?.[0]?.message?.content?.trim();
        if (content) return content;
      }
    } catch (err) {
      console.warn(`Groq (${model}) request failed:`, err);
    }
  }
  return null;
}

/**
 * Call local or configured Ollama LLM (tight timeout to avoid production stalls)
 */
async function callOllama(prompt: string, systemPrompt?: string): Promise<string | null> {
  if (!shouldTryOllama()) return null;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    const fullPrompt = systemPrompt ? `${systemPrompt}\n\n${prompt}` : prompt;

    const res = await fetch(`${effectiveOllamaHost()}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: OLLAMA_MODEL,
        prompt: fullPrompt,
        stream: false,
        options: {
          temperature: 0.5,
          num_predict: 900,
          num_thread: 8,
        },
      }),
      signal: controller.signal,
    });

    clearTimeout(timeout);

    if (res.ok) {
      const data = await res.json();
      if (data.response && data.response.trim().length > 0) {
        return data.response.trim();
      }
    }
  } catch (err: unknown) {
    console.warn("Ollama call failed or timed out:", err instanceof Error ? err.message : err);
  }
  return null;
}

/**
 * Call Cloudflare Meta Llama 3.2 11B Vision for fast multimodal image/code reading
 */
export async function callCloudflareVision(
  prompt: string,
  imageBase64: string,
  systemPrompt?: string
): Promise<string | null> {
  if (!hasValidCloudflare()) return null;
  try {
    const parts = imageBase64.split(",");
    const rawData = parts[1] || parts[0];
    const imageBytes = Array.from(Buffer.from(rawData, "base64"));

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);

    const fullPrompt = systemPrompt
      ? `${systemPrompt}\n\nCandidate question: ${prompt || "Analyze the attached code, diagram, or problem screenshot in detail."}`
      : prompt || "Analyze the attached code, diagram, or problem screenshot in detail.";

    const res = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/ai/run/@cf/meta/llama-3.2-11b-vision-instruct`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${CLOUDFLARE_API_TOKEN}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          image: imageBytes,
          prompt: fullPrompt,
          max_tokens: 1400,
        }),
        signal: controller.signal,
      }
    );

    clearTimeout(timeout);
    if (res.ok) {
      const data = await res.json();
      return extractCloudflareResponse(data);
    }
  } catch (err) {
    console.warn("Cloudflare Vision request failed:", err);
  }
  return null;
}

/**
 * Call Gemini 2.5 Flash Vision for Multimodal Image Analysis
 */
export async function callGeminiVision(
  prompt: string,
  imageBase64: string,
  systemPrompt?: string
): Promise<string | null> {
  if (!hasValidGeminiKey()) return null;
  try {
    const parts = imageBase64.split(",");
    const header = parts[0];
    const data = parts[1] || parts[0];
    const mimeType = header.match(/:(.*?);/)?.[1] || "image/png";

    const model = genAI.getGenerativeModel({
      model: GEMINI_MODEL,
      ...(systemPrompt ? { systemInstruction: systemPrompt } : {}),
    });
    const res = await model.generateContent([
      prompt || "Analyze the attached code, diagram, or problem screenshot in detail.",
      {
        inlineData: {
          data,
          mimeType,
        },
      },
    ]);
    return res.response.text()?.trim() || null;
  } catch (err) {
    console.warn("Gemini Vision analysis error:", err);
  }
  return null;
}

/**
 * Multi-turn Gemini 2.5 Flash chat helper
 */
async function callGeminiChat(
  messages: Array<{ role: "user" | "assistant" | "system"; content: string; image?: string }>,
  systemPrompt?: string
): Promise<string | null> {
  if (!hasValidGeminiKey()) return null;
  try {
    const model = genAI.getGenerativeModel({
      model: GEMINI_MODEL,
      ...(systemPrompt ? { systemInstruction: systemPrompt } : {}),
    });

    const lastMsg = messages[messages.length - 1];
    const history = messages.slice(0, -1).map((m) => ({
      role: m.role === "assistant" ? ("model" as const) : ("user" as const),
      parts: [{ text: m.content }],
    }));

    const chat = model.startChat({ history });
    const result = await chat.sendMessage(lastMsg?.content || "");
    const text = result.response.text();
    if (text && text.trim()) return text.trim();
  } catch (err) {
    console.warn("Gemini chat error:", err);
  }
  return null;
}

/**
 * Streaming token generator for real-time Copilot chat UI.
 * Supports Gemini native streaming, Cloudflare Workers AI SSE streaming,
 * and falls back cleanly to non-streaming completion when needed.
 */
export async function* streamChatResponse(
  messages: Array<{ role: "user" | "assistant" | "system"; content: string; image?: string }>,
  systemPrompt?: string
): AsyncGenerator<string, void, unknown> {
  const lastMsg = messages[messages.length - 1];
  const lastUserMessage = lastMsg?.content || "";

  // 1. Vision queries run single-shot then stream smoothly
  if (lastMsg?.image) {
    const geminiVision = await callGeminiVision(lastUserMessage, lastMsg.image, systemPrompt);
    if (geminiVision) {
      yield geminiVision;
      return;
    }
    const cfVision = await callCloudflareVision(lastUserMessage, lastMsg.image, systemPrompt);
    if (cfVision) {
      yield cfVision;
      return;
    }
  }

  // 2. Try Gemini 2.5 Flash native streaming first when configured
  if (hasValidGeminiKey()) {
    try {
      const model = genAI.getGenerativeModel({
        model: GEMINI_MODEL,
        ...(systemPrompt ? { systemInstruction: systemPrompt } : {}),
      });
      const history = messages.slice(0, -1).map((m) => ({
        role: m.role === "assistant" ? ("model" as const) : ("user" as const),
        parts: [{ text: m.content }],
      }));
      const chat = model.startChat({ history });
      const streamRes = await chat.sendMessageStream(lastUserMessage);
      let emitted = false;
      for await (const chunk of streamRes.stream) {
        const txt = chunk.text();
        if (txt) {
          emitted = true;
          yield txt;
        }
      }
      if (emitted) return;
    } catch (err) {
      console.warn("Gemini streaming failed, trying Cloudflare/Groq:", err);
    }
  }

  // 3. Try Cloudflare Workers AI SSE streaming
  if (hasValidCloudflare()) {
    const formattedMessages = [
      ...(systemPrompt ? [{ role: "system", content: systemPrompt }] : []),
      ...messages.slice(-10).map((m) => ({
        role: m.role === "assistant" ? "assistant" : "user",
        content: m.image
          ? `${m.content}\n[Candidate attached a code/problem screenshot earlier in the conversation]`
          : m.content,
      })),
    ];

    const models = [
      "@cf/qwen/qwen2.5-coder-32b-instruct",
      "@cf/meta/llama-3.3-70b-instruct",
    ];

    for (const model of models) {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 20000);

        const res = await fetch(
          `https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/ai/run/${model}`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${CLOUDFLARE_API_TOKEN}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              messages: formattedMessages,
              max_tokens: 1800,
              stream: true,
            }),
            signal: controller.signal,
          }
        );

        clearTimeout(timeout);
        if (res.ok && res.body) {
          const contentType = res.headers.get("content-type") || "";
          if (contentType.includes("text/event-stream")) {
            const reader = res.body.getReader();
            const decoder = new TextDecoder();
            let buffer = "";
            let emitted = false;

            while (true) {
              const { value, done } = await reader.read();
              if (done) break;
              buffer += decoder.decode(value, { stream: true });
              const lines = buffer.split("\n");
              buffer = lines.pop() || "";

              for (const rawLine of lines) {
                const line = rawLine.trim();
                if (!line.startsWith("data:")) continue;
                const payload = line.slice(5).trim();
                if (!payload || payload === "[DONE]") continue;
                try {
                  const parsed = JSON.parse(payload);
                  const token =
                    parsed.response ??
                    parsed.choices?.[0]?.delta?.content ??
                    "";
                  if (token) {
                    emitted = true;
                    yield token;
                  }
                } catch {
                  // Ignore partial non-JSON lines
                }
              }
            }
            if (emitted) return;
          } else {
            const data = await res.json();
            const extracted = extractCloudflareResponse(data);
            if (extracted) {
              yield extracted;
              return;
            }
          }
        }
      } catch (err) {
        console.warn(`Cloudflare stream (${model}) failed:`, err);
      }
    }
  }

  // 4. Fallback to non-streaming multi-turn completion
  const fallback = await chatWithOllama(messages, systemPrompt);
  if (fallback) {
    yield fallback;
    return;
  }

  const singleTurn = await generateAIResponse(lastUserMessage, systemPrompt);
  yield singleTurn;
}

/**
 * Multi-turn chat (Vision -> Gemini 2.5 Flash -> Cloudflare Chat -> Groq -> Local Ollama)
 */
export async function chatWithOllama(
  messages: Array<{ role: "user" | "assistant" | "system"; content: string; image?: string }>,
  systemPrompt?: string
): Promise<string | null> {
  const lastMsg = messages[messages.length - 1];
  const lastUserMessage = lastMsg?.content || "";

  // 1. If an image is attached, run Vision models first
  if (lastMsg?.image) {
    const geminiVisionRes = await callGeminiVision(lastUserMessage, lastMsg.image, systemPrompt);
    if (geminiVisionRes) return geminiVisionRes;

    const cfVisionRes = await callCloudflareVision(lastUserMessage, lastMsg.image, systemPrompt);
    if (cfVisionRes) return cfVisionRes;
  }

  // 2. Try Google Gemini 2.5 Flash (when configured)
  const geminiRes = await callGeminiChat(messages, systemPrompt);
  if (geminiRes) return geminiRes;

  // 3. Try Cloudflare Workers AI (multi-turn conversation)
  if (hasValidCloudflare()) {
    const cfRes = await callCloudflareChat(messages, systemPrompt);
    if (cfRes) return cfRes;
  }

  // 4. Try Groq (multi-turn)
  const groqMessages = messages.map((m) => ({
    role: (m.role === "assistant" ? "assistant" : "user") as "user" | "assistant",
    content: m.content,
  }));
  const groqRes = await callGroq(groqMessages, systemPrompt, 2048);
  if (groqRes) return groqRes;

  // 5. Try Ollama (Local/explicit host only)
  if (shouldTryOllama()) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);

      const formattedMessages = [
        ...(systemPrompt ? [{ role: "system", content: systemPrompt }] : []),
        ...messages.slice(-8),
      ];

      const res = await fetch(`${effectiveOllamaHost()}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: OLLAMA_MODEL,
          messages: formattedMessages,
          stream: false,
          options: {
            num_predict: 900,
            num_thread: 8,
          },
        }),
        signal: controller.signal,
      });

      clearTimeout(timeout);

      if (res.ok) {
        const data = await res.json();
        if (data.message?.content) {
          return data.message.content.trim();
        }
      }
    } catch (err: unknown) {
      console.warn("Ollama chat failed:", err instanceof Error ? err.message : err);
    }
  }

  return null;
}

/**
 * Generates validated structured JSON matching a Zod schema across Gemini (JSON Mode),
 * Cloudflare Workers AI, and Groq with balanced brace extraction.
 */
export async function generateStructuredJSON<T>(
  prompt: string,
  schema: z.ZodType<T>,
  systemPrompt = "You are a strict technical evaluator. Return ONLY valid raw JSON with no markdown fences or commentary."
): Promise<{ data: T; provider: string } | null> {
  const candidates: Array<{ name: string; run: () => Promise<string | null> }> = [];

  if (hasValidGeminiKey()) {
    candidates.push({
      name: `gemini:${GEMINI_MODEL}`,
      run: async () => {
        const model = genAI.getGenerativeModel({
          model: GEMINI_MODEL,
          systemInstruction: systemPrompt,
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.35,
          },
        });
        const result = await model.generateContent(prompt);
        return result.response.text()?.trim() || null;
      },
    });
  }

  if (hasValidCloudflare()) {
    candidates.push({
      name: "cloudflare",
      run: () => callCloudflareAI(prompt, systemPrompt, { maxTokens: 2200, timeoutMs: 14000 }),
    });
  }

  if (GROQ_API_KEY) {
    candidates.push({
      name: "groq",
      run: () => callGroq([{ role: "user", content: prompt }], systemPrompt, 2200),
    });
  }

  for (const candidate of candidates) {
    try {
      const raw = await candidate.run();
      if (!raw) continue;
      const parsed = extractJsonPayload(raw);
      const validated = schema.safeParse(parsed);
      if (validated.success) {
        return { data: validated.data, provider: candidate.name };
      }
      console.warn(`Schema validation failed from ${candidate.name}:`, validated.error.flatten());
    } catch (err) {
      console.warn(`Structured JSON parse failed from ${candidate.name}:`, err);
    }
  }

  return null;
}

/**
 * Primary AI generation engine (Gemini 2.5 Flash -> Cloudflare -> Groq -> Local Ollama -> Fallback)
 */
export async function generateAIResponse(prompt: string, systemPrompt?: string): Promise<string> {
  // 1. Gemini 2.5 Flash
  if (hasValidGeminiKey()) {
    try {
      const model = genAI.getGenerativeModel({
        model: GEMINI_MODEL,
        ...(systemPrompt ? { systemInstruction: systemPrompt } : {}),
      });
      const result = await model.generateContent(prompt);
      const text = result.response.text();
      if (text) return text.trim();
    } catch (error) {
      console.warn("Gemini API call failed:", error);
    }
  }

  // 2. Cloudflare Workers AI
  const cfRes = await callCloudflareAI(prompt, systemPrompt);
  if (cfRes) return cfRes;

  // 3. Groq Cloud
  const groqRes = await callGroq([{ role: "user", content: prompt }], systemPrompt, 2048);
  if (groqRes) return groqRes;

  // 4. Ollama Local/Explicit Host
  const ollamaRes = await callOllama(prompt, systemPrompt);
  if (ollamaRes) return ollamaRes;

  // 5. Intelligent Knowledge Engine fallback
  return getIntelligentAnswer(prompt);
}

/**
 * Fallback response when all cloud LLM engines are unreachable
 */
function getIntelligentAnswer(prompt: string): string {
  const q = prompt.toLowerCase();

  if (q.includes("career") || q.includes("recommend")) {
    return JSON.stringify({
      careers: [
        {
          title: "Software Development Engineer (Full Stack)",
          match: 90,
          description: "Architect distributed web applications, REST/RPC services, and responsive client experiences.",
          skills: ["TypeScript", "Next.js", "PostgreSQL", "System Design", "Distributed Systems"],
          roadmap: [
            "Practice core DSA patterns (arrays, trees, graphs, dynamic programming)",
            "Build full-stack production projects with authentication and relational data modeling",
            "Learn caching (Redis), message queues, and deployment observability",
          ],
        },
      ],
      skillGaps: ["Caching (Redis)", "CI/CD Pipelines", "Automated Testing"],
      summary: "Configure GEMINI_API_KEY or CLOUDFLARE_API_TOKEN to unlock personalized AI career analysis.",
    });
  }

  return "I am currently unable to reach the configured AI inference engines (Gemini / Cloudflare Workers AI / Groq). Please verify your API credentials in the environment variables.";
}
