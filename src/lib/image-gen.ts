const CLOUDFLARE_ACCOUNT_ID = (process.env.CLOUDFLARE_ACCOUNT_ID || "")
  .replace(/^["']|["']$/g, "")
  .trim();
const CLOUDFLARE_API_TOKEN = (process.env.CLOUDFLARE_API_TOKEN || "")
  .replace(/^["']|["']$/g, "")
  .trim();
const GEMINI_API_KEY = (process.env.GEMINI_API_KEY || "")
  .replace(/^["']|["']$/g, "")
  .trim();

function hasValidCloudflare(): boolean {
  const acc = CLOUDFLARE_ACCOUNT_ID.toLowerCase();
  const tok = CLOUDFLARE_API_TOKEN.toLowerCase();
  return (
    CLOUDFLARE_ACCOUNT_ID.length > 10 &&
    CLOUDFLARE_API_TOKEN.length > 10 &&
    !acc.startsWith("your_") &&
    !acc.startsWith("your-") &&
    !tok.startsWith("your_") &&
    !tok.startsWith("your-")
  );
}

function hasValidGeminiKey(): boolean {
  const key = GEMINI_API_KEY.toLowerCase();
  return (
    GEMINI_API_KEY.length > 15 &&
    !key.startsWith("your_") &&
    !key.startsWith("your-")
  );
}

const CODE_EXCLUSION_REGEX =
  /\b(python|java|c\+\+|cpp|javascript|typescript|node|html|css|sql|code|program|script|algorithm|function|loop|loops|matrix|regex|pattern\s+program|syntax|debug|error|output)\b/i;

const EXPLICIT_IMAGE_REGEX =
  /^(?:\/imagine|\/image)\s+(.+)$|(?:\b(?:generate|create|make|render|produce|design|draw|paint|sketch)\s+(?:an?\s+|the\s+)?(?:high[- ]resolution\s+|realistic\s+|3d\s+|digital\s+|clean\s+)?(?:image|picture|photo|artwork|illustration|poster|wallpaper|logo|avatar|icon|diagram|visual)\b|\b(?:image|picture|photo|illustration)\s+of\b)/i;

export interface ImageIntentResult {
  isImageRequest: boolean;
  cleanPrompt: string;
}

/**
 * Detects whether a user chat turn asks to generate a visual image rather than code/text.
 */
export function detectImageGenerationIntent(rawText: string): ImageIntentResult {
  const trimmed = (rawText || "").trim();
  if (!trimmed) {
    return { isImageRequest: false, cleanPrompt: "" };
  }

  const slashMatch = trimmed.match(/^\/(?:imagine|image)\s+(.+)$/i);
  if (slashMatch?.[1]) {
    return { isImageRequest: true, cleanPrompt: slashMatch[1].trim() };
  }

  if (CODE_EXCLUSION_REGEX.test(trimmed)) {
    return { isImageRequest: false, cleanPrompt: trimmed };
  }

  if (EXPLICIT_IMAGE_REGEX.test(trimmed)) {
    return { isImageRequest: true, cleanPrompt: trimmed };
  }

  return { isImageRequest: false, cleanPrompt: trimmed };
}

/**
 * Detects JPEG vs PNG base64 payloads by leading magic signature so data URIs always render cleanly.
 */
export function base64ToDataUrl(base64Payload: string, fallbackMime = "image/png"): string {
  const clean = base64Payload.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, "").trim();
  let mime = fallbackMime;
  if (clean.startsWith("/9j/")) mime = "image/jpeg";
  else if (clean.startsWith("iVBOR")) mime = "image/png";
  else if (clean.startsWith("UklGR")) mime = "image/webp";
  return `data:${mime};base64,${clean}`;
}

export interface GeneratedImageResult {
  imageUrl: string;
  provider: string;
  prompt: string;
}

async function generateViaCloudflareFlux(prompt: string): Promise<GeneratedImageResult | null> {
  if (!hasValidCloudflare()) return null;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 35_000);

    const res = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/ai/run/@cf/black-forest-labs/flux-1-schnell`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${CLOUDFLARE_API_TOKEN}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          prompt,
          num_steps: 4,
        }),
        signal: controller.signal,
      }
    );

    clearTimeout(timeout);
    if (!res.ok) return null;

    const data = (await res.json()) as { result?: { image?: string } };
    const b64 = data?.result?.image;
    if (!b64 || typeof b64 !== "string") return null;

    return {
      imageUrl: base64ToDataUrl(b64, "image/jpeg"),
      provider: "Cloudflare FLUX.1 Schnell",
      prompt,
    };
  } catch (err) {
    console.warn("Cloudflare FLUX image generation failed:", err);
    return null;
  }
}

async function generateViaCloudflareSDXL(prompt: string): Promise<GeneratedImageResult | null> {
  if (!hasValidCloudflare()) return null;

  const models = [
    "@cf/bytedance/stable-diffusion-xl-lightning",
    "@cf/stabilityai/stable-diffusion-xl-base-1.0",
  ];

  for (const model of models) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 35_000);

      const res = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/ai/run/${model}`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${CLOUDFLARE_API_TOKEN}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ prompt }),
          signal: controller.signal,
        }
      );

      clearTimeout(timeout);
      if (!res.ok) continue;

      const contentType = res.headers.get("content-type") || "";
      if (contentType.includes("application/json")) {
        const json = (await res.json()) as { result?: { image?: string } };
        if (json?.result?.image) {
          return {
            imageUrl: base64ToDataUrl(json.result.image, "image/png"),
            provider: model,
            prompt,
          };
        }
      } else {
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length > 500) {
          return {
            imageUrl: base64ToDataUrl(buf.toString("base64"), "image/png"),
            provider: model,
            prompt,
          };
        }
      }
    } catch (err) {
      console.warn(`Cloudflare image model (${model}) failed:`, err);
    }
  }

  return null;
}

async function generateViaGeminiImage(prompt: string): Promise<GeneratedImageResult | null> {
  if (!hasValidGeminiKey()) return null;

  // 1. Try Gemini native image-generation models
  const geminiImageModels = [
    "gemini-2.0-flash-exp-image-generation",
    "gemini-2.5-flash-image-preview",
  ];

  for (const model of geminiImageModels) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 35_000);

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseModalities: ["IMAGE", "TEXT"] },
          }),
          signal: controller.signal,
        }
      );

      clearTimeout(timeout);
      if (!res.ok) continue;

      const data = (await res.json()) as {
        candidates?: Array<{
          content?: {
            parts?: Array<{
              inlineData?: { mimeType?: string; data?: string };
            }>;
          };
        }>;
      };

      const parts = data?.candidates?.[0]?.content?.parts || [];
      for (const part of parts) {
        if (part.inlineData?.data) {
          return {
            imageUrl: base64ToDataUrl(
              part.inlineData.data,
              part.inlineData.mimeType || "image/png"
            ),
            provider: model,
            prompt,
          };
        }
      }
    } catch (err) {
      console.warn(`Gemini image model (${model}) failed:`, err);
    }
  }

  // 2. Fallback to Imagen 3 predict endpoint if enabled on key
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 35_000);

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/imagen-3.0-generate-002:predict?key=${encodeURIComponent(GEMINI_API_KEY)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          instances: [{ prompt }],
          parameters: { sampleCount: 1 },
        }),
        signal: controller.signal,
      }
    );

    clearTimeout(timeout);
    if (!res.ok) return null;

    const data = (await res.json()) as {
      predictions?: Array<{ bytesBase64Encoded?: string; mimeType?: string }>;
    };
    const pred = data?.predictions?.[0];
    if (pred?.bytesBase64Encoded) {
      return {
        imageUrl: base64ToDataUrl(pred.bytesBase64Encoded, pred.mimeType || "image/png"),
        provider: "Imagen 3",
        prompt,
      };
    }
  } catch (err) {
    console.warn("Gemini Imagen 3 fallback failed:", err);
  }

  return null;
}

/**
 * Generates an image across Cloudflare Workers AI (FLUX.1 Schnell -> SDXL)
 * and Google Gemini Image / Imagen fallback.
 */
export async function generateCopilotImage(
  rawPrompt: string
): Promise<GeneratedImageResult | null> {
  const prompt = rawPrompt.trim().slice(0, 800);
  if (!prompt) return null;

  const cfFlux = await generateViaCloudflareFlux(prompt);
  if (cfFlux) return cfFlux;

  const cfSdxl = await generateViaCloudflareSDXL(prompt);
  if (cfSdxl) return cfSdxl;

  const geminiImg = await generateViaGeminiImage(prompt);
  if (geminiImg) return geminiImg;

  return null;
}
