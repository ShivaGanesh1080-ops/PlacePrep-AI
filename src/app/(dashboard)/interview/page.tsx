"use client";

import { useState, useEffect, useRef, useSyncExternalStore } from "react";
import Link from "next/link";
import FormattedMarkdown from "@/components/FormattedMarkdown";
import {
  MessageSquare,
  Send,
  Loader2,
  Users,
  Code2,
  Heart,
  X,
  Award,
  TrendingUp,
  AlertCircle,
  Clock,
  ChevronRight,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Lightbulb,
  Bot,
  ArrowRight,
  FileText,
} from "lucide-react";

interface SpeechRecognitionEventLike {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface ChatMessage {
  role: "ai" | "user";
  content: string;
}

interface StarBreakdown {
  situation: number;
  task: number;
  action: number;
  result: number;
}

interface InterviewFeedback {
  score: number;
  starBreakdown?: StarBreakdown;
  feedback: string;
  strengths: string[];
  improvements: string[];
  nextPracticeTopic?: string;
  transcript?: ChatMessage[];
}

interface PreviousInterview {
  id: string;
  type: string;
  score: number | null;
  feedback: string | null;
  transcript?: string | null;
  createdAt: string;
}

const INTERVIEW_TYPES = [
  {
    type: "HR",
    label: "HR Interview",
    description: "Communication, culture fit, behavioral questions",
    icon: Users,
    color: "from-emerald-500 to-teal-500",
    bg: "bg-emerald-50",
    border: "border-emerald-200",
  },
  {
    type: "Technical",
    label: "Technical Interview",
    description: "DSA, system design, coding concepts",
    icon: Code2,
    color: "from-indigo-500 to-blue-500",
    bg: "bg-indigo-50",
    border: "border-indigo-200",
  },
  {
    type: "Behavioral",
    label: "Behavioral Interview",
    description: "STAR method, past experiences, soft skills",
    icon: Heart,
    color: "from-purple-500 to-pink-500",
    bg: "bg-purple-50",
    border: "border-purple-200",
  },
];

const BAR_LEVELS = [
  { id: "CAMPUS", label: "Campus Fresher", desc: "Core CS + baseline clarity" },
  { id: "PRODUCT", label: "Product / FAANG", desc: "Edge cases & scalability bar" },
  { id: "STARTUP", label: "Startup Fast-Track", desc: "Pragmatic system ownership" },
] as const;

const ROLE_PRESETS = [
  "Backend SDE-1",
  "Full-Stack Engineer",
  "DSA & Core CS",
  "Amazon Leadership",
  "AI / ML Engineer",
];

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60).toString().padStart(2, "0");
  const s = (seconds % 60).toString().padStart(2, "0");
  return `${m}:${s}`;
}

export default function InterviewPage() {
  const [selectedType, setSelectedType] = useState<string | null>(null);
  const [barLevel, setBarLevel] = useState<"CAMPUS" | "PRODUCT" | "STARTUP">("CAMPUS");
  const [targetRole, setTargetRole] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [hintLoading, setHintLoading] = useState(false);
  const [starting, setStarting] = useState(false);
  const [ending, setEnding] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [sessionSeconds, setSessionSeconds] = useState(0);
  const [feedback, setFeedback] = useState<InterviewFeedback | null>(null);
  const [showTranscript, setShowTranscript] = useState(false);
  const [previousInterviews, setPreviousInterviews] = useState<PreviousInterview[]>([]);
  const [loadingPrevious, setLoadingPrevious] = useState(true);
  const [isListening, setIsListening] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const speechSupported = useSyncExternalStore(
    () => () => {},
    () => {
      const win = window as unknown as {
        SpeechRecognition?: unknown;
        webkitSpeechRecognition?: unknown;
      };
      return Boolean(win.SpeechRecognition || win.webkitSpeechRecognition);
    },
    () => false
  );
  const chatEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  useEffect(() => {
    if (!selectedType || starting || feedback) return;
    const timer = setInterval(() => {
      setSessionSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [selectedType, starting, feedback]);

  function speakPrompt(text: string) {
    if (!voiceEnabled || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const cleaned = text.replace(/[*#_`>]/g, "").trim();
    if (!cleaned) return;
    const utterance = new SpeechSynthesisUtterance(cleaned);
    utterance.rate = 1.0;
    window.speechSynthesis.speak(utterance);
  }

  function toggleMicrophone() {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) return;

    const rec = new SpeechRec();
    rec.lang = "en-US";
    rec.interimResults = false;
    rec.continuous = true;

    rec.onresult = (event) => {
      const idx = event.results.length - 1;
      const transcript = event.results[idx]?.[0]?.transcript?.trim();
      if (transcript) {
        setInput((prev) => (prev.trim() ? `${prev.trim()} ${transcript}` : transcript));
      }
    };
    rec.onerror = () => setIsListening(false);
    rec.onend = () => setIsListening(false);

    recognitionRef.current = rec;
    rec.start();
    setIsListening(true);
  }

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    const nextHeight = Math.min(el.scrollHeight, 140);
    el.style.height = `${nextHeight}px`;
    el.style.overflowY = el.scrollHeight > 140 ? "auto" : "hidden";
  }, [input]);

  useEffect(() => {
    fetchPreviousInterviews();
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function fetchPreviousInterviews() {
    try {
      const res = await fetch("/api/interview");
      if (res.ok) {
        const data = await res.json();
        setPreviousInterviews(data);
      }
    } catch (err) {
      console.error("Failed to fetch interviews:", err);
    } finally {
      setLoadingPrevious(false);
    }
  }

  async function startInterview(type: string) {
    setSelectedType(type);
    setMessages([]);
    setFeedback(null);
    setShowTranscript(false);
    setErrorBanner(null);
    setSessionSeconds(0);
    setStarting(true);

    try {
      const res = await fetch("/api/interview/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type,
          barLevel,
          targetRole: targetRole.trim() || undefined,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setMessages([{ role: "ai", content: data.message }]);
        speakPrompt(data.message);
      } else {
        setErrorBanner("Failed to start interview. Please try again.");
        setSelectedType(null);
      }
    } catch (err) {
      console.error("Error starting interview:", err);
      setErrorBanner("Network error while starting interview.");
      setSelectedType(null);
    } finally {
      setStarting(false);
    }
  }

  async function sendMessage() {
    if (!input.trim() || sending || !selectedType) return;

    const userMessage = input.trim();
    setInput("");
    setErrorBanner(null);
    const newMessages: ChatMessage[] = [...messages, { role: "user", content: userMessage }];
    setMessages(newMessages);
    setSending(true);

    try {
      const history = newMessages.map((m) => ({
        role: m.role === "ai" ? "assistant" : "user",
        content: m.content,
      }));

      const res = await fetch("/api/interview/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: userMessage,
          history,
          type: selectedType,
          barLevel,
          targetRole: targetRole.trim() || undefined,
        }),
      });

      const data = await res.json().catch(() => null);
      if (res.ok && data?.message) {
        setMessages([...newMessages, { role: "ai", content: data.message }]);
        speakPrompt(data.message);
      } else {
        setErrorBanner(data?.error || "Failed to get interviewer response. Please retry.");
      }
    } catch (err) {
      console.error("Error sending message:", err);
      setErrorBanner("Network error sending your answer. Please retry.");
    } finally {
      setSending(false);
    }
  }

  async function requestHint() {
    if (sending || hintLoading || !selectedType || messages.length === 0) return;
    setHintLoading(true);
    setErrorBanner(null);

    try {
      const history = messages.map((m) => ({
        role: m.role === "ai" ? "assistant" : "user",
        content: m.content,
      }));

      const res = await fetch("/api/interview/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: "",
          history,
          type: selectedType,
          barLevel,
          targetRole: targetRole.trim() || undefined,
          needHint: true,
        }),
      });

      const data = await res.json().catch(() => null);
      if (res.ok && data?.message) {
        setMessages((prev) => [...prev, { role: "ai", content: data.message }]);
      } else {
        setErrorBanner(data?.error || "Could not load hint right now.");
      }
    } catch (err) {
      console.error("Hint error:", err);
      setErrorBanner("Network error loading hint.");
    } finally {
      setHintLoading(false);
    }
  }

  async function endInterview() {
    if (!selectedType || messages.length === 0) return;
    setEnding(true);
    setErrorBanner(null);

    try {
      const transcript = messages.map((m) => ({
        role: m.role === "ai" ? "interviewer" : "candidate",
        content: m.content,
      }));

      const res = await fetch("/api/interview/end", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transcript,
          type: selectedType,
          targetRole: targetRole.trim() || undefined,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        setFeedback({ ...data, transcript: messages });
        setShowTranscript(false);
        fetchPreviousInterviews();
      } else {
        setErrorBanner("Failed to generate interview evaluation. Please retry.");
      }
    } catch (err) {
      console.error("Error ending interview:", err);
      setErrorBanner("Network error finalizing interview.");
    } finally {
      setEnding(false);
    }
  }

  function resetInterview() {
    setSelectedType(null);
    setMessages([]);
    setFeedback(null);
    setShowTranscript(false);
    setErrorBanner(null);
    setSessionSeconds(0);
    setInput("");
  }

  function getScoreColor(score: number) {
    if (score >= 80) return "text-emerald-600";
    if (score >= 60) return "text-amber-600";
    return "text-red-600";
  }

  function getScoreRingColor(score: number) {
    if (score >= 80) return "stroke-emerald-500";
    if (score >= 60) return "stroke-amber-500";
    return "stroke-red-500";
  }

  const candidateTurns = messages.filter((m) => m.role === "user").length;
  const currentRound = Math.min(5, candidateTurns + 1);

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-200/80">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
            STAR Mock Interview
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Calibrated recruitment simulations with live hints, voice dictation, and STAR rubric evaluation.
          </p>
        </div>
      </div>

      {errorBanner && !selectedType && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorBanner}</span>
        </div>
      )}

      {/* Feedback Modal */}
      {feedback && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-6">
            <div className="flex items-center justify-between">
              <h3 className="text-xl font-bold text-slate-900">Interview Evaluation</h3>
              <button
                onClick={resetInterview}
                className="p-2 rounded-lg hover:bg-slate-100 transition cursor-pointer"
              >
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>

            {/* Score Circle */}
            <div className="flex justify-center">
              <div className="relative w-32 h-32">
                <svg className="w-32 h-32 transform -rotate-90" viewBox="0 0 120 120">
                  <circle
                    cx="60"
                    cy="60"
                    r="50"
                    fill="none"
                    stroke="#e2e8f0"
                    strokeWidth="10"
                  />
                  <circle
                    cx="60"
                    cy="60"
                    r="50"
                    fill="none"
                    className={getScoreRingColor(feedback.score)}
                    strokeWidth="10"
                    strokeLinecap="round"
                    strokeDasharray={`${(feedback.score / 100) * 314} 314`}
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className={`text-3xl font-bold ${getScoreColor(feedback.score)}`}>
                    {feedback.score}
                  </span>
                  <span className="text-xs text-slate-500">/ 100</span>
                </div>
              </div>
            </div>

            {/* Feedback Text */}
            <div className="bg-slate-50 rounded-xl p-4">
              <p className="text-slate-700 leading-relaxed text-sm">{feedback.feedback}</p>
            </div>

            {/* STAR Rubric Breakdown */}
            {feedback.starBreakdown && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {(
                  [
                    ["Situation", feedback.starBreakdown.situation],
                    ["Task", feedback.starBreakdown.task],
                    ["Action", feedback.starBreakdown.action],
                    ["Result", feedback.starBreakdown.result],
                  ] as const
                ).map(([label, val]) => (
                  <div
                    key={label}
                    className="p-3 rounded-xl border border-slate-200 bg-white space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                      <span>{label}</span>
                      <span className="text-indigo-600">{val}/10</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-indigo-600 transition-all"
                        style={{ width: `${Math.min(100, Math.max(0, val * 10))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {feedback.nextPracticeTopic && (
              <div className="px-4 py-3 rounded-xl bg-indigo-50 border border-indigo-200/80 text-xs text-indigo-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <span className="font-bold block">Recommended Next Drill:</span>
                  <span className="text-indigo-700">{feedback.nextPracticeTopic}</span>
                </div>
                <Link
                  href={`/copilot?q=${encodeURIComponent(
                    `Help me drill this topic from my mock interview: ${feedback.nextPracticeTopic}. Give me key concepts, trade-offs, and a sample interview answer.`
                  )}`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold transition shrink-0 self-start sm:self-center"
                >
                  <Bot className="w-3.5 h-3.5" />
                  <span>Practice in Prep AI</span>
                  <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
            )}

            {/* Strengths */}
            <div>
              <h4 className="font-semibold text-slate-900 mb-2 flex items-center gap-2 text-sm">
                <TrendingUp className="w-4 h-4 text-emerald-600" />
                Strengths
              </h4>
              <ul className="space-y-2">
                {(feedback.strengths || []).map((s, idx) => (
                  <li key={idx} className="flex items-start gap-2 text-sm text-slate-700">
                    <Award className="w-4 h-4 text-emerald-500 mt-0.5 shrink-0" />
                    <span>{s}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Improvements */}
            <div>
              <h4 className="font-semibold text-slate-900 mb-2 flex items-center gap-2 text-sm">
                <AlertCircle className="w-4 h-4 text-amber-600" />
                Areas for Improvement
              </h4>
              <ul className="space-y-2">
                {(feedback.improvements || []).map((imp, idx) => (
                  <li key={idx} className="flex items-start gap-2 text-sm text-slate-700">
                    <ChevronRight className="w-4 h-4 text-amber-500 mt-0.5 shrink-0" />
                    <span>{imp}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Transcript Review Toggle */}
            {feedback.transcript && feedback.transcript.length > 0 && (
              <div className="pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowTranscript((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-700 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>
                    {showTranscript
                      ? "Hide Saved Transcript"
                      : `View Saved Transcript (${feedback.transcript.length} turns)`}
                  </span>
                </button>

                {showTranscript && (
                  <div className="mt-3 max-h-56 overflow-y-auto space-y-2 rounded-xl bg-slate-50 border border-slate-200 p-3">
                    {feedback.transcript.map((turn, tIdx) => (
                      <div key={tIdx} className="text-xs">
                        <span
                          className={`font-bold uppercase tracking-wider mr-1.5 ${
                            turn.role === "ai" ? "text-indigo-600" : "text-slate-800"
                          }`}
                        >
                          {turn.role === "ai" ? "Interviewer:" : "You:"}
                        </span>
                        <span className="text-slate-700 whitespace-pre-wrap">{turn.content}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <button
              onClick={resetInterview}
              className="w-full py-3 bg-indigo-600 text-white font-semibold rounded-xl hover:bg-indigo-700 transition cursor-pointer"
            >
              Start New Interview
            </button>
          </div>
        </div>
      )}

      {/* Setup: Bar Level, Role Focus, and Interview Types */}
      {!selectedType && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200/90 p-4 space-y-3 shadow-2xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700">
                1. Difficulty Calibration:
              </span>
              <div className="flex flex-wrap gap-2">
                {BAR_LEVELS.map((lvl) => (
                  <button
                    key={lvl.id}
                    type="button"
                    onClick={() => setBarLevel(lvl.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                      barLevel === lvl.id
                        ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                        : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                    }`}
                    title={lvl.desc}
                  >
                    {lvl.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 pt-2 border-t border-slate-100">
              <label
                htmlFor="interview-target-role"
                className="text-xs font-semibold text-slate-700 shrink-0"
              >
                2. Target Role / Focus:
              </label>
              <input
                id="interview-target-role"
                type="text"
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value)}
                placeholder="e.g. Backend SDE-1, Full Stack Engineer, or leave blank for auto-profile"
                className="flex-1 text-xs sm:text-sm px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {ROLE_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setTargetRole(preset)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition cursor-pointer ${
                    targetRole === preset
                      ? "bg-indigo-100 text-indigo-800 border border-indigo-300"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {INTERVIEW_TYPES.map((it) => (
              <button
                key={it.type}
                onClick={() => startInterview(it.type)}
                className={`p-6 rounded-2xl border-2 ${it.border} ${it.bg} hover:shadow-lg transition text-left group cursor-pointer`}
              >
                <div
                  className={`w-12 h-12 rounded-xl bg-gradient-to-br ${it.color} flex items-center justify-center mb-4`}
                >
                  <it.icon className="w-6 h-6 text-white" />
                </div>
                <h3 className="text-lg font-bold text-slate-900 group-hover:text-indigo-700 transition">
                  {it.label}
                </h3>
                <p className="text-sm text-slate-600 mt-1">{it.description}</p>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Starting Spinner */}
      {starting && (
        <div className="flex flex-col items-center justify-center py-16">
          <Loader2 className="w-10 h-10 animate-spin text-indigo-600 mb-4" />
          <p className="text-slate-600 font-medium">Preparing your interview...</p>
        </div>
      )}

      {/* Chat Interface */}
      {selectedType && !starting && !feedback && (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 flex flex-col h-[calc(100dvh-13rem)] min-h-[420px] max-h-[680px]">
          {/* Chat Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 sm:px-6 py-3 sm:py-4 border-b border-slate-200">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-gradient-to-br from-indigo-500 to-blue-500 flex items-center justify-center shrink-0">
                <MessageSquare className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="font-semibold text-sm sm:text-base text-slate-900 truncate">
                    {selectedType} Interviewer
                  </p>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                    Round {currentRound}/5
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-slate-100 text-slate-600">
                    {formatDuration(sessionSeconds)}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 truncate">
                  {BAR_LEVELS.find((b) => b.id === barLevel)?.label}
                  {targetRole ? ` · ${targetRole}` : ""}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={requestHint}
                disabled={sending || hintLoading || messages.length === 0}
                className="px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl border border-amber-200 bg-amber-50 text-amber-800 text-xs font-medium hover:bg-amber-100 disabled:opacity-50 transition flex items-center gap-1 cursor-pointer"
                title="Ask interviewer for a quick structural hint"
              >
                {hintLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Lightbulb className="w-3.5 h-3.5" />
                )}
                <span className="hidden sm:inline">Hint</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const next = !voiceEnabled;
                  setVoiceEnabled(next);
                  if (!next && typeof window !== "undefined" && "speechSynthesis" in window) {
                    window.speechSynthesis.cancel();
                  }
                }}
                className={`px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl border text-xs font-medium transition flex items-center gap-1.5 cursor-pointer ${
                  voiceEnabled
                    ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                    : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                }`}
                title="Toggle AI interviewer voice read-aloud"
              >
                {voiceEnabled ? (
                  <Volume2 className="w-4 h-4" />
                ) : (
                  <VolumeX className="w-4 h-4" />
                )}
                <span className="hidden sm:inline">
                  {voiceEnabled ? "Voice On" : "Voice Off"}
                </span>
              </button>

              <button
                onClick={endInterview}
                disabled={ending || messages.length < 2}
                className="px-3 sm:px-4 py-1.5 sm:py-2 bg-red-50 text-red-600 text-xs sm:text-sm font-medium rounded-xl hover:bg-red-100 disabled:opacity-50 disabled:cursor-not-allowed transition flex items-center gap-1.5 cursor-pointer"
              >
                {ending ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Scoring...</span>
                  </>
                ) : (
                  "End Interview"
                )}
              </button>
            </div>
          </div>

          {errorBanner && (
            <div className="mx-4 mt-3 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center justify-between gap-2">
              <span>{errorBanner}</span>
              <button
                type="button"
                onClick={() => setErrorBanner(null)}
                className="text-rose-500 hover:text-rose-800"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Messages */}
          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-3.5 sm:px-6 py-4 space-y-4">
            {messages.map((msg, idx) => (
              <div
                key={idx}
                className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`min-w-0 max-w-[88%] sm:max-w-[80%] px-3.5 py-2.5 sm:px-4 sm:py-3 rounded-2xl text-[13px] sm:text-sm leading-relaxed break-words ${
                    msg.role === "user"
                      ? "bg-indigo-600 text-white rounded-br-md whitespace-pre-wrap"
                      : "bg-slate-100 text-slate-800 rounded-bl-md"
                  }`}
                >
                  {msg.role === "user" ? (
                    msg.content
                  ) : (
                    <FormattedMarkdown content={msg.content} />
                  )}
                </div>
              </div>
            ))}
            {sending && (
              <div className="flex justify-start">
                <div className="bg-slate-100 px-4 py-3 rounded-2xl rounded-bl-md">
                  <div className="flex items-center gap-1.5">
                    <div className="w-2 h-2 bg-slate-400 rounded-full animate-bounce" />
                    <div
                      className="w-2 h-2 bg-slate-400 rounded-full animate-bounce"
                      style={{ animationDelay: "0.1s" }}
                    />
                    <div
                      className="w-2 h-2 bg-slate-400 rounded-full animate-bounce"
                      style={{ animationDelay: "0.2s" }}
                    />
                  </div>
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Input */}
          <div className="px-3.5 sm:px-6 py-3 sm:py-4 border-t border-slate-200">
            <div className="flex items-end gap-2 sm:gap-3">
              {speechSupported && (
                <button
                  type="button"
                  onClick={toggleMicrophone}
                  disabled={sending}
                  className={`p-3 rounded-xl border transition shrink-0 cursor-pointer ${
                    isListening
                      ? "bg-rose-600 text-white border-rose-600 animate-pulse"
                      : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                  title={isListening ? "Stop voice dictation" : "Speak your answer (Mic)"}
                >
                  {isListening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                </button>
              )}
              <textarea
                ref={textareaRef}
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    if (isListening) {
                      recognitionRef.current?.stop();
                      setIsListening(false);
                    }
                    sendMessage();
                  }
                }}
                placeholder={
                  isListening
                    ? "Listening... speak your STAR answer aloud"
                    : "Type or speak your STAR answer... (Shift+Enter for new line)"
                }
                disabled={sending}
                className="flex-1 min-w-0 px-3.5 py-2.5 sm:px-4 sm:py-3 rounded-xl border border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent disabled:opacity-50 transition resize-none max-h-36 overflow-hidden text-base sm:text-sm leading-relaxed"
              />
              <button
                onClick={() => {
                  if (isListening) {
                    recognitionRef.current?.stop();
                    setIsListening(false);
                  }
                  sendMessage();
                }}
                disabled={sending || !input.trim()}
                className="p-3 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition shrink-0 cursor-pointer"
                title="Send answer (Enter)"
              >
                <Send className="w-5 h-5" />
              </button>
            </div>
            <p className="mt-1.5 text-[10px] text-slate-400">
              {speechSupported
                ? "Enter to send · Shift+Enter for new line · Click Mic to speak aloud"
                : "Enter to send · Shift+Enter for new line"}
            </p>
          </div>
        </div>
      )}

      {/* Previous Interviews */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
        <h3 className="text-lg font-semibold text-slate-900 mb-4 flex items-center gap-2">
          <Clock className="w-5 h-5 text-slate-500" />
          Previous Interviews
        </h3>
        {loadingPrevious ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
          </div>
        ) : previousInterviews.length === 0 ? (
          <p className="text-slate-500 text-center py-8">
            No previous interviews yet. Select an interview type above to get started!
          </p>
        ) : (
          <div className="space-y-3">
            {previousInterviews.map((interview) => (
              <div
                key={interview.id}
                onClick={() => {
                  if (!interview.feedback) return;
                  let parsedTranscript: ChatMessage[] = [];
                  try {
                    if (interview.transcript) {
                      const rawT = JSON.parse(interview.transcript);
                      if (Array.isArray(rawT)) {
                        parsedTranscript = rawT.map(
                          (item: { role?: string; content?: string }) => ({
                            role:
                              item.role === "interviewer" ||
                              item.role === "ai" ||
                              item.role === "assistant"
                                ? "ai"
                                : "user",
                            content: String(item.content || ""),
                          })
                        );
                      }
                    }
                  } catch {
                    parsedTranscript = [];
                  }

                  let parsed: InterviewFeedback;
                  try {
                    const data =
                      typeof interview.feedback === "string" &&
                      interview.feedback.startsWith("{")
                        ? JSON.parse(interview.feedback)
                        : null;
                    if (data && typeof data === "object") {
                      parsed = {
                        score: interview.score ?? data.score ?? 80,
                        starBreakdown: data.starBreakdown,
                        feedback: data.feedback || String(interview.feedback),
                        strengths: Array.isArray(data.strengths)
                          ? data.strengths
                          : [
                              "Strong core technical foundation",
                              "Structured problem-solving breakdown",
                            ],
                        improvements: Array.isArray(data.improvements)
                          ? data.improvements
                          : ["Elaborate on real-world system bottlenecks and scale"],
                        nextPracticeTopic: data.nextPracticeTopic,
                        transcript: parsedTranscript,
                      };
                    } else {
                      parsed = {
                        score: interview.score ?? 80,
                        feedback: String(interview.feedback),
                        strengths: [
                          "Strong problem formulation and communication",
                          "Solid architectural grasp of algorithms and systems",
                        ],
                        improvements: [
                          "Include quantified project metrics and edge case handling",
                        ],
                        transcript: parsedTranscript,
                      };
                    }
                  } catch {
                    parsed = {
                      score: interview.score ?? 80,
                      feedback: String(interview.feedback),
                      strengths: ["Clear communication", "Structured algorithmic thinking"],
                      improvements: ["Elaborate on production scale and system tradeoffs"],
                      transcript: parsedTranscript,
                    };
                  }
                  setShowTranscript(false);
                  setFeedback(parsed);
                }}
                className="p-4 rounded-xl border border-slate-200/80 hover:border-indigo-300 hover:bg-slate-50/70 transition cursor-pointer flex items-center justify-between group"
                title="Click to view full feedback evaluation & transcript"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-900 group-hover:text-indigo-600 transition-colors">
                      {interview.type} Interview
                    </span>
                    {interview.score !== null && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                          interview.score >= 80
                            ? "bg-emerald-100 text-emerald-700"
                            : interview.score >= 60
                            ? "bg-amber-100 text-amber-700"
                            : "bg-red-100 text-red-700"
                        }`}
                      >
                        {interview.score}/100
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    {new Date(interview.createdAt).toLocaleDateString("en-US", {
                      year: "numeric",
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </p>
                </div>
                <div className="text-xs font-semibold text-indigo-600 opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1">
                  <span>View Review</span>
                  <span>→</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
