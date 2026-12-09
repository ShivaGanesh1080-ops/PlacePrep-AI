import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { chatWithOllama, generateAIResponse } from "@/lib/gemini";
import { buildStudentContext } from "@/lib/student-context";

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { type, targetRole, companyName } = await req.json();
    const studentContext = await buildStudentContext(session.user.id);

    const roleTarget =
      (typeof targetRole === "string" && targetRole.trim()) ||
      studentContext.targetRole ||
      "Software Development Engineer (SDE-1)";
    const companyLine =
      typeof companyName === "string" && companyName.trim()
        ? `Target Company Context: ${companyName.trim()}`
        : "";

    const systemPrompt = `You are a Staff Engineer and placement interviewer at a premier technology company conducting a ${type || "Technical"} interview for a "${roleTarget}" candidate.
${companyLine}
Start with a brief 1-sentence greeting and ask ONE sharp, realistic opening question tailored to the interview type (${type || "Technical"}) and the candidate's background when relevant.
Do NOT answer the question yourself and do NOT dump multiple questions.${studentContext.promptBlock}`;

    const starterUserMsg = `Begin the ${type || "Technical"} mock interview now.`;
    const aiResponse =
      (await chatWithOllama([{ role: "user", content: starterUserMsg }], systemPrompt)) ||
      (await generateAIResponse(starterUserMsg, systemPrompt));

    return NextResponse.json({
      message: aiResponse.trim(),
      type: type || "Technical",
      targetRole: roleTarget,
    });
  } catch (error) {
    console.error("Error starting interview:", error);
    return NextResponse.json({ error: "Failed to start interview" }, { status: 500 });
  }
}
