"use client";

import React from "react";
import {
  Bot,
  Check,
  Copy,
  Download,
  Image as ImageIcon,
  RefreshCw,
  ThumbsDown,
  ThumbsUp,
  User,
  Volume2,
  VolumeX,
} from "lucide-react";
import FormattedMarkdown from "@/components/FormattedMarkdown";
import InteractiveCodeBlock from "@/components/InteractiveCodeBlock";
import { parseMessageContent, type CopilotMessage } from "./types";

interface CopilotMessageBubbleProps {
  message: CopilotMessage;
  index: number;
  isLatestAssistant: boolean;
  loading: boolean;
  copied: boolean;
  speaking: boolean;
  feedback?: "up" | "down";
  onCopy: (text: string, idx: number) => void;
  onSpeak: (text: string, idx: number) => void;
  onRegenerate: () => void;
  onFeedback: (idx: number, type: "up" | "down") => void;
  onExpandImage: (src: string) => void;
}

function renderMessageContent(content: string): React.ReactNode {
  const codeBlockRegex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = codeBlockRegex.exec(content)) !== null) {
    const textBefore = content.substring(lastIndex, match.index);
    if (textBefore.trim()) {
      parts.push(
        <div key={`text-${lastIndex}`} className="py-1">
          <FormattedMarkdown content={textBefore} />
        </div>
      );
    }

    let lang = (match[1] || "").toLowerCase().trim();
    const codeSnippet = match[2];

    if (!lang) {
      const hasCodeKeywords =
        /\b(def|class|import|return|print|function|const|let|var|for|while|if|else|public|void|int|include)\b/.test(
          codeSnippet
        );
      lang = hasCodeKeywords ? "python" : "text";
    }

    const trimmedCode = codeSnippet.trimEnd();
    parts.push(
      <InteractiveCodeBlock
        key={`code-${match.index}-${trimmedCode.length}`}
        code={trimmedCode}
        language={lang}
      />
    );

    lastIndex = codeBlockRegex.lastIndex;
  }

  const remaining = content.substring(lastIndex);
  if (remaining.trim()) {
    const unclosedMatch = remaining.match(
      /^([\s\S]*?)```([a-zA-Z0-9_-]*)\n([\s\S]*)$/
    );
    if (unclosedMatch) {
      const proseBefore = unclosedMatch[1];
      const streamLang = unclosedMatch[2] || "code";
      const partialCode = unclosedMatch[3];
      if (proseBefore.trim()) {
        parts.push(
          <div key={`text-${lastIndex}-pre`} className="py-1">
            <FormattedMarkdown content={proseBefore} />
          </div>
        );
      }
      parts.push(
        <div
          key={`code-streaming-${lastIndex}`}
          className="my-2 w-full max-w-full rounded-xl overflow-hidden border border-slate-800 bg-slate-950 text-slate-200 font-mono text-xs"
        >
          <div className="px-3 py-1.5 bg-slate-900 border-b border-slate-800 text-[10px] uppercase tracking-wider text-emerald-400">
            {streamLang} • writing...
          </div>
          <pre className="p-3 overflow-x-auto leading-relaxed">
            <code>{partialCode}</code>
          </pre>
        </div>
      );
    } else {
      parts.push(
        <div key={`text-${lastIndex}`} className="py-1">
          <FormattedMarkdown content={remaining} />
        </div>
      );
    }
  }

  return parts.length > 0 ? parts : <FormattedMarkdown content={content} />;
}

export default function CopilotMessageBubble({
  message,
  index,
  isLatestAssistant,
  loading,
  copied,
  speaking,
  feedback,
  onCopy,
  onSpeak,
  onRegenerate,
  onFeedback,
  onExpandImage,
}: CopilotMessageBubbleProps) {
  const parsed =
    message.role === "assistant" ? parseMessageContent(message.content) : null;
  const visibleText = parsed?.text || message.content;

  return (
    <div
      className={`flex flex-col ${
        message.role === "user" ? "items-end" : "items-start"
      }`}
    >
      <div
        className={`flex gap-2 sm:gap-3 w-full min-w-0 ${
          message.role === "user" ? "justify-end" : "justify-start"
        }`}
      >
        {message.role === "assistant" && (
          <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg sm:rounded-xl bg-gradient-to-tr from-indigo-600 to-blue-500 text-white flex items-center justify-center shrink-0 mt-0.5 shadow-xs">
            <Bot className="w-3.5 h-3.5" />
          </div>
        )}

        <div
          className={`relative group min-w-0 max-w-[calc(100%-2.1rem)] sm:max-w-[85%] rounded-2xl px-3 py-2.5 sm:px-4 sm:py-3 shadow-xs ${
            message.role === "user"
              ? "bg-indigo-600 text-white rounded-tr-xs"
              : "bg-slate-50 text-slate-800 border border-slate-200/80 rounded-tl-xs"
          }`}
        >
          {message.image && (
            <div className="mb-2.5">
              <div
                className={`relative inline-block cursor-pointer overflow-hidden rounded-xl border group/img ${
                  message.role === "assistant"
                    ? "border-slate-200 bg-white shadow-sm"
                    : "border-white/20"
                }`}
                onClick={() => message.image && onExpandImage(message.image)}
                title="Click to zoom image"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={message.image}
                  alt={
                    message.role === "assistant"
                      ? "AI Generated Visual"
                      : "Attached Problem Statement"
                  }
                  className={`${
                    message.role === "assistant"
                      ? "max-h-72 sm:max-h-96"
                      : "max-h-48 sm:max-h-56"
                  } max-w-full rounded-xl object-contain hover:scale-102 transition-transform duration-200`}
                />
                <div className="absolute inset-0 bg-black/30 opacity-0 group-hover/img:opacity-100 flex items-center justify-center transition-opacity pointer-events-none">
                  <span className="text-[11px] font-bold text-white bg-black/60 px-2.5 py-1 rounded-full flex items-center gap-1">
                    <ImageIcon className="w-3 h-3" /> Zoom
                  </span>
                </div>
              </div>
              {message.role === "assistant" && (
                <div className="mt-1.5 flex items-center gap-2">
                  <a
                    href={message.image}
                    download={`placeprep-ai-visual-${index + 1}.${
                      message.image.startsWith("data:image/svg+xml")
                        ? "svg"
                        : message.image.startsWith("data:image/jpeg")
                        ? "jpg"
                        : "png"
                    }`}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200/80 transition-colors"
                  >
                    <Download className="w-3 h-3" />
                    <span>Download Image</span>
                  </a>
                </div>
              )}
            </div>
          )}

          <div className="text-[13px] sm:text-sm leading-relaxed min-w-0 break-words overflow-x-hidden">
            {message.role === "user" ? (
              <p className="whitespace-pre-wrap break-words">{message.content}</p>
            ) : (
              renderMessageContent(visibleText)
            )}
          </div>
        </div>

        {message.role === "user" && (
          <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg sm:rounded-xl bg-slate-800 text-white flex items-center justify-center shrink-0 mt-0.5 shadow-xs">
            <User className="w-3.5 h-3.5" />
          </div>
        )}
      </div>

      {message.role === "assistant" && (
        <div className="flex items-center gap-1 mt-1.5 ml-8 sm:ml-10 text-slate-400">
          <button
            onClick={() => onCopy(visibleText, index)}
            className="p-1.5 rounded-md hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
            title="Copy answer"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            onClick={() => onSpeak(visibleText, index)}
            className={`p-1.5 rounded-md transition-colors cursor-pointer ${
              speaking
                ? "text-indigo-600 bg-indigo-50"
                : "hover:text-slate-700 hover:bg-slate-100"
            }`}
            title={speaking ? "Stop reading aloud" : "Read aloud (TTS)"}
          >
            {speaking ? (
              <VolumeX className="w-3.5 h-3.5 text-indigo-600 animate-pulse" />
            ) : (
              <Volume2 className="w-3.5 h-3.5" />
            )}
          </button>

          {isLatestAssistant && !loading && (
            <button
              onClick={onRegenerate}
              className="p-1.5 rounded-md hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
              title="Regenerate answer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            onClick={() => onFeedback(index, "up")}
            className={`p-1.5 rounded-md transition-colors cursor-pointer ${
              feedback === "up"
                ? "text-emerald-600 bg-emerald-50"
                : "hover:text-slate-700 hover:bg-slate-100"
            }`}
            title="Helpful response"
          >
            <ThumbsUp className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={() => onFeedback(index, "down")}
            className={`p-1.5 rounded-md transition-colors cursor-pointer ${
              feedback === "down"
                ? "text-rose-600 bg-rose-50"
                : "hover:text-slate-700 hover:bg-slate-100"
            }`}
            title="Needs improvement"
          >
            <ThumbsDown className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
