"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Calculator,
  BookOpen,
  Puzzle,
  Code,
  TrendingUp,
  Award,
  BarChart3,
  Target,
  Zap,
  Loader2,
  CheckCircle2,
  ArrowRight,
  Bot,
  X,
  Layers,
  AlertCircle,
  Clock,
} from "lucide-react";

interface CategoryInfo {
  slug: string;
  name: string;
  description: string;
  icon: React.ReactNode;
  color: string;
  borderColor: string;
  iconBg: string;
}

interface CategoryStats {
  totalQuestions: number;
  bestScore: number | null;
}

interface MissedQuestion {
  id: string;
  category: string;
  text: string;
  userSelected: string;
  correctAnswer: string;
  explanation: string;
  attemptId: string;
}

interface OverallStats {
  totalTests: number;
  averageScore: number;
  bestCategory: string | null;
  recentAttempts: {
    id: string;
    category: string;
    score: number;
    total: number;
    createdAt: string;
  }[];
  categoryStats: Record<string, CategoryStats>;
  missedQuestions?: MissedQuestion[];
}

const PRESET_TOPICS = [
  "Dynamic Programming",
  "OS Deadlocks & Paging",
  "DBMS Indexing & SQL",
  "Probability & Permutations",
  "CN Subnets & TCP",
  "Critical Reasoning",
];

const categories: CategoryInfo[] = [
  {
    slug: "QUANTITATIVE",
    name: "Quantitative Aptitude",
    description: "Number series, percentages, algebra, arithmetic, and word problems",
    icon: <Calculator className="w-5 h-5 text-indigo-600" />,
    color: "text-slate-900",
    borderColor: "border-slate-200/80 hover:border-slate-300",
    iconBg: "bg-slate-100",
  },
  {
    slug: "VERBAL",
    name: "Verbal Ability",
    description: "Reading comprehension, grammar, vocabulary, and sentence correction",
    icon: <BookOpen className="w-5 h-5 text-indigo-600" />,
    color: "text-slate-900",
    borderColor: "border-slate-200/80 hover:border-slate-300",
    iconBg: "bg-slate-100",
  },
  {
    slug: "LOGICAL",
    name: "Logical Reasoning",
    description: "Patterns, deduction, blood relations, syllogisms, and sequencing",
    icon: <Puzzle className="w-5 h-5 text-indigo-600" />,
    color: "text-slate-900",
    borderColor: "border-slate-200/80 hover:border-slate-300",
    iconBg: "bg-slate-100",
  },
  {
    slug: "TECHNICAL",
    name: "Technical (Core CS)",
    description: "Data structures, algorithms, operating systems, DBMS, and computer networks",
    icon: <Code className="w-5 h-5 text-indigo-600" />,
    color: "text-slate-900",
    borderColor: "border-slate-200/80 hover:border-slate-300",
    iconBg: "bg-slate-100",
  },
];

export default function TestsPage() {
  const router = useRouter();
  const [stats, setStats] = useState<OverallStats | null>(null);

  // Difficulty & exam-mode modal state
  const [selectedCategory, setSelectedCategory] = useState<CategoryInfo | null>(null);
  const [selectedDifficulty, setSelectedDifficulty] = useState<string>("MEDIUM");
  const [selectedCount, setSelectedCount] = useState<number>(10);
  const [timedMode, setTimedMode] = useState<boolean>(true);

  // AI Test Generator state
  const [showGenerator, setShowGenerator] = useState(false);
  const [topic, setTopic] = useState("");
  const [difficulty, setDifficulty] = useState("MEDIUM");
  const [count, setCount] = useState(5);
  const [generating, setGenerating] = useState(false);
  const [generatorError, setGeneratorError] = useState<string | null>(null);
  const [generatedInfo, setGeneratedInfo] = useState<{
    category: string;
    count: number;
    topic: string;
    questionIds: string[];
  } | null>(null);

  useEffect(() => {
    async function fetchStats() {
      try {
        const res = await fetch("/api/tests/stats");
        if (res.ok) {
          const data = await res.json();
          setStats(data);
        }
      } catch (err) {
        console.error("Failed to load test stats:", err);
      }
    }
    fetchStats();
  }, []);

  async function handleGenerateTest(e: React.FormEvent) {
    e.preventDefault();
    if (!topic.trim()) return;

    setGenerating(true);
    setGeneratedInfo(null);
    setGeneratorError(null);

    try {
      const res = await fetch("/api/tests/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic, difficulty, count }),
      });

      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        setGeneratedInfo({
          category: data.category,
          count: data.count,
          topic: data.topic,
          questionIds: Array.isArray(data.questionIds) ? data.questionIds : [],
        });
      } else {
        setGeneratorError(
          data?.error || "Could not synthesize questions right now. Please try again."
        );
      }
    } catch (err) {
      console.error("Failed to generate test:", err);
      setGeneratorError("Network error while synthesizing questions.");
    } finally {
      setGenerating(false);
    }
  }

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200/80">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
            Aptitude Assessments
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Timed placement rounds across 4 core domains, exam flagging, score calibration, and custom topic synthesis.
          </p>
        </div>

        <button
          onClick={() => setShowGenerator(!showGenerator)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-medium text-xs transition-colors shadow-2xs self-start cursor-pointer"
        >
          <Bot className="w-3.5 h-3.5" />
          <span>{showGenerator ? "Hide Synthesizer" : "Synthesize Custom Test"}</span>
        </button>
      </div>

      {/* AI Test Generator Banner / Form */}
      {showGenerator && (
        <div className="bg-slate-900 text-white rounded-xl p-5 shadow-sm border border-slate-800 space-y-4">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 rounded text-[10px] font-mono text-indigo-400 bg-indigo-950/70 border border-indigo-800">
                On-Demand Generator
              </span>
            </div>
            <h2 className="text-base font-semibold text-slate-100">
              Topic-Specific MCQ Synthesizer
            </h2>
            <p className="text-slate-400 text-xs mt-1 max-w-2xl leading-relaxed">
              Generate fresh, verified placement MCQs tailored to any weak topic and launch that exact question set immediately.
            </p>
          </div>

          {/* Preset Topic Chips */}
          <div className="flex flex-wrap gap-1.5">
            {PRESET_TOPICS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setTopic(preset)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition cursor-pointer ${
                  topic === preset
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                }`}
              >
                {preset}
              </button>
            ))}
          </div>

          <form onSubmit={handleGenerateTest} className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-5">
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Topic or Concept
              </label>
              <input
                type="text"
                required
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g. Binary Search Trees, Probability..."
                className="w-full text-xs px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 font-medium"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Difficulty
              </label>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value)}
                className="w-full text-xs px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-white focus:outline-none focus:ring-1 focus:ring-indigo-500 font-medium"
              >
                <option value="EASY">Easy</option>
                <option value="MEDIUM">Medium</option>
                <option value="HARD">Hard</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Questions
              </label>
              <select
                value={count}
                onChange={(e) => setCount(Number(e.target.value))}
                className="w-full text-xs px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-white focus:outline-none focus:ring-1 focus:ring-indigo-500 font-medium"
              >
                <option value={5}>5 MCQs</option>
                <option value={10}>10 MCQs</option>
                <option value={15}>15 MCQs</option>
              </select>
            </div>

            <div className="sm:col-span-3 flex items-end">
              <button
                type="submit"
                disabled={generating || !topic.trim()}
                className="w-full py-2 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-medium text-xs shadow-2xs disabled:opacity-50 transition flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {generating ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Synthesizing...</span>
                  </>
                ) : (
                  <>
                    <Zap className="w-3.5 h-3.5" />
                    <span>Generate {count} MCQs</span>
                  </>
                )}
              </button>
            </div>
          </form>

          {generatorError && (
            <div className="p-3 rounded-xl bg-rose-950/80 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{generatorError}</span>
            </div>
          )}

          {generatedInfo && (
            <div className="p-4 rounded-2xl bg-emerald-950/80 border border-emerald-500/40 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0" />
                <div>
                  <h4 className="text-sm font-bold text-emerald-100">
                    Ready: {generatedInfo.count} New MCQs on &quot;{generatedInfo.topic}&quot;
                  </h4>
                  <p className="text-xs text-emerald-300">
                    Saved under {generatedInfo.category} with rationales and timed exam support.
                  </p>
                </div>
              </div>

              <Link
                href={`/tests/${generatedInfo.category.toLowerCase()}?${new URLSearchParams({
                  ...(generatedInfo.questionIds.length > 0
                    ? { ids: generatedInfo.questionIds.join(",") }
                    : {}),
                  topic: generatedInfo.topic,
                  difficulty,
                  timed: "1",
                }).toString()}`}
                className="px-5 py-2.5 rounded-xl bg-emerald-500 text-slate-950 font-bold text-xs hover:bg-emerald-400 shadow-md transition flex items-center gap-2 shrink-0"
              >
                Start Custom Test <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          )}
        </div>
      )}

      {/* Categories Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {categories.map((cat) => {
          const catStat = stats?.categoryStats?.[cat.slug];
          const bestScore = catStat?.bestScore;

          return (
            <button
              key={cat.slug}
              onClick={() => {
                setSelectedCategory(cat);
                setSelectedDifficulty("MEDIUM");
                setSelectedCount(10);
                setTimedMode(true);
              }}
              className={`block w-full text-left p-6 rounded-2xl border bg-white ${cat.borderColor} shadow-sm hover:shadow-md transition-all group cursor-pointer`}
            >
              <div className="flex items-start justify-between">
                <div className={`p-3 rounded-xl ${cat.iconBg} ${cat.color}`}>{cat.icon}</div>
                <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-50 text-[11px] font-semibold text-slate-600 border border-slate-200 group-hover:bg-indigo-50 group-hover:text-indigo-600 group-hover:border-indigo-200 transition">
                  <span>Configure Test</span>
                  <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                </div>
              </div>

              <h3 className="text-lg font-bold text-slate-900 mt-4 group-hover:text-indigo-600 transition-colors">
                {cat.name}
              </h3>
              <p className="text-xs text-slate-500 mt-1 line-clamp-2 leading-relaxed">
                {cat.description}
              </p>

              <div className="flex items-center gap-4 mt-6 pt-4 border-t border-slate-100 text-xs text-slate-500">
                <span>
                  <strong>{catStat?.totalQuestions || 30}</strong> questions
                </span>
                <span>•</span>
                <span>
                  Best:{" "}
                  {bestScore !== null && bestScore !== undefined ? (
                    <strong className="text-emerald-600 font-bold">{bestScore}%</strong>
                  ) : (
                    <span className="text-slate-400">N/A</span>
                  )}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Difficulty & Mode Selection Modal */}
      {selectedCategory && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl shadow-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-5 sm:p-8 space-y-5 border border-slate-200 relative">
            <button
              onClick={() => setSelectedCategory(null)}
              className="absolute top-5 right-5 p-2 rounded-xl text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition"
              title="Close modal"
            >
              <X className="w-5 h-5" />
            </button>

            <div>
              <div className="flex items-center gap-2 mb-2">
                <span className="px-3 py-1 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                  Configure Placement Round
                </span>
              </div>
              <h2 className="text-2xl font-bold text-slate-900">{selectedCategory.name}</h2>
              <p className="text-xs text-slate-500 mt-1">
                Pick difficulty benchmark, question count, and timed exam mode:
              </p>
            </div>

            {/* Level Cards */}
            <div className="space-y-2.5">
              {[
                {
                  id: "EASY",
                  title: "Easy Level (Foundational)",
                  desc: "Core speed-math, formula recall, and basic patterns.",
                  target: "TCS, Infosys, Wipro, Cognizant, Accenture",
                  dot: "bg-emerald-500",
                },
                {
                  id: "MEDIUM",
                  title: "Medium Level (Standard Placement)",
                  desc: "Multi-step logic, intermediate algebra, algorithm tracing.",
                  target: "Amazon, Oracle, Flipkart, FinTech Roles",
                  dot: "bg-amber-500",
                  recommended: true,
                },
                {
                  id: "HARD",
                  title: "Hard Level (Advanced / Tier-1)",
                  desc: "Tricky edge cases, complex puzzles, advanced CS concepts.",
                  target: "Google, Microsoft, 15+ LPA Benchmark",
                  dot: "bg-red-500",
                },
                {
                  id: "ALL",
                  title: "All Levels (Mixed Placement Paper)",
                  desc: "Balanced mix across Easy, Medium, and Hard.",
                  target: "Full-spectrum Mock Exam Simulation",
                  dot: "bg-indigo-500",
                },
              ].map((lvl) => {
                const isSelected = selectedDifficulty === lvl.id;
                return (
                  <div
                    key={lvl.id}
                    onClick={() => setSelectedDifficulty(lvl.id)}
                    className={`p-3.5 rounded-2xl border-2 transition-all cursor-pointer flex items-start gap-3.5 ${
                      isSelected
                        ? "border-indigo-600 bg-indigo-50/40 shadow-sm"
                        : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/50"
                    }`}
                  >
                    <div className="pt-0.5">
                      <div
                        className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                          isSelected
                            ? "border-indigo-600 bg-indigo-600"
                            : "border-slate-300 bg-white"
                        }`}
                      >
                        {isSelected && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                      </div>
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-0.5">
                        <span className="font-bold text-sm text-slate-900">{lvl.title}</span>
                        {lvl.recommended && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-600 text-white">
                            Recommended
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">{lvl.desc}</p>
                      <div className="mt-1.5 text-[11px] font-medium text-slate-500 flex items-center gap-1.5">
                        <span className={`w-1.5 h-1.5 rounded-full ${lvl.dot}`} />
                        <span>
                          Target: <strong className="text-slate-700">{lvl.target}</strong>
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Length + Timer Controls */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80">
              <div>
                <span className="block text-[11px] font-semibold text-slate-700 mb-1.5">
                  Question Count
                </span>
                <div className="flex items-center gap-1.5">
                  {[5, 10, 15].map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() => setSelectedCount(cnt)}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                        selectedCount === cnt
                          ? "bg-indigo-600 text-white"
                          : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      {cnt} Qs
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-[11px] font-semibold text-slate-700 mb-1.5">
                  Timer Mode
                </span>
                <button
                  type="button"
                  onClick={() => setTimedMode((prev) => !prev)}
                  className={`w-full px-3 py-1.5 rounded-lg text-xs font-semibold border transition flex items-center justify-center gap-1.5 cursor-pointer ${
                    timedMode
                      ? "bg-amber-50 border-amber-300 text-amber-800"
                      : "bg-white border-slate-200 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>
                    {timedMode
                      ? `Timed Exam (${selectedCount}m countdown)`
                      : "Practice Mode (Stopwatch)"}
                  </span>
                </button>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
              <span className="text-xs text-slate-500 font-medium">
                {selectedCount} Questions • Shortcuts A-D &amp; Review Flagging
              </span>

              <div className="flex items-center gap-3">
                <button
                  onClick={() => setSelectedCategory(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  onClick={() => {
                    const slug = selectedCategory.slug.toLowerCase();
                    const query = new URLSearchParams({
                      difficulty: selectedDifficulty,
                      count: String(selectedCount),
                      timed: timedMode ? "1" : "0",
                    }).toString();
                    setSelectedCategory(null);
                    router.push(`/tests/${slug}?${query}`);
                  }}
                  className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-md shadow-indigo-100 transition flex items-center gap-2 cursor-pointer"
                >
                  Start Test <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Performance Summary */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
        <h2 className="text-base font-bold text-slate-900 mb-4 flex items-center gap-2">
          <BarChart3 className="w-5 h-5 text-indigo-600" />
          Overall Performance Summary
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
            <div className="flex items-center gap-2 text-slate-500 text-xs mb-1">
              <TrendingUp className="w-4 h-4 text-indigo-500" />
              <span>Total Tests Taken</span>
            </div>
            <p className="text-2xl font-black text-slate-900">{stats?.totalTests ?? 0}</p>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
            <div className="flex items-center gap-2 text-slate-500 text-xs mb-1">
              <Target className="w-4 h-4 text-emerald-500" />
              <span>Average Score</span>
            </div>
            <p className="text-2xl font-black text-slate-900">
              {stats?.totalTests ? `${stats.averageScore}%` : "N/A"}
            </p>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
            <div className="flex items-center gap-2 text-slate-500 text-xs mb-1">
              <Award className="w-4 h-4 text-amber-500" />
              <span>Strongest Domain</span>
            </div>
            <p className="text-lg font-bold text-slate-900 truncate">
              {stats?.bestCategory ? stats.bestCategory : "Take a test to calibrate"}
            </p>
          </div>
        </div>

        {/* Recent Attempts */}
        {stats?.recentAttempts && stats.recentAttempts.length > 0 ? (
          <div className="mt-6 pt-6 border-t border-slate-100">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
              Recent Test Attempts
            </h3>
            <div className="space-y-2">
              {stats.recentAttempts.map((attempt) => {
                const pct = Math.round((attempt.score / (attempt.total || 1)) * 100);
                return (
                  <Link
                    key={attempt.id}
                    href={`/tests/result/${attempt.id}`}
                    className="flex items-center justify-between p-3 rounded-xl bg-slate-50 hover:bg-slate-100/80 transition text-xs"
                  >
                    <div className="flex items-center gap-3">
                      <span className="font-bold text-slate-800">{attempt.category}</span>
                      <span className="text-slate-400">
                        {new Date(attempt.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-semibold text-slate-600">
                        {attempt.score}/{attempt.total}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full font-bold text-[11px] ${
                          pct >= 80
                            ? "bg-emerald-100 text-emerald-800"
                            : pct >= 60
                            ? "bg-amber-100 text-amber-800"
                            : "bg-red-100 text-red-800"
                        }`}
                      >
                        {pct}%
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="mt-6 pt-6 border-t border-slate-100 text-center py-4">
            <p className="text-xs text-slate-400">
              No test attempts recorded yet. Select any category above or use the Synthesizer to take your first test!
            </p>
          </div>
        )}
      </div>

      {/* Mistake Notebook */}
      {stats?.missedQuestions && stats.missedQuestions.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Layers className="w-5 h-5 text-rose-500" />
                Mistake Notebook
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Questions you missed in recent rounds — drill any weak concept directly in Prep AI Copilot.
              </p>
            </div>
            <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200 self-start">
              {stats.missedQuestions.length} to review
            </span>
          </div>

          <div className="space-y-3">
            {stats.missedQuestions.map((mq) => {
              const copilotPrompt = `I missed this ${mq.category} placement question:\n"${mq.text}"\nMy answer was "${mq.userSelected}", and the correct answer is "${mq.correctAnswer}".\nExplain why the correct answer works and give me 1 quick practice check.`;
              return (
                <div
                  key={mq.id}
                  className="p-4 rounded-xl border border-slate-200/80 bg-slate-50/60 space-y-2.5"
                >
                  <div className="space-y-1">
                    <span className="inline-block text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                      {mq.category}
                    </span>
                    <p className="text-xs sm:text-sm font-semibold text-slate-900 leading-snug">
                      {mq.text}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    <div className="px-3 py-1.5 rounded-lg bg-rose-50 border border-rose-200/70 text-rose-800">
                      <span className="font-semibold">Your Answer:</span> {mq.userSelected}
                    </div>
                    <div className="px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200/70 text-emerald-800">
                      <span className="font-semibold">Correct:</span> {mq.correctAnswer}
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
                    <p className="text-xs text-slate-600 leading-relaxed flex-1">
                      {mq.explanation}
                    </p>
                    <Link
                      href={`/copilot?q=${encodeURIComponent(copilotPrompt)}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs transition shrink-0 self-start sm:self-auto"
                    >
                      <Bot className="w-3.5 h-3.5" />
                      <span>Explain in Prep AI</span>
                      <ArrowRight className="w-3 h-3" />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
