import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { chatWithOllama, generateAIResponse } from "@/lib/gemini";
import { buildStudentContext } from "@/lib/student-context";

function describeBarLevel(barLevel?: string): string {
  switch ((barLevel || "").toUpperCase()) {
    case "PRODUCT":
      return "Product / FAANG Tier-1 bar (focus on edge cases, complexity proofs, distributed scalability, and measurable ownership impact)";
    case "STARTUP":
      return "Fast-paced Startup bar (focus on end-to-end execution, pragmatic architecture trade-offs, debugging velocity, and product sense)";
    case "CAMPUS":
    default:
      return "Standard Campus Placement Fresher bar (focus on clear fundamentals, structured reasoning, and clean communication)";
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { type, targetRole, companyName, barLevel } = await req.json();
    const studentContext = await buildStudentContext(session.user.id);

    const roleTarget =
      (typeof targetRole === "string" && targetRole.trim()) ||
      studentContext.targetRole ||
      "Software Development Engineer (SDE-1)";
    const companyLine =
      typeof companyName === "string" && companyName.trim()
        ? `Target Company Context: ${companyName.trim()}`
        : "";
    const barDescription = describeBarLevel(barLevel);

    const systemPrompt = `You are a Staff Engineer and placement interviewer at a premier technology company conducting a ${type || "Technical"} interview for a "${roleTarget}" candidate.
${companyLine}
Evaluation Bar: ${barDescription}
Start with a brief 1-sentence greeting and ask ONE sharp, realistic opening question tailored to the interview type (${type || "Technical"}), calibration bar, and the candidate's background when relevant.
Do NOT answer the question yourself and do NOT dump multiple questions.${studentContext.promptBlock}`;

    const starterUserMsg = `Begin the ${type || "Technical"} mock interview now.`;
    const aiResponse =
      (await chatWithOllama([{ role: "user", content: starterUserMsg }], systemPrompt)) ||
      (await generateAIResponse(starterUserMsg, systemPrompt));

    return NextResponse.json({
      message: aiResponse.trim(),
      type: type || "Technical",
      targetRole: roleTarget,
      barLevel: (barLevel || "CAMPUS").toUpperCase(),
    });
  } catch (error) {
    console.error("Error starting interview:", error);
    return NextResponse.json({ error: "Failed to start interview" }, { status: 500 });
  }
}
