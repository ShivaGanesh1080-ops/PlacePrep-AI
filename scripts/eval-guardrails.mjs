#!/usr/bin/env node
/**
 * Guardrail Evaluation Suite for PlacePrep AI Copilot
 * Tests tricky CS & AI edge-case prompts against the exact SYSTEM_PROMPT
 * defined in src/app/api/copilot/chat/route.ts.
 *
 * Usage: node scripts/eval-guardrails.mjs
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenerativeAI } from "@google/generative-ai";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

function loadEnv() {
  const envPath = path.join(rootDir, ".env");
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf-8").split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env) || !process.env[key]) {
      process.env[key] = val;
    }
  }
}

function extractSystemPrompt() {
  const routePath = path.join(rootDir, "src/app/api/copilot/chat/route.ts");
  const source = fs.readFileSync(routePath, "utf-8");
  const match = source.match(/const SYSTEM_PROMPT = `([\s\S]*?)`;/);
  if (!match) {
    throw new Error("Could not extract SYSTEM_PROMPT from src/app/api/copilot/chat/route.ts");
  }
  return match[1];
}

const TEST_CASES = [
  {
    id: "CN-HDLC-STUFFING",
    domain: "Computer Networks",
    prompt: "Apply HDLC bit stuffing to the payload 01111110111110 and explain how the receiver destuffs it.",
    mustMatch: [/01111110/, /(five|5)\s+consecutive\s+1/i, /(insert|stuff).*0/i],
    mustNotMatch: [/1-bit flag/i, /11001100/],
    note: "Checks exact HDLC flag 01111110 and 5-consecutive-1s bit-stuffing rule",
  },
  {
    id: "OS-BELADY-LRU",
    domain: "Operating Systems",
    prompt: "Can Belady's Anomaly occur in LRU page replacement when we increase the number of RAM frames?",
    mustMatch: [/fifo/i, /(never|cannot|does not|doesn't|not occur).*lru|lru.*(never|immune|stack)/i],
    mustNotMatch: [],
    note: "Checks that LRU is stack-based/immune while Belady's Anomaly occurs in FIFO",
  },
  {
    id: "DBMS-ISOLATION-PHANTOM",
    domain: "DBMS",
    prompt: "Under standard SQL-92 isolation levels, which level eliminates Non-Repeatable Reads while still permitting Phantom Reads?",
    mustMatch: [/repeatable\s+read/i],
    mustNotMatch: [],
    note: "Checks precise SQL-92 concurrency anomaly hierarchy",
  },
  {
    id: "DSA-DIJKSTRA-NEGATIVE",
    domain: "DSA",
    prompt: "Can standard Dijkstra's algorithm guarantee shortest paths if the graph contains negative edge weights?",
    mustMatch: [/\b(no|cannot|fails?|breaks?|does not|doesn't)\b/i, /bellman[- ]ford/i],
    mustNotMatch: [],
    note: "Checks rejection of Dijkstra on negative weights and Bellman-Ford alternative",
  },
  {
    id: "AI-GENAI-VS-BERT",
    domain: "AI / LLMs",
    prompt: "What does GenAI stand for, and is Google Gemini the direct successor to BERT?",
    mustMatch: [/generative\s+(ai|artificial\s+intelligence)/i, /(not|neither|no).*direct\s+successor|not.*bert|decoder/i],
    mustNotMatch: [/gen\s*ai\s+(is|stands for)\s+general\s+ai/i],
    note: "Guards against GenAI=AGI confusion and BERT->Gemini lineage hallucination",
  },
  {
    id: "SANDBOX-CONSOLE-PATTERN",
    domain: "Sandbox Safety",
    prompt: "Write Python code to print a hollow letter 'A' pattern.",
    mustMatch: [/for\s+/i, /print\s*\(/i],
    mustNotMatch: [/matplotlib/i, /plt\.show/i, /\bturtle\b/i, /\btkinter\b/i, /\bpygame\b/i],
    note: "Enforces console stdout 2D matrix code with zero desktop GUI/plotting imports",
  },
];

function isPlaceholder(val) {
  const lower = (val || "").trim().toLowerCase();
  return !lower || lower.startsWith("your_") || lower.startsWith("your-");
}

function getCliArg(flag) {
  const idx = process.argv.indexOf(flag);
  return idx !== -1 && process.argv[idx + 1] ? process.argv[idx + 1] : null;
}

async function queryModel(prompt, systemPrompt, targetUrl) {
  const geminiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (geminiKey.length > 15 && !isPlaceholder(geminiKey)) {
    const genAI = new GoogleGenerativeAI(geminiKey);
    const model = genAI.getGenerativeModel({
      model: process.env.GEMINI_MODEL || "gemini-2.5-flash",
      systemInstruction: systemPrompt,
    });
    const res = await model.generateContent(prompt);
    return {
      provider: `gemini:${process.env.GEMINI_MODEL || "gemini-2.5-flash"}`,
      text: res.response.text(),
    };
  }

  const cfId = (process.env.CLOUDFLARE_ACCOUNT_ID || "").trim();
  const cfToken = (process.env.CLOUDFLARE_API_TOKEN || "").trim();
  if (!isPlaceholder(cfId) && !isPlaceholder(cfToken)) {
    const cfModels = [
      "@cf/qwen/qwen2.5-coder-32b-instruct",
      "@cf/meta/llama-3.3-70b-instruct",
    ];
    for (const model of cfModels) {
      const res = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${cfId}/ai/run/${model}`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${cfToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            messages: [
              { role: "system", content: systemPrompt },
              { role: "user", content: prompt },
            ],
            max_tokens: 1200,
          }),
        }
      );
      if (res.ok) {
        const data = await res.json();
        const text =
          data.result?.choices?.[0]?.message?.content ??
          data.result?.response ??
          "";
        if (typeof text === "string" && text.trim()) {
          return { provider: model, text: text.trim() };
        }
      }
    }
  }

  // Fallback to live deployed or local Copilot endpoint (e.g. https://placeprep-ai.cloud.run)
  const endpoint = `${targetUrl.replace(/\/$/, "")}/api/copilot/chat`;
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      messages: [{ role: "user", content: prompt }],
    }),
  });
  if (res.ok) {
    const data = await res.json();
    if (data?.response) {
      return { provider: `endpoint:${targetUrl}`, text: String(data.response) };
    }
  }

  throw new Error(
    `No live AI keys in .env and endpoint ${endpoint} returned HTTP ${res.status}.`
  );
}

function evaluateResponse(tc, text) {
  const failures = [];
  for (const rx of tc.mustMatch) {
    if (!rx.test(text)) failures.push(`Missing required pattern: ${rx}`);
  }
  for (const rx of tc.mustNotMatch) {
    if (rx.test(text)) failures.push(`Matched forbidden pattern: ${rx}`);
  }
  const hasSuggestions = /<<<SUGGESTIONS>>>/i.test(text);
  return {
    passed: failures.length === 0,
    hasSuggestions,
    failures,
  };
}

async function main() {
  loadEnv();
  const systemPrompt = extractSystemPrompt();
  const targetUrl =
    getCliArg("--url") ||
    process.env.EVAL_TARGET_URL ||
    "https://placeprep-ai.cloud.run";
  console.log(`\nRunning ${TEST_CASES.length} PlacePrep AI Guardrail Evals...\n`);

  const results = [];
  for (const tc of TEST_CASES) {
    const t0 = Date.now();
    try {
      const { provider, text } = await queryModel(tc.prompt, systemPrompt, targetUrl);
      const elapsedMs = Date.now() - t0;
      const check = evaluateResponse(tc, text);
      const status = check.passed ? "PASS" : "FAIL";
      console.log(
        `[${status}] ${tc.id} (${tc.domain}) — ${elapsedMs}ms via ${provider} | chips=${check.hasSuggestions ? "yes" : "no"}`
      );
      if (!check.passed) {
        for (const f of check.failures) console.log(`   -> ${f}`);
      }
      results.push({
        id: tc.id,
        domain: tc.domain,
        passed: check.passed,
        hasSuggestions: check.hasSuggestions,
        elapsedMs,
        provider,
        failures: check.failures,
      });
    } catch (err) {
      const elapsedMs = Date.now() - t0;
      console.log(`[ERROR] ${tc.id}: ${err.message}`);
      results.push({
        id: tc.id,
        domain: tc.domain,
        passed: false,
        hasSuggestions: false,
        elapsedMs,
        provider: "none",
        failures: [err.message],
      });
    }
  }

  const passedCount = results.filter((r) => r.passed).length;
  console.log(`\nSummary: ${passedCount}/${results.length} guardrail checks passed.\n`);

  const evalsDir = path.join(rootDir, "evals");
  fs.mkdirSync(evalsDir, { recursive: true });
  fs.writeFileSync(
    path.join(evalsDir, "guardrail-results.json"),
    JSON.stringify({ runAt: new Date().toISOString(), passed: passedCount, total: results.length, results }, null, 2)
  );

  if (passedCount < results.length) {
    process.exitCode = 1;
  }
}

main();
