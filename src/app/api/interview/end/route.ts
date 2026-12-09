import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { generateStructuredJSON } from "@/lib/gemini";
import { buildStudentContext } from "@/lib/student-context";

const InterviewEvaluationSchema = z.object({
  score: z.number().min(0).max(100),
  starBreakdown: z.object({
    situation: z.number().min(1).max(10),
    task: z.number().min(1).max(10),
    action: z.number().min(1).max(10),
    result: z.number().min(1).max(10),
  }),
  feedback: z.string().min(10),
  strengths: z.array(z.string()).min(1).max(6),
  improvements: z.array(z.string()).min(1).max(6),
  nextPracticeTopic: z.string().optional(),
});

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { transcript, type, targetRole } = await req.json();
    const studentContext = await buildStudentContext(session.user.id);

    const transcriptText = Array.isArray(transcript)
      ? transcript
          .map(
            (m: { role: string; content: string }) =>
              `${m.role === "ai" || m.role === "interviewer" ? "Interviewer" : "Candidate"}: ${m.content}`
          )
          .join("\n\n")
      : String(transcript);

    const prompt = `Evaluate this ${type || "Technical"} placement mock interview transcript${targetRole ? ` for target role "${targetRole}"` : ""}.

TRANSCRIPT:
"""
${transcriptText.slice(0, 7000)}
"""
${studentContext.promptBlock}

Score honestly based ONLY on evidence present in the candidate's actual answers (do not inflate scores if answers were brief or skipped technical trade-offs/metrics).
Return ONLY raw JSON matching this exact schema:
{
  "score": 82,
  "starBreakdown": {
    "situation": 8,
    "task": 8,
    "action": 9,
    "result": 7
  },
  "feedback": "2-3 sentence honest summary referencing specific answers, clarity, and technical/behavioral gaps.",
  "strengths": ["Specific strength observed in transcript"],
  "improvements": ["Concrete actionable improvement tied to what was missing"],
  "nextPracticeTopic": "Targeted topic to practice next in Prep AI Copilot"
}`;

    const structured = await generateStructuredJSON(
      prompt,
      InterviewEvaluationSchema,
      "You are an executive technical hiring bar-raiser. Output strictly valid JSON only."
    );

    const candidateTurns = Array.isArray(transcript)
      ? transcript.filter((m: { role: string }) => m.role !== "ai" && m.role !== "interviewer").length
      : 1;

    const parsedData = structured?.data ?? {
      score: candidateTurns >= 3 ? 74 : 62,
      starBreakdown: {
        situation: 7,
        task: 7,
        action: 7,
        result: 6,
      },
      feedback:
        "Interview session recorded. Cloud AI evaluation was temporarily unavailable; review your answers for explicit STAR outcomes, complexity proofs, and concrete metrics.",
      strengths: [
        `Completed ${candidateTurns} response round(s) in the ${type || "Technical"} simulation`,
      ],
      improvements: [
        "Quantify outcomes (latency, throughput, or test coverage) in Result statements",
        "State explicit algorithmic or architectural trade-offs in Action steps",
      ],
      nextPracticeTopic: `${type || "Technical"} STAR & trade-off drill`,
    };

    const finalScore = Math.round(Math.min(Math.max(parsedData.score, 0), 100));

    const interviewRecord = await prisma.mockInterview.create({
      data: {
        userId: session.user.id,
        type: type || "Technical",
        transcript: JSON.stringify(transcript),
        feedback: JSON.stringify({ ...parsedData, score: finalScore }),
        score: finalScore,
      },
    });

    return NextResponse.json({
      id: interviewRecord.id,
      score: finalScore,
      starBreakdown: parsedData.starBreakdown,
      feedback: parsedData.feedback,
      strengths: parsedData.strengths,
      improvements: parsedData.improvements,
      nextPracticeTopic: parsedData.nextPracticeTopic,
    });
  } catch (error) {
    console.error("Error finalizing interview:", error);
    return NextResponse.json({ error: "Failed to evaluate interview" }, { status: 500 });
  }
}
