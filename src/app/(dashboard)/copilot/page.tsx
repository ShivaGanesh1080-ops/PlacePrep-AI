"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Bot,
  History,
  Loader2,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Sparkles,
  X,
} from "lucide-react";
import ChatHistorySidebar from "@/components/copilot/ChatHistorySidebar";
import CopilotMessageBubble from "@/components/copilot/CopilotMessageBubble";
import CopilotComposer from "@/components/copilot/CopilotComposer";
import {
  getFallbackSuggestions,
  INITIAL_COPILOT_GREETING,
  parseMessageContent,
  QUICK_START_CARDS,
  THINKING_STEPS,
  type CopilotConversation,
  type CopilotMessage,
} from "@/components/copilot/types";
import type { ImageAspectRatio, ImageStylePreset } from "@/lib/image-gen";

function CopilotWorkspace({ initialQuery }: { initialQuery: string }) {
  const [conversations, setConversations] = useState<CopilotConversation[]>([]);
  const [currentConversationId, setCurrentConversationId] = useState<string | null>(null);

  // Separate desktop & mobile sidebar states avoid synchronous setState-in-effect on mount
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);

  const [messages, setMessages] = useState<CopilotMessage[]>([INITIAL_COPILOT_GREETING]);
  const [input, setInput] = useState(initialQuery);
  const [loading, setLoading] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [floatingSuggestions, setFloatingSuggestions] = useState<string[]>([]);
  const [suggestionsDismissed, setSuggestionsDismissed] = useState(false);
  const [thinkingIdx, setThinkingIdx] = useState(0);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [imageMode, setImageMode] = useState(false);
  const [imageStyle, setImageStyle] = useState<ImageStylePreset>("auto");
  const [imageAspectRatio, setImageAspectRatio] = useState<ImageAspectRatio>("16:9");
  const [generatingImage, setGeneratingImage] = useState(false);
  const [attachedImage, setAttachedImage] = useState<string | null>(null);
  const [expandedImage, setExpandedImage] = useState<string | null>(null);
  const [speakingIdx, setSpeakingIdx] = useState<number | null>(null);
  const [feedbackState, setFeedbackState] = useState<Record<number, "up" | "down">>({});

  const chatEndRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    const nextHeight = Math.min(el.scrollHeight, 160);
    el.style.height = `${nextHeight}px`;
    el.style.overflowY = el.scrollHeight > 160 ? "auto" : "hidden";
  }, [input]);

  const loadConversationMessages = useCallback(async (convId: string) => {
    setCurrentConversationId(convId);
    setLoadingMessages(true);
    setFloatingSuggestions([]);
    setSuggestionsDismissed(false);
    setMobileDrawerOpen(false);

    try {
      const res = await fetch(`/api/copilot/conversations/${convId}`);
      if (res.ok) {
        const data = await res.json();
        const rawMsgs = data.conversation?.messages || [];
        if (rawMsgs.length > 0) {
          setMessages(
            rawMsgs.map(
              (m: { role: "user" | "assistant"; content: string; imageUrl?: string }) => ({
                role: m.role,
                content: m.content,
                image: m.imageUrl || undefined,
              })
            )
          );
        } else {
          setMessages([INITIAL_COPILOT_GREETING]);
        }
      }
    } catch (err) {
      console.error("Error loading conversation:", err);
    } finally {
      setLoadingMessages(false);
    }
  }, []);

  useEffect(() => {
    if (initialQuery && typeof window !== "undefined") {
      window.history.replaceState({}, "", "/copilot");
      const focusTimer = setTimeout(() => textareaRef.current?.focus(), 80);
      return () => clearTimeout(focusTimer);
    }
  }, [initialQuery]);

  useEffect(() => {
    let active = true;

    async function fetchConversations() {
      try {
        const res = await fetch("/api/copilot/conversations");
        if (!active) return;
        if (res.ok) {
          const data = await res.json();
          const list: CopilotConversation[] = data.conversations || [];
          setConversations(list);

          if (list.length > 0 && !initialQuery) {
            await loadConversationMessages(list[0].id);
          }
        }
      } catch (err) {
        console.error("Failed to fetch conversation history:", err);
      } finally {
        if (active) setLoadingHistory(false);
      }
    }

    fetchConversations();
    return () => {
      active = false;
    };
  }, [initialQuery, loadConversationMessages]);

  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    if (streaming) {
      const distanceFromBottom =
        container.scrollHeight - container.scrollTop - container.clientHeight;
      if (distanceFromBottom < 180) {
        container.scrollTop = container.scrollHeight;
      }
      return;
    }

    container.scrollTo({
      top: container.scrollHeight,
      behavior: "smooth",
    });
  }, [messages.length, loading, streaming]);

  const latestMessageLength = messages[messages.length - 1]?.content?.length || 0;
  useEffect(() => {
    if (!streaming) return;
    const container = scrollContainerRef.current;
    if (!container) return;
    const distanceFromBottom =
      container.scrollHeight - container.scrollTop - container.clientHeight;
    if (distanceFromBottom < 180) {
      container.scrollTop = container.scrollHeight;
    }
  }, [latestMessageLength, streaming]);

  useEffect(() => {
    if (!loading) return;
    const timer = setInterval(() => {
      setThinkingIdx((prev) => (prev + 1) % THINKING_STEPS.length);
    }, 1500);
    return () => clearInterval(timer);
  }, [loading]);

  useEffect(() => {
    if (loading || streaming || loadingMessages || suggestionsDismissed) return;
    if (messages.length <= 1) return;

    const lastMsg = messages[messages.length - 1];
    if (!lastMsg || lastMsg.role !== "assistant" || !lastMsg.content.trim()) return;

    const parsed = parseMessageContent(lastMsg.content);
    const nextChips =
      parsed.suggestions.length > 0
        ? parsed.suggestions
        : getFallbackSuggestions(parsed.text || lastMsg.content);

    if (nextChips.length === 0) return;

    const timer = setTimeout(() => {
      setFloatingSuggestions(nextChips);
    }, 2000);

    return () => clearTimeout(timer);
  }, [messages, loading, streaming, loadingMessages, suggestionsDismissed]);

  function handleNewChat() {
    setCurrentConversationId(null);
    setMessages([INITIAL_COPILOT_GREETING]);
    setAttachedImage(null);
    setInput("");
    setFloatingSuggestions([]);
    setSuggestionsDismissed(false);
    setMobileDrawerOpen(false);
  }

  async function handleDeleteConversation(convId: string, e: React.MouseEvent) {
    e.stopPropagation();
    try {
      const res = await fetch(`/api/copilot/conversations/${convId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        const updated = conversations.filter((c) => c.id !== convId);
        setConversations(updated);

        if (currentConversationId === convId) {
          if (updated.length > 0) {
            await loadConversationMessages(updated[0].id);
          } else {
            handleNewChat();
          }
        }
      }
    } catch (err) {
      console.error("Failed to delete conversation:", err);
    }
  }

  async function handleSaveTitle(convId: string, e: React.FormEvent) {
    e.preventDefault();
    if (!editTitle.trim()) return;

    try {
      const res = await fetch(`/api/copilot/conversations/${convId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: editTitle.trim() }),
      });
      if (res.ok) {
        setConversations((prev) =>
          prev.map((c) => (c.id === convId ? { ...c, title: editTitle.trim() } : c))
        );
        setEditingId(null);
      }
    } catch (err) {
      console.error("Failed to update title:", err);
    }
  }

  async function handleClearAllHistory() {
    if (
      !confirm("Are you sure you want to clear all chat history? This cannot be undone.")
    ) {
      return;
    }

    try {
      const res = await fetch("/api/copilot/conversations", { method: "DELETE" });
      if (res.ok) {
        setConversations([]);
        handleNewChat();
      }
    } catch (err) {
      console.error("Failed to clear history:", err);
    }
  }

  function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      alert("Please select an image file (PNG, JPG, WEBP).");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      alert("Image is too large. Please select an image under 5MB.");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => setAttachedImage(reader.result as string);
    reader.readAsDataURL(file);
    e.target.value = "";
  }

  function handlePaste(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (!file) continue;
        if (file.size > 5 * 1024 * 1024) {
          alert("Pasted image is too large. Please keep it under 5MB.");
          return;
        }
        e.preventDefault();
        const reader = new FileReader();
        reader.onload = () => setAttachedImage(reader.result as string);
        reader.readAsDataURL(file);
        break;
      }
    }
  }

  function handleStopGenerating() {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setLoading(false);
    setStreaming(false);
    setSuggestionsDismissed(true);
  }

  async function handleSend(textToSend?: string) {
    const text = textToSend || input;
    if ((!text.trim() && !attachedImage) || loading) return;

    const userMsg: CopilotMessage = {
      role: "user",
      content:
        text.trim() ||
        (attachedImage ? "Please analyze this attached problem image." : ""),
      image: attachedImage || undefined,
    };

    const updatedMessages = [...messages, userMsg];
    const useImageMode = imageMode;
    setMessages(updatedMessages);
    setInput("");
    setAttachedImage(null);
    setImageMode(false);
    setGeneratingImage(useImageMode);
    setFloatingSuggestions([]);
    setSuggestionsDismissed(false);
    setThinkingIdx(0);
    setLoading(true);
    setStreaming(false);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    const refreshConversationsIfNew = async (newConvId?: string | null) => {
      if (newConvId && newConvId !== currentConversationId) {
        setCurrentConversationId(newConvId);
        const listRes = await fetch("/api/copilot/conversations");
        if (listRes.ok) {
          const listData = await listRes.json();
          setConversations(listData.conversations || []);
        }
      }
    };

    try {
      const res = await fetch("/api/copilot/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          conversationId: currentConversationId,
          stream: true,
          mode: useImageMode ? "image" : "chat",
          imageOptions: useImageMode
            ? { style: imageStyle, aspectRatio: imageAspectRatio }
            : undefined,
          messages: updatedMessages.map((m) => ({
            role: m.role,
            content: m.content,
            image: m.image,
          })),
        }),
      });

      const contentType = res.headers.get("content-type") || "";

      if (res.ok && contentType.includes("text/event-stream") && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let accumulated = "";
        let generatedImgUrl: string | undefined;
        let assistantAdded = false;
        let receivedConvId: string | null = null;

        const processSseBlock = (block: string) => {
          const lines = block.split("\n");
          let eventType = "message";
          let dataStr = "";
          for (const line of lines) {
            if (line.startsWith("event:")) eventType = line.slice(6).trim();
            else if (line.startsWith("data:")) dataStr += line.slice(5).trim();
          }
          if (!dataStr) return;
          try {
            const payload = JSON.parse(dataStr);
            if (eventType === "meta" && payload.conversationId) {
              receivedConvId = payload.conversationId;
            } else if (eventType === "image" && payload.imageUrl) {
              generatedImgUrl = String(payload.imageUrl);
              if (!assistantAdded) {
                assistantAdded = true;
                setStreaming(true);
                setMessages((prev) => [
                  ...prev,
                  { role: "assistant", content: accumulated, image: generatedImgUrl },
                ]);
              } else {
                setMessages((prev) => {
                  const copy = [...prev];
                  copy[copy.length - 1] = {
                    role: "assistant",
                    content: accumulated,
                    image: generatedImgUrl,
                  };
                  return copy;
                });
              }
            } else if (
              eventType === "delta" &&
              payload.text !== undefined &&
              payload.text !== null &&
              String(payload.text).length > 0
            ) {
              const nextContent = accumulated + String(payload.text);
              accumulated = nextContent;
              if (!assistantAdded) {
                assistantAdded = true;
                setStreaming(true);
                setMessages((prev) => [
                  ...prev,
                  { role: "assistant", content: nextContent, image: generatedImgUrl },
                ]);
              } else {
                setMessages((prev) => {
                  const copy = [...prev];
                  copy[copy.length - 1] = {
                    role: "assistant",
                    content: nextContent,
                    image: generatedImgUrl ?? copy[copy.length - 1]?.image,
                  };
                  return copy;
                });
              }
            } else if (eventType === "done") {
              if (payload.conversationId) receivedConvId = payload.conversationId;
              if (payload.imageUrl) generatedImgUrl = String(payload.imageUrl);
              if (
                payload.response !== undefined &&
                payload.response !== null &&
                String(payload.response).length > 0
              ) {
                const finalContent = String(payload.response);
                accumulated = finalContent;
                if (!assistantAdded) {
                  assistantAdded = true;
                  setMessages((prev) => [
                    ...prev,
                    { role: "assistant", content: finalContent, image: generatedImgUrl },
                  ]);
                } else {
                  setMessages((prev) => {
                    const copy = [...prev];
                    copy[copy.length - 1] = {
                      role: "assistant",
                      content: finalContent,
                      image: generatedImgUrl ?? copy[copy.length - 1]?.image,
                    };
                    return copy;
                  });
                }
              }
            }
          } catch {
            // Ignore malformed partial SSE chunk
          }
        };

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");

          const events = buffer.split("\n\n");
          buffer = events.pop() || "";

          for (const block of events) {
            processSseBlock(block);
          }
        }

        if (buffer.trim()) {
          processSseBlock(buffer);
        }

        await refreshConversationsIfNew(receivedConvId);
      } else if (res.ok) {
        const data = await res.json();
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content: data.response,
            image: data.imageUrl || undefined,
          },
        ]);
        await refreshConversationsIfNew(data.conversationId);
      } else {
        const errData = await res.json().catch(() => null);
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content:
              errData?.error ||
              errData?.response ||
              "I'm here to help with your placement preparation! What Data Structures, Algorithms, or Core CS doubt would you like to solve?",
          },
        ]);
      }
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) {
        console.error("Chat error:", err);
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content:
              "Network error communicating with Prep AI. Please try again in a moment.",
          },
        ]);
      }
    } finally {
      abortControllerRef.current = null;
      setLoading(false);
      setStreaming(false);
      setGeneratingImage(false);
    }
  }

  function handleCopy(text: string, idx: number) {
    navigator.clipboard.writeText(text);
    setCopiedIdx(idx);
    setTimeout(() => setCopiedIdx(null), 2000);
  }

  function handleSpeak(text: string, idx: number) {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      alert("Text-to-speech is not supported in this browser.");
      return;
    }

    if (speakingIdx === idx) {
      window.speechSynthesis.cancel();
      setSpeakingIdx(null);
      return;
    }

    window.speechSynthesis.cancel();
    const speechText = text
      .replace(/```[\s\S]*?```/g, "Code block omitted.")
      .replace(/[*#_`>]/g, "")
      .trim();

    const utterance = new SpeechSynthesisUtterance(speechText);
    utterance.rate = 1.0;
    utterance.pitch = 1.0;
    utterance.onend = () => setSpeakingIdx(null);
    utterance.onerror = () => setSpeakingIdx(null);

    setSpeakingIdx(idx);
    window.speechSynthesis.speak(utterance);
  }

  function handleRegenerate() {
    if (loading) return;
    const lastUserMsg = [...messages].reverse().find((m) => m.role === "user");
    if (!lastUserMsg) return;

    if (messages[messages.length - 1].role === "assistant") {
      setMessages((prev) => prev.slice(0, -1));
    }
    handleSend(lastUserMsg.content);
  }

  function handleFeedback(idx: number, type: "up" | "down") {
    setFeedbackState((prev) => ({
      ...prev,
      [idx]: prev[idx] === type ? undefined! : type,
    }));
  }

  const activeConversation = conversations.find((c) => c.id === currentConversationId);

  return (
    <div className="w-full h-full min-h-0 flex rounded-xl sm:rounded-2xl border border-slate-200/90 bg-white shadow-sm overflow-hidden relative">
      {expandedImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4 animate-in fade-in duration-150"
          onClick={() => setExpandedImage(null)}
        >
          <div className="relative max-w-4xl max-h-[90vh]">
            <button
              onClick={() => setExpandedImage(null)}
              className="absolute -top-3 -right-3 p-2 rounded-full bg-slate-900 text-white hover:bg-slate-700 shadow-xl border border-slate-700"
              title="Close preview"
            >
              <X className="w-5 h-5" />
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={expandedImage}
              alt="Expanded Preview"
              className="max-h-[85vh] max-w-full rounded-2xl object-contain shadow-2xl border border-slate-700"
            />
          </div>
        </div>
      )}

      {mobileDrawerOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 backdrop-blur-xs md:hidden"
          onClick={() => setMobileDrawerOpen(false)}
        />
      )}

      <aside
        className={`bg-slate-50/90 border-slate-200/80 transition-all duration-300 flex flex-col shrink-0 fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] shadow-2xl border-r md:shadow-none md:static md:z-auto ${
          mobileDrawerOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"
        } ${
          desktopSidebarOpen
            ? "md:w-64 lg:w-72 md:border-r"
            : "md:w-0 md:border-r-0 md:overflow-hidden"
        }`}
      >
        <ChatHistorySidebar
          conversations={conversations}
          currentConversationId={currentConversationId}
          loadingHistory={loadingHistory}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          editingId={editingId}
          editTitle={editTitle}
          onEditTitleChange={setEditTitle}
          onStartEdit={(conv, e) => {
            e.stopPropagation();
            setEditingId(conv.id);
            setEditTitle(conv.title);
          }}
          onCancelEdit={() => setEditingId(null)}
          onSaveTitle={handleSaveTitle}
          onSelectConversation={loadConversationMessages}
          onDeleteConversation={handleDeleteConversation}
          onNewChat={handleNewChat}
          onClearAllHistory={handleClearAllHistory}
          onCloseMobile={() => setMobileDrawerOpen(false)}
        />
      </aside>

      <main className="flex-1 flex flex-col bg-white overflow-hidden min-w-0 h-full">
        <div className="flex items-center justify-between py-2 px-3 sm:py-2.5 sm:px-4 border-b border-slate-200/80 bg-white shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <button
              onClick={() => setMobileDrawerOpen(!mobileDrawerOpen)}
              className="md:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors shrink-0 cursor-pointer"
              title="Open chat history"
            >
              <History className="w-4 h-4 text-indigo-600" />
            </button>

            <button
              onClick={() => setDesktopSidebarOpen(!desktopSidebarOpen)}
              className="hidden md:block p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors shrink-0 cursor-pointer"
              title={
                desktopSidebarOpen ? "Collapse chat history" : "Open chat history"
              }
            >
              {desktopSidebarOpen ? (
                <PanelLeftClose className="w-4 h-4" />
              ) : (
                <PanelLeftOpen className="w-4 h-4" />
              )}
            </button>

            <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-indigo-600 to-blue-500 text-white flex items-center justify-center shadow-xs shrink-0">
              <Bot className="w-4 h-4" />
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <h2 className="text-xs sm:text-sm font-bold text-slate-900 truncate max-w-[140px] sm:max-w-xs md:max-w-md">
                  {activeConversation ? activeConversation.title : "Prep AI Mentor"}
                </h2>
                <span className="inline-flex items-center gap-1 px-1.5 sm:px-2 py-0.5 rounded-full text-[9px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  <span className="hidden xs:inline">Active</span>
                </span>
              </div>
              <p className="text-[10px] text-slate-400 hidden sm:block truncate">
                Placement Doubt Solver &amp; Code Executor
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={handleNewChat}
              className="flex items-center gap-1 px-2 py-1 text-xs font-semibold text-indigo-600 hover:bg-indigo-50 border border-indigo-200 rounded-lg transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">New</span>
            </button>
          </div>
        </div>

        <div
          ref={scrollContainerRef}
          className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-2.5 sm:p-5 space-y-3.5"
        >
          {loadingMessages ? (
            <div className="h-full flex items-center justify-center gap-2 text-xs text-slate-400">
              <Loader2 className="w-5 h-5 animate-spin text-indigo-500" />
              <span>Resuming conversation...</span>
            </div>
          ) : (
            <>
              {messages.map((msg, idx) => {
                const isLatestAssistant =
                  msg.role === "assistant" &&
                  (idx === messages.length - 1 ||
                    (idx === messages.length - 2 &&
                      messages[messages.length - 1].role === "user"));

                return (
                  <CopilotMessageBubble
                    key={idx}
                    message={msg}
                    index={idx}
                    isLatestAssistant={isLatestAssistant}
                    loading={loading}
                    copied={copiedIdx === idx}
                    speaking={speakingIdx === idx}
                    feedback={feedbackState[idx]}
                    onCopy={handleCopy}
                    onSpeak={handleSpeak}
                    onRegenerate={handleRegenerate}
                    onFeedback={handleFeedback}
                    onExpandImage={(src) => setExpandedImage(src)}
                  />
                );
              })}

              {messages.length === 1 && !loading && (
                <div className="ml-0 sm:ml-10 mt-2 max-w-2xl">
                  <div className="flex items-center gap-1.5 mb-2.5">
                    <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                    <span className="text-xs font-semibold text-slate-700">
                      Explore Placement &amp; Technical Coaching Tracks
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {QUICK_START_CARDS.map((card, cIdx) => {
                      const IconComponent = card.icon;
                      return (
                        <button
                          key={cIdx}
                          onClick={() => handleSend(card.prompt)}
                          className="group text-left p-3 rounded-xl border border-slate-200/90 hover:border-indigo-300 bg-white hover:bg-indigo-50/40 transition-all shadow-2xs cursor-pointer flex flex-col justify-between"
                        >
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <span className="text-[10px] font-mono text-indigo-600 font-semibold bg-indigo-50 px-1.5 py-0.5 rounded">
                                {card.tag}
                              </span>
                              <IconComponent className="w-3.5 h-3.5 text-slate-400 group-hover:text-indigo-600 transition-colors" />
                            </div>
                            <h4 className="text-xs font-semibold text-slate-900 group-hover:text-indigo-900 transition-colors">
                              {card.title}
                            </h4>
                            <p className="text-[11px] text-slate-500 mt-1 leading-snug line-clamp-2">
                              {card.desc}
                            </p>
                          </div>
                          <div className="mt-2 text-[10px] text-indigo-600 font-medium flex items-center gap-1">
                            <span>Ask Prep AI</span>
                            <span className="group-hover:translate-x-0.5 transition-transform">
                              →
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {loading && !streaming && (
                <div className="flex gap-2 sm:gap-3 justify-start animate-in fade-in duration-200">
                  <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg sm:rounded-xl bg-gradient-to-tr from-indigo-600 to-blue-500 text-white flex items-center justify-center shrink-0 mt-0.5 shadow-xs">
                    <Bot className="w-3.5 h-3.5" />
                  </div>
                  <div className="bg-slate-50 border border-slate-200/80 rounded-2xl rounded-tl-xs px-3.5 py-2.5 shadow-xs flex items-center gap-2.5 text-xs text-slate-600">
                    <span className="relative flex h-2 w-2">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-indigo-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-indigo-600"></span>
                    </span>
                    <span className="font-medium animate-pulse text-[11px] sm:text-xs">
                      {generatingImage
                        ? "Enhancing prompt & generating AI visual (Nano Banana / FLUX)..."
                        : THINKING_STEPS[thinkingIdx % THINKING_STEPS.length]}
                    </span>
                  </div>
                </div>
              )}

              <div ref={chatEndRef} />
            </>
          )}
        </div>

        <CopilotComposer
          input={input}
          onInputChange={setInput}
          onSend={handleSend}
          onStopGenerating={handleStopGenerating}
          loading={loading}
          streaming={streaming}
          imageMode={imageMode}
          onToggleImageMode={() => setImageMode((prev) => !prev)}
          imageStyle={imageStyle}
          onImageStyleChange={setImageStyle}
          imageAspectRatio={imageAspectRatio}
          onImageAspectRatioChange={setImageAspectRatio}
          messageCount={messages.length}
          floatingSuggestions={floatingSuggestions}
          onDismissSuggestions={() => {
            setFloatingSuggestions([]);
            setSuggestionsDismissed(true);
          }}
          attachedImage={attachedImage}
          onRemoveImage={() => setAttachedImage(null)}
          onImageUpload={handleImageUpload}
          onPaste={handlePaste}
          fileInputRef={fileInputRef}
          textareaRef={textareaRef}
        />
      </main>
    </div>
  );
}

function CopilotSearchParamsBoundary() {
  const searchParams = useSearchParams();
  const initialQuery = searchParams.get("q")?.trim() || "";
  return <CopilotWorkspace initialQuery={initialQuery} />;
}

export default function CopilotPage() {
  return (
    <Suspense
      fallback={
        <div className="w-full h-full flex items-center justify-center text-xs text-slate-400">
          <Loader2 className="w-5 h-5 animate-spin text-indigo-500 mr-2" />
          Loading Prep AI Copilot...
        </div>
      }
    >
      <CopilotSearchParamsBoundary />
    </Suspense>
  );
}
