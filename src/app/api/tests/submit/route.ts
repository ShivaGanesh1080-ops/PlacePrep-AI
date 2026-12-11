import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { evaluateTestAnswers } from "@/lib/test-scoring";

const SubmitTestSchema = z.object({
  category: z.string().trim().min(1).default("QUANTITATIVE"),
  timeTaken: z.number().finite().nonnegative().optional().default(0),
  answers: z
    .array(
      z.object({
        questionId: z.string().min(1),
        selected: z.string().nullable().optional().default(null),
      })
    )
    .min(1, "No answers provided"),
});

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json().catch(() => null);
    const parsed = SubmitTestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid submission payload" },
        { status: 400 }
      );
    }

    const { category, answers, timeTaken } = parsed.data;
    const questionIds = Array.from(new Set(answers.map((a) => a.questionId)));
    const questions = await prisma.question.findMany({
      where: { id: { in: questionIds } },
      select: { id: true, answer: true },
    });

    const { correctCount, totalCount, evaluatedAnswers } = evaluateTestAnswers(
      questions,
      answers
    );

    if (totalCount === 0) {
      return NextResponse.json({ error: "No valid answers provided" }, { status: 400 });
    }

    const attempt = await prisma.testAttempt.create({
      data: {
        userId: session.user.id,
        category: category.toUpperCase(),
        score: correctCount,
        total: totalCount,
        timeTaken: Math.round(timeTaken),
        answers: JSON.stringify(evaluatedAnswers),
      },
    });

    return NextResponse.json({
      attemptId: attempt.id,
      score: correctCount,
      total: totalCount,
    });
  } catch (error) {
    console.error("Error submitting test:", error);
    return NextResponse.json({ error: "Failed to submit test" }, { status: 500 });
  }
}
