import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { generateStructuredJSON } from "@/lib/gemini";
import { checkRateLimit, rateLimitErrorResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const CareerRecommendSchema = z.object({
  careers: z
    .array(
      z.object({
        title: z.string(),
        match: z.number().min(0).max(100),
        description: z.string(),
        skills: z.array(z.string()).min(1),
        roadmap: z.array(z.string()).min(1),
      })
    )
    .min(1),
  skillGaps: z.array(z.string()),
  summary: z.string(),
});

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rate = checkRateLimit(`career:${session.user.id}`, 8, 60_000);
    if (!rate.allowed) {
      return rateLimitErrorResponse(
        rate.retryAfterSec,
        `Career recommendation rate limit reached (max 8/min). Retry in ${rate.retryAfterSec}s.`
      );
    }

    const recommendations = await prisma.careerRecommendation.findMany({
      where: { userId: session.user.id },
      orderBy: { createdAt: "desc" },
      take: 5,
    });

    const parsed = recommendations.map((rec) => {
      let analysisObj: { skillGaps?: string[]; summary?: string } = {};
      try {
        analysisObj = JSON.parse(rec.analysis);
      } catch {}
      return {
        id: rec.id,
        careers: typeof rec.careers === "string" ? JSON.parse(rec.careers) : rec.careers,
        skillGaps: analysisObj.skillGaps || [],
        summary: analysisObj.summary || "",
        createdAt: rec.createdAt.toISOString(),
      };
    });

    return NextResponse.json(parsed);
  } catch (error) {
    console.error("Error fetching career recommendations:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rate = checkRateLimit(`career:${session.user.id}`, 8, 60_000);
    if (!rate.allowed) {
      return rateLimitErrorResponse(
        rate.retryAfterSec,
        `Career recommendation rate limit reached (max 8/min). Retry in ${rate.retryAfterSec}s.`
      );
    }

    const body = await request.json();
    const { skills, interests, cgpa, branch, strengths } = body;

    if (!skills || skills.length === 0) {
      return NextResponse.json(
        { error: "Please provide at least one skill." },
        { status: 400 }
      );
    }

    if (!cgpa) {
      return NextResponse.json({ error: "CGPA is required." }, { status: 400 });
    }

    if (!branch) {
      return NextResponse.json({ error: "Branch is required." }, { status: 400 });
    }

    const prompt = `Analyze the following student profile and recommend 4-5 realistic campus placement career pathways tailored specifically to their skills, CGPA, and branch.

Student Profile:
- Skills: ${skills.join(", ")}
- Interests: ${interests && interests.length > 0 ? interests.join(", ") : "Not specified"}
- Strengths: ${strengths && strengths.length > 0 ? strengths.join(", ") : "Not specified"}
- CGPA: ${cgpa}
- Branch: ${branch}

Return ONLY valid raw JSON adhering strictly to this schema:
{
  "careers": [
    {
      "title": "Software Development Engineer (Backend)",
      "match": 92,
      "description": "Design and build scalable server-side systems and APIs.",
      "skills": ["TypeScript", "Node.js", "PostgreSQL", "System Design"],
      "roadmap": [
        "Master advanced data structures and algorithms",
        "Deep dive into distributed systems patterns",
        "Build a production multi-tenant web application",
        "Practice mock system design interviews"
      ]
    }
  ],
  "skillGaps": ["System Design", "Docker & CI/CD"],
  "summary": "Strategic 2-sentence career roadmap tailored to this student."
}`;

    const structured = await generateStructuredJSON(
      prompt,
      CareerRecommendSchema,
      "You are an expert engineering placement director. Return ONLY valid raw JSON."
    );

    const parsed = structured?.data ?? {
      careers: [
        {
          title: "Full-Stack Software Engineer",
          match: 88,
          description: `Build end-to-end web systems leveraging ${skills.slice(0, 3).join(", ")}.`,
          skills: skills.slice(0, 5),
          roadmap: [
            "Master core DSA patterns and timed coding problems",
            "Strengthen relational database indexing and transactional APIs",
            "Deploy a containerized full-stack project with automated tests",
          ],
        },
        {
          title: "Backend & Systems Engineer",
          match: 82,
          description: "Engineer reliable APIs, caching layers, and cloud deployments.",
          skills: ["SQL", "REST APIs", "Docker", "System Design"],
          roadmap: [
            "Study OS concurrency, networking, and DBMS internals",
            "Practice low-level and high-level system design rounds",
            "Add integration tests and CI/CD pipelines to your projects",
          ],
        },
      ],
      skillGaps: ["System Design", "Docker & CI/CD", "Automated Testing"],
      summary: `Profile shows solid foundation in ${skills.slice(0, 3).join(", ")} (${cgpa} CGPA, ${branch}). Focus on system design trade-offs and timed DSA rounds.`,
    };

    const recommendation = await prisma.careerRecommendation.create({
      data: {
        userId: session.user.id,
        careers: JSON.stringify(parsed.careers),
        analysis: JSON.stringify(parsed),
      },
    });

    await prisma.studentProfile.upsert({
      where: { userId: session.user.id },
      update: {
        skills: JSON.stringify(skills),
        interests: JSON.stringify(interests || []),
        cgpa: parseFloat(cgpa.toString()),
        branch: branch,
      },
      create: {
        userId: session.user.id,
        skills: JSON.stringify(skills),
        interests: JSON.stringify(interests || []),
        cgpa: parseFloat(cgpa.toString()),
        branch: branch,
      },
    });

    return NextResponse.json({
      id: recommendation.id,
      careers: parsed.careers,
      skillGaps: parsed.skillGaps || [],
      summary: parsed.summary || "",
      createdAt: recommendation.createdAt.toISOString(),
    });
  } catch (error) {
    console.error("Career recommendation error:", error);
    return NextResponse.json({ error: "Failed to generate recommendation" }, { status: 500 });
  }
}
