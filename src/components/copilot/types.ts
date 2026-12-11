import { Code2, Terminal, Cpu, Sparkles } from "lucide-react";

export interface CopilotMessage {
  role: "user" | "assistant";
  content: string;
  image?: string;
}

export interface ParsedMessage {
  text: string;
  suggestions: string[];
}

export interface CopilotConversation {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  _count?: {
    messages: number;
  };
}

export const INITIAL_COPILOT_GREETING: CopilotMessage = {
  role: "assistant",
  content:
    "Hello! I am **Prep AI**, your intelligent placement mentor and technical interview coach.\n\nAsk me any Data Structures & Algorithms problem, Operating Systems doubt, System Design query, or Mock HR question. You can also attach screenshots of code, problem statements, or error logs! How can I help your placement prep today?",
};

export const THINKING_STEPS = [
  "Prep AI is analyzing your query...",
  "Evaluating optimal algorithmic complexity & edge cases...",
  "Formulating structured interview-ready response...",
  "Synthesizing optimal solution...",
];

export const QUICK_START_CARDS = [
  {
    icon: Code2,
    tag: "Data Structures & DSA",
    title: "Optimal Two Sum in C++",
    prompt:
      "Write an optimal Two Sum algorithm in C++ with O(n) hash map and edge case analysis",
    desc: "Complexity analysis, hash maps, and pointer mechanics",
  },
  {
    icon: Terminal,
    tag: "Code Debugging",
    title: "Fix Recursion Stack Overflow",
    prompt:
      "Analyze this recursive tree traversal for stack overflow and rewrite it iteratively",
    desc: "Call stack limits, recursion vs iteration, memory profiling",
  },
  {
    icon: Cpu,
    tag: "System Design & DBMS",
    title: "B+ Tree vs Hash Indexing",
    prompt:
      "Explain Database Indexing: B-Tree vs Hash vs LSM Trees with production trade-offs",
    desc: "Storage engines, range queries, write amplification",
  },
  {
    icon: Sparkles,
    tag: "Mock HR / Behavioral",
    title: "STAR Technique for Conflict",
    prompt:
      "How to answer: 'Tell me about a time you had a technical disagreement with a teammate' using STAR format",
    desc: "Situation, Task, Action, Result framework for FAANG/Tier-1",
  },
];

export function parseMessageContent(rawContent: string): ParsedMessage {
  const tagRegex =
    /(?:<<<SUGGESTIONS>>>|(?:###\s*|\*\*)?(?:Suggested\s+)?Follow[- ]?up Questions:?(?:\*\*)?|\*\*Suggested Follow-ups:?\*\*|### Suggested Follow-ups)/i;
  const match = tagRegex.exec(rawContent);

  if (!match) {
    const partialMarkerIdx = rawContent.lastIndexOf("<<<");
    if (partialMarkerIdx !== -1 && rawContent.length - partialMarkerIdx < 24) {
      return {
        text: rawContent.substring(0, partialMarkerIdx).trimEnd(),
        suggestions: [],
      };
    }
    return { text: rawContent, suggestions: [] };
  }

  const cleanText = rawContent.substring(0, match.index).trim();
  let suggestionsBlock = rawContent.substring(match.index + match[0].length);

  const endTag = "<<<END_SUGGESTIONS>>>";
  const endIdx = suggestionsBlock.indexOf(endTag);
  if (endIdx !== -1) {
    suggestionsBlock = suggestionsBlock.substring(0, endIdx);
  }

  const suggestions = suggestionsBlock
    .split("\n")
    .map((line) => line.replace(/^[-*•\d.)\]\s]+/, "").trim())
    .filter((line) => line.length > 5 && !line.startsWith("<") && !line.startsWith("#"))
    .slice(0, 3);

  return { text: cleanText, suggestions };
}

export function getFallbackSuggestions(content: string): string[] {
  const lower = content.toLowerCase();

  if (
    lower.includes("pattern") ||
    lower.includes("shape") ||
    lower.includes("triangle") ||
    lower.includes("pyramid") ||
    lower.includes("asterisk") ||
    lower.includes("alphabet")
  ) {
    return [
      "How to implement this using a 2D matrix (row, col) grid?",
      "Can we make this pattern hollow instead of solid?",
      "How would you generalize this for any input size n?",
    ];
  }

  if (
    lower.includes("stuffing") ||
    lower.includes("data link") ||
    lower.includes("framing") ||
    lower.includes("network") ||
    lower.includes("hdlc") ||
    lower.includes("layer")
  ) {
    return [
      "Explain the exact HDLC 01111110 bit stuffing rule",
      "Show Byte Stuffing with ESC / DLE frame format",
      "What is the difference between Bit stuffing and Byte stuffing?",
    ];
  }

  if (
    lower.includes("tree") ||
    lower.includes("graph") ||
    lower.includes("two sum") ||
    lower.includes("binary search") ||
    lower.includes("dynamic programming") ||
    (lower.includes("array") && lower.includes("sort"))
  ) {
    return [
      "What is the time and space complexity breakdown?",
      "Can we optimize this further using two pointers or hash map?",
      "What are the critical edge cases for this approach?",
    ];
  }

  if (
    lower.includes("prompt") ||
    lower.includes("zero-shot") ||
    lower.includes("few-shot") ||
    lower.includes("ai") ||
    lower.includes("llm")
  ) {
    return [
      "Show a concrete Few-Shot prompt with 3 exemplars",
      "Explain Chain-of-Thought (CoT) prompting with step-by-step reasoning",
      "What are common prompt injection vulnerabilities and defenses?",
    ];
  }

  if (
    lower.includes("index") ||
    lower.includes("sql") ||
    lower.includes("database") ||
    lower.includes("postgres") ||
    lower.includes("system design") ||
    lower.includes("b-tree")
  ) {
    return [
      "Compare B-Tree vs Hash index in PostgreSQL with trade-offs",
      "Explain ACID transaction isolation levels with examples",
      "How to scale this architecture with read replicas and caching?",
    ];
  }

  if (
    lower.includes("deadlock") ||
    lower.includes("thread") ||
    lower.includes("scheduling") ||
    lower.includes("paging") ||
    lower.includes("virtual memory")
  ) {
    return [
      "How do the 4 Coffman deadlock conditions work?",
      "Threads vs Processes: what memory is shared?",
      "Compare FIFO vs LRU page replacement anomalies",
    ];
  }

  return [
    "Show a real interview-level example",
    "What follow-up would FAANG ask next?",
    "Walk through edge cases and bottlenecks",
  ];
}
