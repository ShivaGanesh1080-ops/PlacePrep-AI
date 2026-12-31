import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { parseQuestionIdsParam, shuffleArray } from "@/lib/test-utils";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const category = searchParams.get("category");
    const difficulty = searchParams.get("difficulty");
    const idsParam = parseQuestionIdsParam(searchParams.get("ids"));
    const requestedCount = Math.min(
      Math.max(Number(searchParams.get("count")) || 10, 3),
      20
    );

    const safeMap = (q: {
      id: string;
      text: string;
      optionA: string;
      optionB: string;
      optionC: string;
      optionD: string;
      category: string;
      difficulty: string;
    }) => ({
      id: q.id,
      text: q.text,
      optionA: q.optionA,
      optionB: q.optionB,
      optionC: q.optionC,
      optionD: q.optionD,
      category: q.category,
      difficulty: q.difficulty,
    });

    // If launching a newly synthesized custom test by exact question IDs, preserve that set
    if (idsParam.length > 0) {
      const exactQuestions = await prisma.question.findMany({
        where: { id: { in: idsParam } },
      });
      const ordered = idsParam
        .map((id) => exactQuestions.find((q) => q.id === id))
        .filter((q): q is NonNullable<typeof q> => Boolean(q));

      return NextResponse.json({
        questions: ordered.map(safeMap),
        total: ordered.length,
        category: category ? category.toUpperCase() : "CUSTOM",
      });
    }

    const whereClause: Record<string, string> = {};
    if (category) {
      whereClause.category = category.toUpperCase();
    }
    if (difficulty && difficulty.toUpperCase() !== "ALL") {
      whereClause.difficulty = difficulty.toUpperCase();
    }

    const questions = await prisma.question.findMany({
      where: whereClause,
      take: 60,
    });

    const selected = shuffleArray(questions).slice(0, requestedCount);

    return NextResponse.json({
      questions: selected.map(safeMap),
      total: questions.length,
      category: category ? category.toUpperCase() : "ALL",
    });
  } catch (error) {
    console.error("Error fetching test questions:", error);
    return NextResponse.json({ error: "Failed to load test questions" }, { status: 500 });
  }
}
