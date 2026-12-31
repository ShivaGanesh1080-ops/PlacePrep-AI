"use client";

import React from "react";
import { ArrowRight, ImagePlus, Paperclip, Send, Sparkles, Square, X } from "lucide-react";
import type { ImageAspectRatio, ImageStylePreset } from "@/lib/image-gen";

const STYLE_OPTIONS: Array<{ value: ImageStylePreset; label: string }> = [
  { value: "auto", label: "Auto" },
  { value: "photo", label: "Studio Photo" },
  { value: "isometric", label: "3D Render" },
  { value: "diagram", label: "Diagram" },
  { value: "ui", label: "UI Mockup" },
];

const RATIO_OPTIONS: ImageAspectRatio[] = ["16:9", "1:1", "3:4"];

interface CopilotComposerProps {
  input: string;
  onInputChange: (value: string) => void;
  onSend: (textToSend?: string) => void;
  onStopGenerating: () => void;
  loading: boolean;
  streaming: boolean;
  imageMode: boolean;
  onToggleImageMode: () => void;
  imageStyle: ImageStylePreset;
  onImageStyleChange: (style: ImageStylePreset) => void;
  imageAspectRatio: ImageAspectRatio;
  onImageAspectRatioChange: (ratio: ImageAspectRatio) => void;
  messageCount: number;
  floatingSuggestions: string[];
  onDismissSuggestions: () => void;
  attachedImage: string | null;
  onRemoveImage: () => void;
  onImageUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onPaste: (e: React.ClipboardEvent<HTMLTextAreaElement>) => void;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
}

export default function CopilotComposer({
  input,
  onInputChange,
  onSend,
  onStopGenerating,
  loading,
  streaming,
  imageMode,
  onToggleImageMode,
  imageStyle,
  onImageStyleChange,
  imageAspectRatio,
  onImageAspectRatioChange,
  messageCount,
  floatingSuggestions,
  onDismissSuggestions,
  attachedImage,
  onRemoveImage,
  onImageUpload,
  onPaste,
  fileInputRef,
  textareaRef,
}: CopilotComposerProps) {
  return (
    <>
      {floatingSuggestions.length > 0 &&
        !loading &&
        !streaming &&
        messageCount > 1 && (
          <div className="px-2.5 py-2 sm:px-4 bg-gradient-to-t from-white via-white/95 to-slate-50/70 border-t border-slate-100 shrink-0 animate-float-up">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-indigo-600 uppercase tracking-wider">
                <Sparkles className="w-3 h-3 text-indigo-500" />
                <span>Ask Next</span>
              </span>
              <button
                type="button"
                onClick={onDismissSuggestions}
                className="p-0.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                title="Hide suggestions"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar sm:flex-wrap pb-0.5">
              {floatingSuggestions.map((sug, sIdx) => (
                <button
                  key={`${sug}-${sIdx}`}
                  type="button"
                  onClick={() => onSend(sug)}
                  style={{ animationDelay: `${sIdx * 80}ms` }}
                  className="animate-float-up shrink-0 sm:shrink max-w-[82vw] sm:max-w-xs text-left text-xs bg-white hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 border border-slate-200/90 hover:border-indigo-300 px-3 py-1.5 rounded-full shadow-xs transition-all cursor-pointer flex items-center gap-1.5 group/chip"
                  title={`Ask: "${sug}"`}
                >
                  <span className="font-medium truncate sm:whitespace-normal sm:overflow-visible leading-snug">
                    {sug}
                  </span>
                  <ArrowRight className="w-3 h-3 text-slate-400 group-hover/chip:text-indigo-600 group-hover/chip:translate-x-0.5 transition-all shrink-0" />
                </button>
              ))}
            </div>
          </div>
        )}

      {attachedImage && (
        <div className="px-3 py-1.5 sm:px-4 sm:py-2 bg-indigo-50/60 border-t border-indigo-100 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <div className="relative w-8 h-8 sm:w-10 sm:h-10 rounded-lg overflow-hidden border border-indigo-200 shadow-xs">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={attachedImage}
                alt="Attachment thumbnail"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="text-[11px] sm:text-xs">
              <p className="font-bold text-indigo-900">Problem Image Attached</p>
              <p className="text-[9px] sm:text-[10px] text-indigo-600">
                Analyzed by Vision AI
              </p>
            </div>
          </div>
          <button
            onClick={onRemoveImage}
            className="p-1 rounded-full hover:bg-indigo-200/60 text-indigo-700 transition"
            title="Remove image"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="px-2.5 py-2 sm:px-4 sm:py-3 border-t border-slate-200/80 bg-white shrink-0">
        {imageMode && (
          <div className="mb-2 flex items-center justify-between gap-2 overflow-x-auto no-scrollbar pb-0.5">
            <div className="flex items-center gap-1 shrink-0">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-violet-600 mr-1">
                Style
              </span>
              {STYLE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onImageStyleChange(opt.value)}
                  className={`px-2 py-0.5 rounded-full text-[11px] font-medium transition-colors cursor-pointer shrink-0 ${
                    imageStyle === opt.value
                      ? "bg-violet-600 text-white shadow-2xs"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mr-1">
                Ratio
              </span>
              {RATIO_OPTIONS.map((ratio) => (
                <button
                  key={ratio}
                  type="button"
                  onClick={() => onImageAspectRatioChange(ratio)}
                  className={`px-2 py-0.5 rounded-full text-[11px] font-mono transition-colors cursor-pointer shrink-0 ${
                    imageAspectRatio === ratio
                      ? "bg-slate-800 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {ratio}
                </button>
              ))}
            </div>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSend();
          }}
          className="flex items-end gap-1.5 sm:gap-2 rounded-2xl border border-slate-200/90 bg-slate-50/90 focus-within:bg-white focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-500/15 px-2 py-1.5 transition-all shadow-2xs"
        >
          <input
            type="file"
            ref={fileInputRef}
            onChange={onImageUpload}
            accept="image/*"
            className="hidden"
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
              attachedImage
                ? "bg-indigo-100 text-indigo-700"
                : "text-slate-500 hover:text-slate-800 hover:bg-slate-200/60"
            }`}
            title="Attach problem screenshot or code image"
          >
            <Paperclip className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onToggleImageMode}
            className={`h-9 px-2 sm:px-2.5 rounded-xl flex items-center justify-center gap-1 transition-colors cursor-pointer shrink-0 text-xs font-medium ${
              imageMode
                ? "bg-violet-100 text-violet-700 border border-violet-300"
                : "text-slate-500 hover:text-slate-800 hover:bg-slate-200/60"
            }`}
            title={
              imageMode
                ? "Image generation active (click to switch back to chat)"
                : "Generate AI image or visual diagram"
            }
          >
            <ImagePlus className="w-4 h-4" />
            <span className="hidden sm:inline text-[11px]">Image</span>
          </button>

          <textarea
            ref={textareaRef}
            rows={1}
            value={input}
            onChange={(e) => onInputChange(e.target.value)}
            onPaste={onPaste}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                onSend();
              }
            }}
            placeholder={
              imageMode
                ? "Describe an image or diagram to generate..."
                : "Ask DSA, OS, or interview doubt..."
            }
            disabled={loading}
            className="flex-1 min-w-0 py-1.5 px-1.5 bg-transparent border-0 text-base sm:text-sm focus:outline-none focus:ring-0 disabled:opacity-50 text-slate-900 placeholder:text-slate-400 resize-none max-h-40 overflow-hidden leading-6"
          />

          {loading ? (
            <button
              type="button"
              onClick={onStopGenerating}
              className="w-9 h-9 rounded-xl bg-rose-600 text-white hover:bg-rose-700 flex items-center justify-center shadow-xs transition-all cursor-pointer shrink-0"
              title="Stop generating"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={!input.trim() && !attachedImage}
              className="w-9 h-9 rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-35 disabled:cursor-not-allowed flex items-center justify-center shadow-xs transition-all cursor-pointer shrink-0"
              title="Send message (Enter)"
            >
              <Send className="w-4 h-4" />
            </button>
          )}
        </form>
        <p className="mt-1.5 px-1 text-[10px] text-slate-400 hidden sm:flex items-center justify-between">
          <span>Enter to send · Shift+Enter for new line · Ctrl+V to paste screenshot</span>
          <span>Personalized from your profile, tests &amp; resume</span>
        </p>
      </div>
    </>
  );
}
