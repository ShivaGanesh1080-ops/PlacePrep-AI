import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

interface StoredAnswer {
  questionId: string;
  selected: string;
  isCorrect: boolean;
}

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const attempts = await prisma.testAttempt.findMany({
      where: { userId: session.user.id },
      orderBy: { createdAt: "desc" },
    });

    const totalTests = attempts.length;
    const averageScore = totalTests > 0
      ? Math.round(
          (attempts.reduce((sum, a) => sum + (a.score / (a.total || 1)) * 100, 0) / totalTests)
        )
      : 0;

    const categoryStats: Record<string, { totalQuestions: number; bestScore: number | null }> = {
      QUANTITATIVE: { totalQuestions: 30, bestScore: null },
      VERBAL: { totalQuestions: 30, bestScore: null },
      LOGICAL: { totalQuestions: 30, bestScore: null },
      TECHNICAL: { totalQuestions: 30, bestScore: null },
    };

    attempts.forEach((att) => {
      const cat = att.category?.toUpperCase();
      if (categoryStats[cat]) {
        const pct = Math.round((att.score / (att.total || 1)) * 100);
        if (categoryStats[cat].bestScore === null || pct > categoryStats[cat].bestScore!) {
          categoryStats[cat].bestScore = pct;
        }
      }
    });

    let bestCatName: string | null = null;
    let highestBest = -1;
    Object.entries(categoryStats).forEach(([cat, data]) => {
      if (data.bestScore !== null && data.bestScore > highestBest) {
        highestBest = data.bestScore;
        bestCatName = cat;
      }
    });

    // Collect up to 8 unique missed questions from recent attempts for the Mistake Notebook
    const missedMap = new Map<
      string,
      { questionId: string; userSelected: string; attemptId: string; category: string }
    >();

    for (const att of attempts.slice(0, 10)) {
      if (missedMap.size >= 8) break;
      try {
        const parsed: StoredAnswer[] = JSON.parse(att.answers || "[]");
        if (!Array.isArray(parsed)) continue;
        for (const ans of parsed) {
          if (!ans?.isCorrect && ans?.questionId && !missedMap.has(ans.questionId)) {
            missedMap.set(ans.questionId, {
              questionId: ans.questionId,
              userSelected: ans.selected || "Skipped",
              attemptId: att.id,
              category: att.category,
            });
            if (missedMap.size >= 8) break;
          }
        }
      } catch {
        // Ignore malformed legacy answer payloads
      }
    }

    let missedQuestions: Array<{
      id: string;
      category: string;
      text: string;
      userSelected: string;
      correctAnswer: string;
      explanation: string;
      attemptId: string;
    }> = [];

    if (missedMap.size > 0) {
      const dbQuestions = await prisma.question.findMany({
        where: { id: { in: Array.from(missedMap.keys()) } },
      });
      const qById = new Map(dbQuestions.map((q) => [q.id, q]));

      missedQuestions = Array.from(missedMap.values())
        .map((m) => {
          const q = qById.get(m.questionId);
          if (!q) return null;
          const optionLookup: Record<string, string> = {
            A: q.optionA,
            B: q.optionB,
            C: q.optionC,
            D: q.optionD,
          };
          const userOptText = optionLookup[m.userSelected]
            ? `${m.userSelected}: ${optionLookup[m.userSelected]}`
            : m.userSelected;
          const correctOptText = optionLookup[q.answer]
            ? `${q.answer}: ${optionLookup[q.answer]}`
            : q.answer;

          return {
            id: q.id,
            category: q.category || m.category,
            text: q.text,
            userSelected: userOptText,
            correctAnswer: correctOptText,
            explanation: q.explanation || "Review the underlying concept in Prep AI Copilot.",
            attemptId: m.attemptId,
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null);
    }

    return NextResponse.json({
      totalTests,
      averageScore,
      bestCategory: bestCatName,
      recentAttempts: attempts.slice(0, 5).map((a) => ({
        id: a.id,
        category: a.category,
        score: a.score,
        total: a.total,
        createdAt: a.createdAt,
      })),
      categoryStats,
      missedQuestions,
    });
  } catch (error) {
    console.error("Error fetching test stats:", error);
    return NextResponse.json({ error: "Failed to load test stats" }, { status: 500 });
  }
}
