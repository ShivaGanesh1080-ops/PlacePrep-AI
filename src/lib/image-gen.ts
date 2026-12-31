import { generateAIResponse } from "@/lib/gemini";

const CLOUDFLARE_ACCOUNT_ID = (process.env.CLOUDFLARE_ACCOUNT_ID || "")
  .replace(/^["']|["']$/g, "")
  .trim();
const CLOUDFLARE_API_TOKEN = (process.env.CLOUDFLARE_API_TOKEN || "")
  .replace(/^["']|["']$/g, "")
  .trim();
const GEMINI_API_KEY = (process.env.GEMINI_API_KEY || "")
  .replace(/^["']|["']$/g, "")
  .trim();

export type ImageStylePreset = "auto" | "photo" | "isometric" | "diagram" | "ui";
export type ImageAspectRatio = "16:9" | "1:1" | "3:4";

export interface ImageGenerationOptions {
  style?: ImageStylePreset;
  aspectRatio?: ImageAspectRatio;
  referenceImage?: string;
}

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

export function aspectToDimensions(aspectRatio: ImageAspectRatio = "16:9"): {
  width: number;
  height: number;
} {
  switch (aspectRatio) {
    case "1:1":
      return { width: 1024, height: 1024 };
    case "3:4":
      return { width: 768, height: 1024 };
    case "16:9":
    default:
      return { width: 1280, height: 720 };
  }
}

export function applyStyleDirection(
  prompt: string,
  style: ImageStylePreset = "auto"
): string {
  const base = prompt.trim();
  switch (style) {
    case "photo":
      return `${base}, shot on 35mm editorial lens, crisp natural studio lighting, rich realistic textures, shallow depth of field, clean composition, ultra-detailed`;
    case "isometric":
      return `${base}, clean 3D isometric blender render, soft matte clay materials, studio rim lighting, crisp geometric precision, subtle ambient occlusion`;
    case "ui":
      return `${base}, sleek modern SaaS product UI design mockup, warm editorial cream and espresso palette with crisp typography, glassmorphism depth, studio presentation`;
    case "diagram":
      return `${base}, clean modern technical system architecture diagram, flat vector-style high-contrast nodes, crisp typography, structured layout, studio presentation`;
    case "auto":
    default:
      return `${base}, high-craft studio quality, crisp sharp detail, balanced lighting, clean modern composition`;
  }
}

/**
 * Detects JPEG vs PNG/WEBP base64 payloads by leading magic signature so data URIs render cleanly.
 */
export function base64ToDataUrl(base64Payload: string, fallbackMime = "image/png"): string {
  const clean = base64Payload.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, "").trim();
  let mime = fallbackMime;
  if (clean.startsWith("/9j/")) mime = "image/jpeg";
  else if (clean.startsWith("iVBOR")) mime = "image/png";
  else if (clean.startsWith("UklGR")) mime = "image/webp";
  return `data:${mime};base64,${clean}`;
}

function parseDataUrlParts(dataUrl: string): { mimeType: string; data: string } | null {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

/**
 * Extracts and sanitizes `<svg>...</svg>` markup so no script or inline event handler can exist.
 */
export function sanitizeSvgMarkup(raw: string): string | null {
  const match = raw.match(/<svg[\s\S]*?<\/svg>/i);
  if (!match) return null;

  let svg = match[0]
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/javascript:/gi, "");

  if (!/xmlns\s*=/.test(svg)) {
    svg = svg.replace(/^<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  return svg;
}

export interface GeneratedImageResult {
  imageUrl: string;
  provider: string;
  prompt: string;
  enhancedPrompt: string;
}

/**
 * Expands brief user prompts into vivid Nano Banana-grade art direction using our LLM tier.
 */
async function enhanceVisualPrompt(
  rawPrompt: string,
  style: ImageStylePreset
): Promise<string> {
  const fallback = applyStyleDirection(rawPrompt, style);
  try {
    const enhancerPrompt = `Rewrite this visual request into a concise, ultra-crisp 1-sentence art-direction prompt (max 55 words) for an AI image generator.
Style mode: ${style}.
Request: "${rawPrompt}"

Rules:
- Describe concrete subject, lighting, camera/perspective, material detail, and color palette.
- Avoid buzzwords like "masterpiece" or "8k". Keep text/labels minimal unless diagram/UI requested.
- Output ONLY the rewritten prompt sentence, nothing else.`;

    const enhanced = await Promise.race<string | null>([
      generateAIResponse(
        enhancerPrompt,
        "You are an editorial art director writing concise image generation prompts. Output only the rewritten prompt."
      ),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000)),
    ]);

    if (
      enhanced &&
      enhanced.trim().length > 15 &&
      !enhanced.toLowerCase().includes("unable to reach")
    ) {
      return enhanced.trim().replace(/^["']|["']$/g, "").slice(0, 500);
    }
  } catch {
    // Silent fallback to deterministic style expansion
  }
  return fallback;
}

async function generateViaNanoBanana(
  enhancedPrompt: string,
  aspectRatio: ImageAspectRatio,
  rawPrompt: string,
  referenceImage?: string
): Promise<GeneratedImageResult | null> {
  if (!hasValidGeminiKey()) return null;

  const nanoBananaModels = [
    { id: "gemini-3.1-flash-image-preview", label: "Nano Banana 2 (Gemini 3.1 Flash Image)" },
    { id: "gemini-2.5-flash-image", label: "Nano Banana (Gemini 2.5 Flash Image)" },
    { id: "gemini-2.0-flash-exp-image-generation", label: "Gemini 2.0 Flash Image" },
  ];

  const refParts = referenceImage ? parseDataUrlParts(referenceImage) : null;
  const parts: Array<
    { text: string } | { inlineData: { mimeType: string; data: string } }
  > = [{ text: enhancedPrompt }];

  if (refParts) {
    parts.push({ inlineData: { mimeType: refParts.mimeType, data: refParts.data } });
  }

  for (const model of nanoBananaModels) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 35_000);

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model.id}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ role: "user", parts }],
            generationConfig: {
              responseModalities: ["TEXT", "IMAGE"],
              imageConfig: {
                aspectRatio,
                imageSize: "1K",
              },
            },
          }),
          signal: controller.signal,
        }
      );

      clearTimeout(timeout);
      if (!res.ok) {
        const errSnippet = await res.text().catch(() => "");
        console.warn(
          `Nano Banana (${model.id}) HTTP ${res.status}:`,
          errSnippet.slice(0, 180)
        );
        continue;
      }

      const data = (await res.json()) as {
        candidates?: Array<{
          content?: {
            parts?: Array<{
              inlineData?: { mimeType?: string; data?: string };
            }>;
          };
        }>;
      };

      const respParts = data?.candidates?.[0]?.content?.parts || [];
      for (const part of respParts) {
        if (part.inlineData?.data) {
          return {
            imageUrl: base64ToDataUrl(
              part.inlineData.data,
              part.inlineData.mimeType || "image/png"
            ),
            provider: model.label,
            prompt: rawPrompt,
            enhancedPrompt,
          };
        }
      }
    } catch (err) {
      console.warn(`Nano Banana (${model.id}) error:`, err);
    }
  }

  // Imagen 4 / Imagen 3 fallback on Gemini API key (text-to-image only)
  if (!refParts) {
    for (const imagenModel of ["imagen-4.0-generate-001", "imagen-3.0-generate-002"]) {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 30_000);

        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${imagenModel}:predict?key=${encodeURIComponent(GEMINI_API_KEY)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              instances: [{ prompt: enhancedPrompt }],
              parameters: { sampleCount: 1, aspectRatio },
            }),
            signal: controller.signal,
          }
        );

        clearTimeout(timeout);
        if (!res.ok) continue;

        const data = (await res.json()) as {
          predictions?: Array<{ bytesBase64Encoded?: string; mimeType?: string }>;
        };
        const pred = data?.predictions?.[0];
        if (pred?.bytesBase64Encoded) {
          return {
            imageUrl: base64ToDataUrl(
              pred.bytesBase64Encoded,
              pred.mimeType || "image/png"
            ),
            provider: imagenModel === "imagen-4.0-generate-001" ? "Imagen 4" : "Imagen 3",
            prompt: rawPrompt,
            enhancedPrompt,
          };
        }
      } catch (err) {
        console.warn(`Gemini ${imagenModel} error:`, err);
      }
    }
  }

  return null;
}

async function generateViaCloudflareFlux(
  enhancedPrompt: string,
  aspectRatio: ImageAspectRatio,
  rawPrompt: string
): Promise<GeneratedImageResult | null> {
  if (!hasValidCloudflare()) return null;
  const dims = aspectToDimensions(aspectRatio);

  const fluxModels = [
    { id: "@cf/black-forest-labs/flux-2-klein-9b", label: "Cloudflare FLUX.2" },
    { id: "@cf/black-forest-labs/flux-1-schnell", label: "Cloudflare FLUX.1 Schnell" },
  ];

  for (const model of fluxModels) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 30_000);

      const res = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/ai/run/${model.id}`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${CLOUDFLARE_API_TOKEN}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            prompt: enhancedPrompt,
            width: dims.width,
            height: dims.height,
            num_steps: 4,
          }),
          signal: controller.signal,
        }
      );

      clearTimeout(timeout);
      if (!res.ok) continue;

      const contentType = res.headers.get("content-type") || "";
      if (contentType.includes("application/json")) {
        const data = (await res.json()) as { result?: { image?: string } };
        const b64 = data?.result?.image;
        if (b64 && typeof b64 === "string") {
          return {
            imageUrl: base64ToDataUrl(b64, "image/jpeg"),
            provider: model.label,
            prompt: rawPrompt,
            enhancedPrompt,
          };
        }
      } else {
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length > 500) {
          return {
            imageUrl: base64ToDataUrl(buf.toString("base64"), "image/jpeg"),
            provider: model.label,
            prompt: rawPrompt,
            enhancedPrompt,
          };
        }
      }
    } catch (err) {
      console.warn(`Cloudflare image (${model.id}) failed:`, err);
    }
  }

  return null;
}

async function generateViaPollinationsHD(
  enhancedPrompt: string,
  aspectRatio: ImageAspectRatio,
  rawPrompt: string
): Promise<GeneratedImageResult | null> {
  try {
    const dims = aspectToDimensions(aspectRatio);
    const seed = Math.floor(Math.random() * 1_000_000);
    const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(enhancedPrompt)}?width=${dims.width}&height=${dims.height}&nologo=true&model=flux&seed=${seed}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30_000);

    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);

    const contentType = (res.headers.get("content-type") || "").toLowerCase();
    if (!res.ok || !contentType.startsWith("image/")) {
      return null;
    }

    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 1000) return null;

    return {
      imageUrl: base64ToDataUrl(buf.toString("base64"), contentType.split(";")[0]),
      provider: "FLUX Studio HD",
      prompt: rawPrompt,
      enhancedPrompt,
    };
  } catch (err) {
    console.warn("Pollinations HD generation failed:", err);
    return null;
  }
}

async function generateViaSvgDiagramFallback(
  rawPrompt: string,
  aspectRatio: ImageAspectRatio
): Promise<GeneratedImageResult | null> {
  try {
    const viewBox =
      aspectRatio === "1:1"
        ? "0 0 800 800"
        : aspectRatio === "3:4"
        ? "0 0 600 800"
        : "0 0 960 540";

    const svgPrompt = `Create a crisp, publication-grade technical diagram or vector illustration SVG for: "${rawPrompt}".
Requirements:
- Return ONLY a single complete <svg viewBox="${viewBox}" xmlns="http://www.w3.org/2000/svg">...</svg> with zero markdown fences.
- Use a dark slate/indigo/emerald modern architectural palette with subtle card shadows (<defs><linearGradient>), clear arrows, rounded containers, and legible sans-serif labels (font-family="system-ui, sans-serif").
- Keep all elements comfortably padded inside ${viewBox} with clean spacing and zero overlapping text.`;

    const raw = await generateAIResponse(
      svgPrompt,
      "You are a Staff Systems Architect creating clean SVG technical diagrams. Output ONLY valid raw <svg>...</svg> markup with zero scripts."
    );
    const safeSvg = sanitizeSvgMarkup(raw);
    if (!safeSvg) return null;

    const b64 = Buffer.from(safeSvg, "utf-8").toString("base64");
    return {
      imageUrl: `data:image/svg+xml;base64,${b64}`,
      provider: "Vector SVG Studio",
      prompt: rawPrompt,
      enhancedPrompt: rawPrompt,
    };
  } catch (err) {
    console.warn("SVG diagram generation failed:", err);
    return null;
  }
}

/**
 * Generates an enhanced visual image using Nano Banana (Gemini Image), Cloudflare FLUX,
 * HD FLUX Studio, or crisp legible Vector SVG diagrams for architecture/flowchart prompts.
 */
export async function generateCopilotImage(
  rawPrompt: string,
  options: ImageGenerationOptions = {}
): Promise<GeneratedImageResult | null> {
  const prompt = rawPrompt.trim().slice(0, 800);
  if (!prompt) return null;

  const style: ImageStylePreset = options.style ?? "auto";
  const aspectRatio: ImageAspectRatio = options.aspectRatio ?? "16:9";

  const enhancedPrompt = await enhanceVisualPrompt(prompt, style);

  // 1. Always try Google Nano Banana / Gemini Image first (supports text-to-image + image-to-image edit)
  const nanoBanana = await generateViaNanoBanana(
    enhancedPrompt,
    aspectRatio,
    prompt,
    options.referenceImage
  );
  if (nanoBanana) return nanoBanana;

  // For explicit technical diagrams, crisp Vector SVG guarantees readable text when Nano Banana is unavailable
  if (style === "diagram") {
    const svgDiagram = await generateViaSvgDiagramFallback(prompt, aspectRatio);
    if (svgDiagram) return svgDiagram;
  }

  // 2. Try Cloudflare Workers AI FLUX.2 / FLUX.1 Schnell (0-watermark when Workers AI token is active)
  const cfFlux = await generateViaCloudflareFlux(enhancedPrompt, aspectRatio, prompt);
  if (cfFlux) return cfFlux;

  // 3. Free HD FLUX fallback with enhanced art direction
  const hdFlux = await generateViaPollinationsHD(enhancedPrompt, aspectRatio, prompt);
  if (hdFlux) return hdFlux;

  // 4. Final Vector SVG fallback
  return generateViaSvgDiagramFallback(prompt, aspectRatio);
}
