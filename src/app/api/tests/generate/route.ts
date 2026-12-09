import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { generateStructuredJSON } from "@/lib/gemini";

export const dynamic = "force-dynamic";

const GeneratedQuestionsSchema = z.array(
  z.object({
    text: z.string().min(8),
    optionA: z.string().min(1),
    optionB: z.string().min(1),
    optionC: z.string().min(1),
    optionD: z.string().min(1),
    answer: z.enum(["A", "B", "C", "D"]),
    explanation: z.string().optional(),
  })
).min(1);

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { topic, difficulty, count } = await req.json();

    if (!topic || topic.trim().length === 0) {
      return NextResponse.json({ error: "Topic is required" }, { status: 400 });
    }

    const questionCount = Math.min(Math.max(Number(count) || 5, 3), 10);
    const selectedDifficulty = String(difficulty || "MEDIUM").toUpperCase();

    const prompt = `Craft exactly ${questionCount} realistic campus placement multiple-choice questions on:
Topic: "${topic}"
Difficulty Level: "${selectedDifficulty}"

Return ONLY a valid raw JSON array matching this exact schema:
[
  {
    "text": "Precise question statement?",
    "optionA": "Choice A",
    "optionB": "Choice B",
    "optionC": "Choice C",
    "optionD": "Choice D",
    "answer": "A",
    "explanation": "1-2 sentence explanation of why this option is correct."
  }
]
Rules:
- Exactly 4 plausible, distinct options (optionA..optionD).
- "answer" must be strictly one uppercase letter: "A", "B", "C", or "D".
- Ensure technical accuracy (no ambiguous or trivially fake distractors).`;

    const structured = await generateStructuredJSON(
      prompt,
      GeneratedQuestionsSchema,
      "You are a senior technical assessment author. Return ONLY a valid JSON array."
    );

    const parsedQuestions = structured?.data ?? [];

    if (parsedQuestions.length === 0) {
      return NextResponse.json(
        { error: "AI question generation failed. Please retry or check your AI provider keys." },
        { status: 502 }
      );
    }

    const lowerTopic = topic.toLowerCase();
    let cat = "TECHNICAL";
    if (lowerTopic.includes("math") || lowerTopic.includes("percentage") || lowerTopic.includes("ratio") || lowerTopic.includes("number") || lowerTopic.includes("probab")) {
      cat = "QUANTITATIVE";
    } else if (lowerTopic.includes("english") || lowerTopic.includes("grammar") || lowerTopic.includes("verbal") || lowerTopic.includes("synonym")) {
      cat = "VERBAL";
    } else if (lowerTopic.includes("puzzle") || lowerTopic.includes("logic") || lowerTopic.includes("reasoning") || lowerTopic.includes("syllog")) {
      cat = "LOGICAL";
    }

    const createdQuestions = [];
    for (const q of parsedQuestions) {
      const created = await prisma.question.create({
        data: {
          category: cat,
          difficulty: selectedDifficulty,
          text: q.text,
          optionA: q.optionA,
          optionB: q.optionB,
          optionC: q.optionC,
          optionD: q.optionD,
          answer: q.answer,
          explanation: q.explanation || `Core principles of ${topic}`,
        },
      });
      createdQuestions.push(created);
    }

    return NextResponse.json({
      success: true,
      category: cat,
      topic,
      count: createdQuestions.length,
      questions: createdQuestions.map((q) => ({
        id: q.id,
        text: q.text,
        optionA: q.optionA,
        optionB: q.optionB,
        optionC: q.optionC,
        optionD: q.optionD,
      })),
    });
  } catch (error) {
    console.error("Test generation error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
