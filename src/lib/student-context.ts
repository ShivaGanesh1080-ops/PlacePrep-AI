import { prisma } from "./prisma";

/**
 * Sanitizes free-form database text before injecting it into system prompts
 * so stored student strings cannot break prompt delimiters.
 */
function cleanPromptText(value: string | null | undefined, maxLen = 120): string {
  if (!value) return "";
  return value
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[<>`]/g, "")
    .trim()
    .slice(0, maxLen);
}

function parseJsonStringArray(raw: string | null | undefined, limit = 8): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed
        .map((item) => cleanPromptText(String(item), 40))
        .filter(Boolean)
        .slice(0, limit);
    }
  } catch {
    return raw
      .split(",")
      .map((s) => cleanPromptText(s, 40))
      .filter(Boolean)
      .slice(0, limit);
  }
  return [];
}

export interface StudentContextSummary {
  promptBlock: string;
  branch?: string | null;
  skills: string[];
  targetRole?: string;
  missingKeywords: string[];
  weakCategories: string[];
}

/**
 * Fetches live placement telemetry for a student (profile, test accuracy by category,
 * latest resume ATS gaps, and active campus drive targets) to ground AI responses.
 */
export async function buildStudentContext(userId: string): Promise<StudentContextSummary> {
  const empty: StudentContextSummary = {
    promptBlock: "",
    skills: [],
    missingKeywords: [],
    weakCategories: [],
  };

  if (!userId) return empty;

  try {
    const [user, profile, attempts, latestResume, applications] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: { name: true },
      }),
      prisma.studentProfile.findUnique({
        where: { userId },
        select: {
          cgpa: true,
          branch: true,
          year: true,
          skills: true,
          interests: true,
          strengths: true,
        },
      }),
      prisma.testAttempt.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        take: 12,
        select: { category: true, score: true, total: true },
      }),
      prisma.resumeAnalysis.findFirst({
        where: { userId },
        orderBy: { createdAt: "desc" },
        select: { score: true, feedback: true },
      }),
      prisma.companyApplication.findMany({
        where: { userId },
        orderBy: { updatedAt: "desc" },
        take: 4,
        include: {
          company: { select: { name: true, role: true } },
        },
      }),
    ]);

    const lines: string[] = [];
    const name = cleanPromptText(user?.name, 50);
    if (name) lines.push(`- Student: ${name}`);

    const skills = parseJsonStringArray(profile?.skills, 10);
    const interests = parseJsonStringArray(profile?.interests, 6);
    const strengths = parseJsonStringArray(profile?.strengths, 6);

    if (profile) {
      const academicParts: string[] = [];
      if (profile.branch) academicParts.push(`Branch: ${cleanPromptText(profile.branch, 40)}`);
      if (profile.year) academicParts.push(`Year: ${profile.year}`);
      if (typeof profile.cgpa === "number") academicParts.push(`CGPA: ${profile.cgpa}`);
      if (academicParts.length > 0) lines.push(`- Academics: ${academicParts.join(", ")}`);
      if (skills.length > 0) lines.push(`- Known Skills: ${skills.join(", ")}`);
      if (interests.length > 0) lines.push(`- Interests: ${interests.join(", ")}`);
      if (strengths.length > 0) lines.push(`- Strengths: ${strengths.join(", ")}`);
    }

    // Aggregate test accuracy per category
    const categoryStats = new Map<string, { score: number; total: number; count: number }>();
    for (const att of attempts) {
      if (!att.total || att.total <= 0) continue;
      const cur = categoryStats.get(att.category) || { score: 0, total: 0, count: 0 };
      cur.score += att.score;
      cur.total += att.total;
      cur.count += 1;
      categoryStats.set(att.category, cur);
    }

    const weakCategories: string[] = [];
    if (categoryStats.size > 0) {
      const breakdown: string[] = [];
      for (const [cat, st] of categoryStats.entries()) {
        const pct = Math.round((st.score / st.total) * 100);
        breakdown.push(`${cat}: ${pct}% (${st.count} tests)`);
        if (pct < 75) weakCategories.push(cat);
      }
      lines.push(`- Aptitude Performance: ${breakdown.join(" | ")}`);
      if (weakCategories.length > 0) {
        lines.push(`- Priority Weak Areas (<75%): ${weakCategories.join(", ")}`);
      }
    }

    // Latest Resume ATS analysis
    let targetRole: string | undefined;
    let missingKeywords: string[] = [];
    if (latestResume?.feedback) {
      try {
        const fb = JSON.parse(latestResume.feedback);
        targetRole = cleanPromptText(fb?.targetRole, 60) || undefined;
        if (Array.isArray(fb?.missingKeywords)) {
          missingKeywords = fb.missingKeywords
            .map((k: unknown) => cleanPromptText(String(k), 35))
            .filter(Boolean)
            .slice(0, 6);
        }
        const rolePart = targetRole ? ` for ${targetRole}` : "";
        const gapPart = missingKeywords.length > 0 ? `; missing keywords: ${missingKeywords.join(", ")}` : "";
        lines.push(`- Latest Resume Audit: ${latestResume.score}/100${rolePart}${gapPart}`);
      } catch {
        lines.push(`- Latest Resume Score: ${latestResume.score}/100`);
      }
    }

    if (applications.length > 0) {
      const drives = applications
        .map((a) => `${cleanPromptText(a.company.name, 30)} (${cleanPromptText(a.company.role, 30)}, ${a.status})`)
        .join("; ");
      lines.push(`- Target Campus Drives: ${drives}`);
    }

    if (lines.length === 0) return empty;

    return {
      promptBlock: `\n\n[VERIFIED STUDENT PLACEMENT TELEMETRY]\nUse this background subtly to personalize examples, drill weak areas, and align advice—never recite raw telemetry mechanically unless the student asks about their profile or readiness.\n${lines.join("\n")}`,
      branch: profile?.branch,
      skills,
      targetRole,
      missingKeywords,
      weakCategories,
    };
  } catch (err) {
    console.warn("buildStudentContext warning (non-fatal):", err);
    return empty;
  }
}
