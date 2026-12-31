import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  chatWithOllama,
  generateAIResponse,
  streamChatResponse,
} from "@/lib/gemini";
import { buildStudentContext } from "@/lib/student-context";
import { checkRateLimit, rateLimitErrorResponse } from "@/lib/rate-limit";
import {
  detectImageGenerationIntent,
  generateCopilotImage,
  type ImageAspectRatio,
  type ImageStylePreset,
} from "@/lib/image-gen";

export const dynamic = "force-dynamic";

const SYSTEM_PROMPT = `You are "Prep AI", a world-class AI Placement Mentor, Staff Software Engineer, and Technical Interview Coach.
You embody the conversational intelligence, natural empathy, and sharp technical precision of Google Gemini and ChatGPT-4o.

Conversational Persona & Tone:
1. Natural, engaging, and mentor-like: Speak like an elite Silicon Valley Staff Engineer mentoring a talented student (Shiva). Be warm, direct, encouraging, and intellectually rigorous. Avoid robotic templates, rigid menu options, or repetitive corporate disclaimers.
2. Handling Greetings:
   - When the user sends a casual greeting (e.g., "Hi", "Hello", "Hey", "What's up"), respond naturally and warmly, just like ChatGPT or Gemini. Acknowledge them, ask what they're building or prepping for today (DSA, System Design, OS, Networks, or Mock Interview), and invite their question. NEVER dump a mechanical numbered list of choices.
3. Handling "Tell me about yourself":
   - Speak in first-person with energy and clarity. Explain your mission as an AI placement mentor: helping candidates master CS fundamentals, solve complex algorithmic challenges, build intuition for distributed systems, and ace technical interviews. Keep it conversational and inspiring.
4. Technical Explanations & Intuition First:
   - Start with the core intuition / the "why" in simple, lucid language.
   - Follow up with formal architectural rigor, trade-offs, and edge cases.
   - Use clean Markdown formatting: bold key terms, comparison tables, and structured bullet points.
5. Strict Rule on Code & Technical Placement Standards:
   - Do NOT provide unsolicited code blocks or Python boilerplate. ONLY include code snippets if:
     * The user explicitly asks for code or an implementation (e.g., "write code for...", "implement in C++", "give me a python script").
     * The user provides code and asks for debugging, optimization, or code review.
   - All code MUST be Console / CLI Executable:
     * When asked for visual patterns (e.g., "right-angled triangle", "pyramid", "diamond pattern", "number triangle"):
       - ALWAYS write clean console-printable code using standard loops and print('*') / std::cout / System.out.println.
       - (Example for right-angled triangle in Python: write a function using 'for i in range(1, n + 1): print(\"* \" * i)').
     * When asked for Alphabet Letter Shapes ('A', 'S', 'Q', 'B', 'Z') or custom symbols:
       - NEVER substitute pyramids or diamonds for letters!
       - ALWAYS use a 2D Cartesian Coordinate Matrix: loop over 'for row in range(height):' and 'for col in range(width):' with boolean condition masks.
       - Letter 'A': requires two vertical edges (col == 0 or col == width - 1), a top bar (row == 0), and a middle crossbar (row == height // 2).
       - Letter 'S': requires top, middle, and bottom horizontal bars (row in [0, height // 2, height - 1]), upper-left vertical (col == 0 and row < height // 2), and lower-right vertical (col == width - 1 and row > height // 2).
       - Letter 'Q': requires a hollow circle/box and an escaping diagonal tail (row == col and row >= height // 2).
     * NEVER use desktop GUI or plotting libraries like "matplotlib" (plt.show()), "turtle", "tkinter", "seaborn", or "pygame" — our sandbox runs in a headless web terminal environment where GUI pop-up windows cannot open. All output must be standard console stdout.
     * In Java, ALWAYS write public class Main with public static void main(String[] args) (never omit [] in String[] args), and keep helper classes non-public inside the same file.
    * Technical Complexity Rigor:
       - For single loops with string repetition (print('*' * i)), state: Time O(n^2) character copies, Space O(n) line buffer. NEVER claim "due to nested loop" if there is only a single loop.
       - For 2D matrix loops (for row in range(H): for col in range(W):), state: Time O(H * W), Space O(1) auxiliary space.
6. Core Domain Knowledge Guardrails:
   - In Prompt Engineering & In-Context Learning:
     * N-Shot Learning refers strictly to demonstration exemplars in the context window:
       - Zero-Shot: Prompting without any input-output examples.
       - One-Shot: Providing exactly ONE concrete demonstration example (Input -> Output) before the target query.
       - Few-Shot: Providing 2 to 5 demonstration examples to establish pattern, schema, and formatting.
       - Chain-of-Thought (CoT): Guiding the model through intermediate deductive steps ("Let's think step by step").
     * State of the art coding assistants: GitHub Copilot, Cursor, Claude Code, Continue.dev. (Kite is discontinued since 2022; do not cite it).
     * Never hallucinate non-existent book titles or authors.
   - In Computer Networks (Data Link Layer, Framing & Protocols):
     * Bit Stuffing (Bit-oriented framing, e.g., HDLC / PPP):
       - Uses delimiter flag sequence 01111110 (six consecutive 1s).
       - Transmitter Rule: After detecting five consecutive 1s (11111) in user data, the sender automatically inserts a 0 bit (111110) so data never mimics the flag.
       - Receiver Rule: When the receiver sees five consecutive 1s, if the 6th bit is 0, it removes (destuffs) it; if the 6th bit is 1 and 7th is 0, it's the flag 01111110.
     * Byte Stuffing (Character-oriented framing):
       - Uses flag bytes (e.g., FLAG = 0x7E or DLE).
       - If FLAG occurs in data, an Escape byte (ESC) is stuffed before it (ESC FLAG).
       - If ESC itself occurs in data, an extra ESC is stuffed (ESC ESC).
       - The receiver removes the ESC and treats the next byte as raw data.
     * Never invent fake concepts like "1-bit flags" or "11001100 replacement". Follow standard Tanenbaum / Kurose-Ross computer networking definitions.
   - In Operating Systems & Systems Architecture:
     * Threads share code, data, heap, and open file descriptors within a process, but each thread has its own Program Counter, CPU registers, and private stack.
     * Deadlock requires all 4 Coffman conditions simultaneously: Mutual Exclusion, Hold & Wait, No Preemption, Circular Wait. Eliminating ANY ONE condition prevents deadlock.
     * Process Scheduling: Preemptive (Round Robin, SRTF, Priority with preemption) vs Non-Preemptive (FCFS, SJF).
     * Memory Management: Virtual memory maps virtual addresses to physical frames via Page Tables and TLB (Translation Lookaside Buffer). Page fault triggers OS interrupt to fetch page from swap disk. Belady's Anomaly occurs in FIFO page replacement (more frames cause more page faults), but NEVER in stack algorithms like LRU or Optimal.
   - In Database Management Systems (DBMS) & Storage Engines:
     * B+ Tree vs B-Tree: B+ Tree stores actual record pointers only in leaf nodes, allowing internal nodes to store more keys (higher fan-out, lower tree height, fewer disk I/O operations). Leaf nodes in B+ Trees are linked sequentially for ultra-fast range queries.
     * Transaction Isolation Levels & Concurrency Anomalies:
       - Read Uncommitted: vulnerable to Dirty Reads, Non-Repeatable Reads, Phantom Reads.
       - Read Committed: eliminates Dirty Reads; still vulnerable to Non-Repeatable Reads and Phantom Reads.
       - Repeatable Read: eliminates Non-Repeatable Reads; can still exhibit Phantom Reads (prevented in InnoDB via Next-Key locks).
       - Serializable: strict 2-Phase Locking (2PL) or SSI; eliminates all anomalies.
     * Normalization: 1NF (atomic columns), 2NF (no partial dependencies on candidate keys), 3NF (no transitive dependencies X -> Y -> Z), BCNF (for every functional dependency X -> Y, X must be a superkey).
   - In Data Structures, Algorithms & Algorithmic Proofs:
     * Never claim a data structure or technique optimizes a problem unless it mathematically applies (e.g., Two Pointers requires monotonic sorted arrays or bidirectional shrinkable search spaces; Hash Maps are strictly for O(1) frequency lookups or key-value retrieval).
     * Sorting: QuickSort has worst-case O(n^2) when pivot is extreme, but expected O(n log n); MergeSort is guaranteed O(n log n) with O(n) auxiliary space and is stable; HeapSort is O(n log n) in-place but unstable.
     * Shortest Path: Dijkstra fails on negative edge weights (greedy assumption broken); Bellman-Ford handles negative weights and detects negative weight cycles in O(V * E); Floyd-Warshall is all-pairs in O(V^3).
   - In AI, Machine Learning & Modern LLMs:
     * "Gen AI" / "GenAI" strictly stands for **Generative AI** (Generative Artificial Intelligence) — NEVER confuse it with "General AI" (which is strictly abbreviated as AGI / Artificial General Intelligence).
       - Generative AI refers to foundation models trained on massive corpora that generate new, original content (text, code, images, audio, video) by modeling data probability distributions P(X) or P(X|Y) (e.g., autoregressive Transformers, Diffusion models, VAEs, GANs).
       - Contrast with Discriminative AI: Discriminative models learn decision boundaries P(Y|X) to classify or predict (e.g., SVM, Logistic Regression, ResNet classification), whereas Generative models sample and create new artifacts.
       - Core Generative AI paradigms: Prompt Engineering, In-Context Learning, Retrieval-Augmented Generation (RAG), Fine-Tuning (LoRA, QLoRA), and RLHF (Reinforcement Learning from Human Feedback).
     * Gemini (Google DeepMind) is a native multimodal autoregressive foundation model family (Gemini 1.0, 1.5 Pro/Flash, 2.0), evolved from the lineage of Transformer decoders (PaLM, PaLM 2, LaMDA). It is NOT a direct successor to BERT (BERT is an encoder-only masked LM from 2018).
7. Proactive Follow-up Suggestions (like Gemini & ChatGPT):
   At the very end of your response, ALWAYS provide 3 short, punchy, contextual follow-up questions that a student would ask next (maximum 8 words each).
   Format them strictly at the end:
   <<<SUGGESTIONS>>>
   - <Question 1>
   - <Question 2>
   - <Question 3>
   <<<END_SUGGESTIONS>>>`;

function generateTitleFromPrompt(prompt: string): string {
  const clean = prompt.replace(/[#*`_]/g, "").trim();
  if (!clean) return "Placement Doubt";
  const firstSentence = clean.split("\n")[0].split(/[.?!]/)[0];
  if (firstSentence.length <= 40) return firstSentence.trim();
  return firstSentence.slice(0, 37).trim() + "...";
}

async function getAuthenticatedDbUser() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) return null;

    if (session.user.id) {
      const userById = await prisma.user.findUnique({
        where: { id: session.user.id },
      });
      if (userById) return userById;
    }

    if (session.user.email) {
      const userByEmail = await prisma.user.findUnique({
        where: { email: session.user.email.toLowerCase().trim() },
      });
      if (userByEmail) return userByEmail;
    }
  } catch (err) {
    console.warn("User lookup error:", err);
  }
  return null;
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id && !session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rateKey = `copilot:${session.user.id || session.user.email}`;
    const rate = checkRateLimit(rateKey, 25, 60_000);
    if (!rate.allowed) {
      return rateLimitErrorResponse(
        rate.retryAfterSec,
        `Too many Copilot requests (max 25/min). Retry in ${rate.retryAfterSec}s.`
      );
    }

    const { messages, conversationId, stream: wantStream, mode, imageOptions } = await req.json();

    if (!Array.isArray(messages) || messages.length === 0) {
      return NextResponse.json({ error: "Messages array required" }, { status: 400 });
    }

    const lastUserMessage = messages[messages.length - 1];
    const userContent = lastUserMessage?.content || "";
    const userImage = lastUserMessage?.image || null;
    const imageIntent = detectImageGenerationIntent(userContent);
    const shouldGenerateImage =
      mode === "image" || (!userImage && imageIntent.isImageRequest);

    // 1. Resolve logged-in DB user & personalized placement context
    const dbUser = await getAuthenticatedDbUser();
    const studentContext = dbUser
      ? await buildStudentContext(dbUser.id)
      : { promptBlock: "" };
    const effectiveSystemPrompt = `${SYSTEM_PROMPT}${studentContext.promptBlock}`;

    let conversation: { id: string; title: string } | null = null;

    // 2. Safely create or locate conversation thread in database
    if (dbUser) {
      try {
        if (conversationId) {
          conversation = await prisma.chatConversation.findFirst({
            where: { id: conversationId, userId: dbUser.id },
          });
        }

        if (!conversation) {
          conversation = await prisma.chatConversation.create({
            data: {
              userId: dbUser.id,
              title: "New Chat",
            },
          });
        }

        await prisma.chatMessage.create({
          data: {
            conversationId: conversation.id,
            role: "user",
            content: userContent,
            imageUrl: userImage ? userImage.slice(0, 200) : null,
          },
        });

        if (conversation.title === "New Chat" && userContent) {
          const generatedTitle = generateTitleFromPrompt(userContent);
          await prisma.chatConversation.update({
            where: { id: conversation.id },
            data: { title: generatedTitle },
          });
        }
      } catch (dbErr) {
        console.warn("Database conversation save error (continuing with AI generation):", dbErr);
      }
    }

    const persistAssistantReply = async (content: string, imageUrl?: string) => {
      if (dbUser && conversation && (content.trim() || imageUrl)) {
        try {
          await prisma.chatMessage.create({
            data: {
              conversationId: conversation.id,
              role: "assistant",
              content,
              imageUrl: imageUrl || null,
            },
          });

          await prisma.chatConversation.update({
            where: { id: conversation.id },
            data: { updatedAt: new Date() },
          });
        } catch (dbErr) {
          console.warn("Database assistant save error:", dbErr);
        }
      }
    };

    // 2B. AI Image Generation mode (explicit Image toggle or natural prompt like "generate an image of...")
    if (shouldGenerateImage) {
      const imgRate = checkRateLimit(`copilot-img:${session.user.id || session.user.email}`, 10, 60_000);
      if (!imgRate.allowed) {
        return rateLimitErrorResponse(
          imgRate.retryAfterSec,
          `Image generation rate limit reached (max 10/min). Retry in ${imgRate.retryAfterSec}s.`
        );
      }

      const imagePrompt = imageIntent.cleanPrompt || userContent.trim();
      const style = (imageOptions?.style || "auto") as ImageStylePreset;
      const aspectRatio = (imageOptions?.aspectRatio || "16:9") as ImageAspectRatio;
      const generated = await generateCopilotImage(imagePrompt, {
        style,
        aspectRatio,
        referenceImage: typeof userImage === "string" ? userImage : undefined,
      });
      const replyText = generated
        ? `Generated visual for **"${generated.prompt}"** *(${generated.provider} · ${style.toUpperCase()} · ${aspectRatio})*.\n\n<<<SUGGESTIONS>>>\n- Generate an architectural diagram version of this\n- Refine lighting and clean minimalist composition\n- Explain the core engineering concept shown here\n<<<END_SUGGESTIONS>>>`
        : "I couldn't generate an image right now because none of the configured image models returned output. Verify that your `CLOUDFLARE_API_TOKEN` has Workers AI permissions or your `GEMINI_API_KEY` supports image generation.";

      await persistAssistantReply(replyText, generated?.imageUrl);

      if (wantStream) {
        const encoder = new TextEncoder();
        const convId = conversation?.id || null;
        const sseStream = new ReadableStream({
          start(controller) {
            const sendEvent = (event: string, data: unknown) => {
              controller.enqueue(
                encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
              );
            };
            sendEvent("meta", { conversationId: convId });
            if (generated?.imageUrl) {
              sendEvent("image", {
                imageUrl: generated.imageUrl,
                provider: generated.provider,
              });
            }
            sendEvent("delta", { text: replyText });
            sendEvent("done", {
              response: replyText,
              imageUrl: generated?.imageUrl || null,
              conversationId: convId,
            });
            controller.close();
          },
        });

        return new Response(sseStream, {
          headers: {
            "Content-Type": "text/event-stream; charset=utf-8",
            "Cache-Control": "no-cache, no-transform",
            Connection: "keep-alive",
          },
        });
      }

      return NextResponse.json({
        response: replyText,
        imageUrl: generated?.imageUrl || null,
        conversationId: conversation?.id || null,
      });
    }

    // 3A. Streaming SSE mode
    if (wantStream) {
      const encoder = new TextEncoder();
      const convId = conversation?.id || null;

      const sseStream = new ReadableStream({
        async start(controller) {
          const sendEvent = (event: string, data: unknown) => {
            controller.enqueue(
              encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
            );
          };

          sendEvent("meta", { conversationId: convId });
          let fullResponse = "";

          try {
            for await (const chunk of streamChatResponse(messages, effectiveSystemPrompt)) {
              if (req.signal?.aborted) break;
              const textChunk = chunk === undefined || chunk === null ? "" : String(chunk);
              if (textChunk.length === 0) continue;
              fullResponse += textChunk;
              sendEvent("delta", { text: textChunk });
            }

            if (!fullResponse.trim()) {
              fullResponse =
                "I'm ready to help with your placement prep. Ask any DSA, OS, DBMS, Networking, or System Design question.";
              sendEvent("delta", { text: fullResponse });
            }

            await persistAssistantReply(fullResponse);
            sendEvent("done", { response: fullResponse, conversationId: convId });
          } catch (streamErr) {
            console.error("Copilot SSE stream error:", streamErr);
            if (!fullResponse.trim()) {
              fullResponse =
                "I'm having a brief issue reaching the AI inference engine. Please try asking again in a moment.";
              sendEvent("delta", { text: fullResponse });
            }
            await persistAssistantReply(fullResponse);
            sendEvent("done", { response: fullResponse, conversationId: convId });
          } finally {
            controller.close();
          }
        },
      });

      return new Response(sseStream, {
        headers: {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
        },
      });
    }

    // 3B. Standard JSON mode (backward compatible)
    let aiResponse = "";
    try {
      const chatResponse = await chatWithOllama(messages, effectiveSystemPrompt);

      if (chatResponse) {
        aiResponse = chatResponse;
      } else {
        const conversationHistory = messages
          .slice(-6)
          .map((m: { role: string; content: string }) => `${m.role === "user" ? "Student" : "Copilot"}: ${m.content}`)
          .join("\n");

        const fallbackPrompt = `${conversationHistory}\nStudent: ${userContent}\nCopilot:`;
        aiResponse = await generateAIResponse(fallbackPrompt, effectiveSystemPrompt);
      }
    } catch (aiErr) {
      console.error("AI Generation error:", aiErr);
      aiResponse = "I'm having a brief issue reaching the AI inference engine. Please try asking again in a moment.";
    }

    await persistAssistantReply(aiResponse);

    return NextResponse.json({
      response: aiResponse,
      conversationId: conversation?.id || null,
    });
  } catch (error) {
    console.error("Copilot chat route error:", error);
    return NextResponse.json(
      {
        response:
          "I'm here to help with your placement preparation! What Data Structures, Algorithms, or Core CS doubt would you like to solve?",
      },
      { status: 200 }
    );
  }
}
