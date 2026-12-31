"use client";

import { Suspense, useState, useEffect, useRef, useCallback } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Clock,
  CheckCircle,
  Loader2,
  AlertTriangle,
  Flag,
} from "lucide-react";
import FormattedMarkdown from "@/components/FormattedMarkdown";

interface Question {
  id: string;
  text: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  difficulty?: string;
  category?: string;
}

interface Answer {
  questionId: string;
  selected: string | null;
}

const categoryLabels: Record<string, string> = {
  quantitative: "Quantitative Aptitude",
  verbal: "Verbal Ability",
  logical: "Logical Reasoning",
  technical: "Technical (CS)",
};

function TestRunnerWorkspace() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const difficultyParam = (searchParams.get("difficulty") || "ALL").toUpperCase();
  const idsParam = searchParams.get("ids") || "";
  const topicParam = searchParams.get("topic") || "";
  const countParam = Number(searchParams.get("count")) || 10;
  const timedParam = searchParams.get("timed") !== "0";

  const category = (params.category as string).toUpperCase();
  const categoryLabel =
    categoryLabels[(params.category as string).toLowerCase()] ?? params.category;

  const [questions, setQuestions] = useState<Question[]>([]);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [flaggedIndices, setFlaggedIndices] = useState<Record<number, boolean>>({});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const autoSubmittedRef = useRef(false);

  useEffect(() => {
    async function fetchQuestions() {
      try {
        const queryParams = new URLSearchParams({
          category,
          count: String(countParam),
          ...(difficultyParam !== "ALL" ? { difficulty: difficultyParam } : {}),
          ...(idsParam ? { ids: idsParam } : {}),
        });
        const res = await fetch(`/api/tests?${queryParams.toString()}`);
        if (!res.ok) {
          throw new Error("Failed to load questions");
        }
        const data = await res.json();
        const questionsList: Question[] = Array.isArray(data)
          ? data
          : Array.isArray(data.questions)
          ? data.questions
          : [];

        if (questionsList.length === 0) {
          setError(
            `No ${difficultyParam !== "ALL" ? difficultyParam : ""} questions available for this category yet.`
          );
          return;
        }
        setQuestions(questionsList);
        setAnswers(questionsList.map((q) => ({ questionId: q.id, selected: null })));
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load questions");
      } finally {
        setLoading(false);
      }
    }
    fetchQuestions();
  }, [category, countParam, difficultyParam, idsParam]);

  const totalExamSeconds = Math.max(questions.length * 60, 180);
  const remainingSeconds = Math.max(0, totalExamSeconds - elapsed);

  const handleSubmit = useCallback(async () => {
    if (submitting || questions.length === 0) return;
    setSubmitting(true);
    setShowConfirm(false);
    setSubmitError(null);

    try {
      const res = await fetch("/api/tests/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category,
          answers: answers.map((a) => ({
            questionId: a.questionId,
            selected: a.selected,
          })),
          timeTaken: elapsed,
        }),
      });

      if (!res.ok) {
        throw new Error("Failed to submit test");
      }

      const data = await res.json();
      if (timerRef.current) clearInterval(timerRef.current);
      router.push(`/tests/result/${data.attemptId}`);
    } catch (err) {
      console.error(err);
      setSubmitting(false);
      setSubmitError("Could not submit test right now. Please try again.");
    }
  }, [submitting, questions.length, category, answers, elapsed, router]);

  useEffect(() => {
    if (!loading && questions.length > 0) {
      timerRef.current = setInterval(() => {
        setElapsed((prev) => prev + 1);
      }, 1000);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [loading, questions.length]);

  useEffect(() => {
    if (
      timedParam &&
      !loading &&
      questions.length > 0 &&
      remainingSeconds === 0 &&
      !autoSubmittedRef.current
    ) {
      autoSubmittedRef.current = true;
      handleSubmit();
    }
  }, [timedParam, loading, questions.length, remainingSeconds, handleSubmit]);

  const selectOption = useCallback(
    (option: string) => {
      setAnswers((prev) =>
        prev.map((a, i) => (i === currentIndex ? { ...a, selected: option } : a))
      );
    },
    [currentIndex]
  );

  // Keyboard shortcuts: A/B/C/D or 1/2/3/4 to answer, Left/Right arrows to navigate
  useEffect(() => {
    if (loading || questions.length === 0 || showConfirm) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;

      const key = e.key.toUpperCase();
      if (key === "1" || key === "A") selectOption("A");
      else if (key === "2" || key === "B") selectOption("B");
      else if (key === "3" || key === "C") selectOption("C");
      else if (key === "4" || key === "D") selectOption("D");
      else if (e.key === "ArrowLeft") setCurrentIndex((i) => Math.max(0, i - 1));
      else if (e.key === "ArrowRight")
        setCurrentIndex((i) => Math.min(questions.length - 1, i + 1));
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [loading, questions.length, showConfirm, selectOption]);

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60).toString().padStart(2, "0");
    const s = (seconds % 60).toString().padStart(2, "0");
    return `${m}:${s}`;
  };

  const answeredCount = answers.filter((a) => a.selected !== null).length;
  const flaggedCount = Object.values(flaggedIndices).filter(Boolean).length;
  const allAnswered = answeredCount === questions.length;

  const attemptSubmit = () => {
    if (!allAnswered || flaggedCount > 0) {
      setShowConfirm(true);
    } else {
      handleSubmit();
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
        <Loader2 className="w-10 h-10 text-indigo-500 animate-spin" />
        <p className="text-slate-600 text-lg">Loading questions...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-xl mx-auto mt-20 text-center">
        <AlertTriangle className="w-12 h-12 text-amber-500 mx-auto mb-4" />
        <h2 className="text-xl font-semibold text-slate-800 mb-2">Oops!</h2>
        <p className="text-slate-600 mb-6">{error}</p>
        <Link
          href="/tests"
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Tests
        </Link>
      </div>
    );
  }

  const currentQuestion = questions[currentIndex];
  const currentAnswer = answers[currentIndex]?.selected;
  const isFlagged = Boolean(flaggedIndices[currentIndex]);
  const options = [
    { key: "A", value: currentQuestion.optionA },
    { key: "B", value: currentQuestion.optionB },
    { key: "C", value: currentQuestion.optionC },
    { key: "D", value: currentQuestion.optionD },
  ];

  const isLowTime = timedParam && remainingSeconds <= 60;

  return (
    <div className="max-w-4xl mx-auto px-2 sm:px-4 py-4 sm:py-6">
      {/* Confirmation Modal */}
      {showConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl shadow-xl p-6 max-w-md w-full">
            <div className="flex items-center gap-3 mb-4">
              <AlertTriangle className="w-6 h-6 text-amber-500" />
              <h3 className="text-lg font-semibold text-slate-900">Ready to Submit Test?</h3>
            </div>
            <p className="text-slate-600 mb-2 text-sm">
              Answered <span className="font-bold text-indigo-600">{answeredCount}</span> /{" "}
              <span className="font-bold">{questions.length}</span> questions
              {flaggedCount > 0 ? (
                <>
                  {" "}
                  and <span className="font-bold text-amber-600">{flaggedCount} flagged</span> for
                  review
                </>
              ) : null}
              .
            </p>
            <p className="text-xs text-slate-500 mb-6">
              Unanswered questions are scored as incorrect. Confirm submission when ready.
            </p>
            <div className="flex gap-3 justify-end">
              <button
                onClick={() => setShowConfirm(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors cursor-pointer"
              >
                Continue Reviewing
              </button>
              <button
                onClick={handleSubmit}
                disabled={submitting}
                className="px-4 py-2 text-sm font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50 cursor-pointer"
              >
                {submitting ? "Submitting..." : "Submit Test"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <Link
            href="/tests"
            className="text-xs sm:text-sm text-indigo-600 hover:text-indigo-700 flex items-center gap-1 mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Tests
          </Link>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-lg sm:text-xl font-bold text-slate-900">
              {topicParam ? `${topicParam} (${categoryLabel})` : categoryLabel}
            </h1>
            <span
              className={`text-[11px] px-2.5 py-0.5 rounded-full font-bold border ${
                difficultyParam === "EASY"
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                  : difficultyParam === "HARD"
                  ? "bg-red-50 text-red-700 border-red-200"
                  : difficultyParam === "MEDIUM"
                  ? "bg-amber-50 text-amber-700 border-amber-200"
                  : "bg-indigo-50 text-indigo-700 border-indigo-200"
              }`}
            >
              {difficultyParam === "ALL" ? "Mixed" : difficultyParam}
            </span>
          </div>
        </div>

        <div
          className={`flex items-center gap-2 px-3.5 py-2 rounded-xl border ${
            isLowTime
              ? "bg-rose-50 text-rose-700 border-rose-200 animate-pulse"
              : "bg-slate-100 text-slate-700 border-slate-200"
          }`}
        >
          <Clock className="w-4 h-4" />
          <div className="text-right">
            <span className="block text-[9px] uppercase font-bold tracking-wider opacity-70">
              {timedParam ? "Remaining" : "Elapsed"}
            </span>
            <span className="font-mono text-sm sm:text-base font-bold">
              {timedParam ? formatTime(remainingSeconds) : formatTime(elapsed)}
            </span>
          </div>
        </div>
      </div>

      {submitError && (
        <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
          {submitError}
        </div>
      )}

      {/* Progress Bar */}
      <div className="mb-6">
        <div className="flex items-center justify-between text-xs sm:text-sm text-slate-500 mb-2">
          <span>
            Question <span className="font-semibold text-slate-700">{currentIndex + 1}</span> of{" "}
            <span className="font-semibold text-slate-700">{questions.length}</span>
          </span>
          <span className="text-xs">
            {answeredCount} answered{flaggedCount > 0 ? ` · ${flaggedCount} flagged` : ""}
          </span>
        </div>
        <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
          <div
            className="h-full bg-indigo-500 rounded-full transition-all duration-300"
            style={{ width: `${((currentIndex + 1) / questions.length) * 100}%` }}
          />
        </div>
      </div>

      {/* Question Card */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-6 lg:p-8 mb-6">
        <div className="flex items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            {currentQuestion.difficulty && (
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                {currentQuestion.difficulty}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() =>
              setFlaggedIndices((prev) => ({
                ...prev,
                [currentIndex]: !prev[currentIndex],
              }))
            }
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold border transition cursor-pointer ${
              isFlagged
                ? "bg-amber-50 border-amber-300 text-amber-800"
                : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Flag className="w-3.5 h-3.5" />
            <span>{isFlagged ? "Flagged for Review" : "Flag Question"}</span>
          </button>
        </div>

        <div className="text-base sm:text-lg font-semibold text-slate-900 leading-relaxed mb-5 sm:mb-7">
          <FormattedMarkdown content={currentQuestion.text} />
        </div>

        <div className="space-y-2.5 sm:space-y-3">
          {options.map((opt) => {
            const isSelected = currentAnswer === opt.key;
            return (
              <button
                key={opt.key}
                onClick={() => selectOption(opt.key)}
                className={`w-full text-left flex items-center gap-3 sm:gap-4 p-3 sm:p-4 rounded-xl border-2 transition-all duration-150 cursor-pointer ${
                  isSelected
                    ? "border-indigo-500 bg-indigo-50 shadow-sm"
                    : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                }`}
              >
                <span
                  className={`flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-lg text-xs sm:text-sm font-bold shrink-0 ${
                    isSelected
                      ? "bg-indigo-600 text-white"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {opt.key}
                </span>
                <div
                  className={`text-sm sm:text-base flex-1 min-w-0 ${
                    isSelected ? "text-indigo-900 font-medium" : "text-slate-700"
                  }`}
                >
                  <FormattedMarkdown content={opt.value} />
                </div>
              </button>
            );
          })}
        </div>

        <p className="mt-4 text-[10px] text-slate-400 hidden sm:block">
          Shortcuts: Press A–D or 1–4 to choose · Arrow Left/Right to navigate
        </p>
      </div>

      {/* Navigation */}
      <div className="flex items-center justify-between mb-8">
        <button
          onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
          disabled={currentIndex === 0}
          className="flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Previous
        </button>

        {currentIndex === questions.length - 1 ? (
          <button
            onClick={attemptSubmit}
            disabled={submitting}
            className="flex items-center gap-2 px-6 py-2.5 text-sm font-medium text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 transition-colors disabled:opacity-50 shadow-sm cursor-pointer"
          >
            <CheckCircle className="w-4 h-4" />
            {submitting ? "Submitting..." : "Submit Test"}
          </button>
        ) : (
          <button
            onClick={() => setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))}
            className="flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 transition-colors shadow-sm cursor-pointer"
          >
            Next
            <ArrowRight className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Question Indicators */}
      <div className="flex flex-wrap items-center justify-center gap-2">
        {questions.map((_, i) => {
          const isAnswered = answers[i]?.selected !== null;
          const isCurrent = i === currentIndex;
          const flagged = Boolean(flaggedIndices[i]);
          return (
            <button
              key={i}
              onClick={() => setCurrentIndex(i)}
              className={`relative w-8 h-8 rounded-full text-xs font-bold transition-all duration-150 cursor-pointer ${
                isCurrent
                  ? "bg-indigo-600 text-white ring-2 ring-indigo-300 ring-offset-1"
                  : flagged
                  ? "bg-amber-400 text-slate-900"
                  : isAnswered
                  ? "bg-emerald-500 text-white"
                  : "bg-slate-200 text-slate-500 hover:bg-slate-300"
              }`}
              title={`Question ${i + 1}${flagged ? " (flagged)" : isAnswered ? " (answered)" : ""}`}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function TestTakingPage() {
  return (
    <Suspense
      fallback={
        <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
          <Loader2 className="w-10 h-10 text-indigo-500 animate-spin" />
          <p className="text-slate-600 text-sm">Preparing test workspace...</p>
        </div>
      }
    >
      <TestRunnerWorkspace />
    </Suspense>
  );
}
