import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { chatWithOllama, generateAIResponse } from "@/lib/gemini";
import { buildStudentContext } from "@/lib/student-context";
import { checkRateLimit, rateLimitErrorResponse } from "@/lib/rate-limit";

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rate = checkRateLimit(`interview:${session.user.id}`, 30, 60_000);
    if (!rate.allowed) {
      return rateLimitErrorResponse(
        rate.retryAfterSec,
        `Interview rate limit exceeded (max 30 turns/min). Retry in ${rate.retryAfterSec}s.`
      );
    }

    const { message, history, type, targetRole, barLevel, needHint } = await req.json();
    const studentContext = await buildStudentContext(session.user.id);

    const rawHistory: Array<{ role: string; content: string }> = Array.isArray(history)
      ? history
      : [];

    const normalizedHistory: Array<{ role: "user" | "assistant"; content: string }> =
      rawHistory.map((m) => ({
        role:
          m.role === "assistant" || m.role === "ai" || m.role === "interviewer"
            ? ("assistant" as const)
            : ("user" as const),
        content: String(m.content || ""),
      }));

    if (needHint) {
      const hintPrompt = `You are a Staff Engineer mentoring a candidate during a ${type || "Technical"} mock interview${targetRole ? ` for "${targetRole}"` : ""}.
The candidate asked for a quick hint on the interviewer's last question without wanting the full answer spoiled.
Give 2 short bullet points: (1) the key framework/concept to anchor on (e.g., STAR Structure or Hash Map/Two-Pointer/Trade-off), and (2) one guiding sub-question they should answer first. Keep it under 60 words.`;

      const hintText =
        (await chatWithOllama(normalizedHistory.slice(-4), hintPrompt)) ||
        (await generateAIResponse(
          normalizedHistory.slice(-2).map((m) => `${m.role}: ${m.content}`).join("\n"),
          hintPrompt
        ));

      return NextResponse.json({
        message: `**Interviewer Hint:**\n${hintText.trim()}`,
        isHint: true,
      });
    }

    const trimmedMsg = String(message || "").trim();
    const lastInHistory = normalizedHistory[normalizedHistory.length - 1];
    const chatMessages =
      lastInHistory &&
      lastInHistory.role === "user" &&
      lastInHistory.content.trim() === trimmedMsg
        ? normalizedHistory
        : [...normalizedHistory, { role: "user" as const, content: trimmedMsg }];

    const roundNumber = Math.max(
      1,
      chatMessages.filter((m) => m.role === "user").length + 1
    );

    let stageGuidance = "Warm-up & fundamentals: verify clarity of thought and core baseline.";
    if (roundNumber === 3 || roundNumber === 4) {
      stageGuidance =
        "Core technical/behavioral depth: probe edge cases, time/space trade-offs, failure modes, or concrete STAR actions.";
    } else if (roundNumber >= 5) {
      stageGuidance =
        "Final deep-dive & scalability wrap-up: challenge assumptions, concurrency/scale limits, or quantified outcomes, and invite the candidate to click 'End Interview' after answering if they feel ready.";
    }

    const barLine = barLevel ? `Evaluation Bar: ${String(barLevel).toUpperCase()}` : "";
    const roleLine = targetRole ? `Target Role: ${String(targetRole).trim()}` : "";

    const systemPrompt = `You are a Staff Engineer conducting a realistic ${type || "Technical"} campus placement interview (currently Round ${roundNumber} of 5).
${roleLine}
${barLine}
Stage Objective: ${stageGuidance}

Instructions:
1. Give 1-2 crisp sentences of realistic feedback on the candidate's latest answer—if the answer is vague, short, or misses key trade-offs/metrics, politely call out what was missing and probe deeper before moving on.
2. Ask ONE focused next follow-up or progression question (never ask multiple unrelated questions at once).
3. Keep the total response concise, direct, and realistic—no generic cheerleading.${studentContext.promptBlock}`;

    const aiResponse =
      (await chatWithOllama(chatMessages, systemPrompt)) ||
      (await generateAIResponse(
        `${chatMessages
          .slice(-6)
          .map((m) => `${m.role === "assistant" ? "Interviewer" : "Candidate"}: ${m.content}`)
          .join("\n")}\nInterviewer:`,
        systemPrompt
      ));

    return NextResponse.json({
      message: aiResponse.trim(),
      round: roundNumber,
    });
  } catch (error) {
    console.error("Error continuing interview chat:", error);
    return NextResponse.json(
      { error: "Failed to process interview response" },
      { status: 500 }
    );
  }
}
