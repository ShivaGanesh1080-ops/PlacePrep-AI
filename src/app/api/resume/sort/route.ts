import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { generateStructuredJSON } from "@/lib/gemini";
import { COMMON_TECH_DICTIONARY } from "@/lib/resume-analyzer";

export const dynamic = "force-dynamic";

interface CandidateInput {
  name: string;
  resumeText: string;
}

const SortedCandidateSchema = z.array(
  z.object({
    name: z.string(),
    matchScore: z.number().min(0).max(100),
    ranking: z.number().int().min(1),
    verdict: z.enum(["STRONG MATCH", "POTENTIAL MATCH", "LOW MATCH"]),
    matchedSkills: z.array(z.string()),
    missingSkills: z.array(z.string()),
    summary: z.string(),
  })
).min(1);

function scoreCandidatesDeterministically(
  jobDescription: string,
  candidates: CandidateInput[]
) {
  const jdKeywords = COMMON_TECH_DICTIONARY.filter((item) =>
    item.regex.test(jobDescription)
  ).map((item) => item.name);

  const targetSkills =
    jdKeywords.length > 0
      ? jdKeywords
      : ["TypeScript", "React", "SQL", "Git", "System Design", "REST APIs"];

  const scored = candidates.map((c, idx) => {
    const matchedSkills: string[] = [];
    const missingSkills: string[] = [];

    for (const skill of targetSkills) {
      const entry = COMMON_TECH_DICTIONARY.find((d) => d.name === skill);
      const matched = entry
        ? entry.regex.test(c.resumeText)
        : c.resumeText.toLowerCase().includes(skill.toLowerCase());
      if (matched) matchedSkills.push(skill);
      else missingSkills.push(skill);
    }

    const ratio = matchedSkills.length / Math.max(1, targetSkills.length);
    const matchScore = Math.round(Math.min(98, Math.max(25, ratio * 100)));
    const verdict: "STRONG MATCH" | "POTENTIAL MATCH" | "LOW MATCH" =
      matchScore >= 75
        ? "STRONG MATCH"
        : matchScore >= 45
        ? "POTENTIAL MATCH"
        : "LOW MATCH";

    return {
      name: c.name || `Candidate ${idx + 1}`,
      matchScore,
      ranking: idx + 1,
      verdict,
      matchedSkills,
      missingSkills: missingSkills.slice(0, 6),
      summary: `Matched ${matchedSkills.length}/${targetSkills.length} target skills from the job description (${matchScore}% keyword overlap).`,
    };
  });

  scored.sort((a, b) => b.matchScore - a.matchScore);
  return scored.map((c, i) => ({ ...c, ranking: i + 1 }));
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { jobDescription, candidates } = await req.json();

    if (!jobDescription || !Array.isArray(candidates) || candidates.length === 0) {
      return NextResponse.json(
        { error: "Job description and at least one candidate resume are required." },
        { status: 400 }
      );
    }

    const candidateBriefs = candidates
      .slice(0, 20)
      .map((c: CandidateInput, idx: number) => {
        const truncated = String(c.resumeText || "").slice(0, 1000);
        return `--- Candidate ${idx + 1}: ${c.name || `Candidate ${idx + 1}`} ---\n${truncated}`;
      })
      .join("\n\n");

    const prompt = `Evaluate and rank each candidate strictly against the Target Job Description below.

Target Job Description:
${String(jobDescription).slice(0, 1200)}

Candidates:
${candidateBriefs}

Sort from HIGHEST matchScore to LOWEST matchScore and assign ranking 1..N.
Return ONLY a valid raw JSON array strictly matching this schema:
[
  {
    "name": "Candidate Name",
    "matchScore": 92,
    "ranking": 1,
    "verdict": "STRONG MATCH",
    "matchedSkills": ["TypeScript", "Next.js", "PostgreSQL"],
    "missingSkills": ["Docker", "Kubernetes"],
    "summary": "Concise evidence-backed alignment summary."
  }
]
Verdicts must be strictly "STRONG MATCH", "POTENTIAL MATCH", or "LOW MATCH".`;

    const structured = await generateStructuredJSON(
      prompt,
      SortedCandidateSchema,
      "You are an objective campus recruiter. Output strictly valid JSON array only."
    );

    const sortedResults = structured?.data
      ? [...structured.data]
          .sort((a, b) => b.matchScore - a.matchScore)
          .map((c, idx) => ({ ...c, ranking: idx + 1 }))
      : scoreCandidatesDeterministically(String(jobDescription), candidates);

    return NextResponse.json({
      success: true,
      totalCandidates: candidates.length,
      sortedCandidates: sortedResults,
    });
  } catch (error) {
    console.error("Resume sorting error:", error);
    return NextResponse.json({ error: "Failed to sort resumes" }, { status: 500 });
  }
}
