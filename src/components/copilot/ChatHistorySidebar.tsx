"use client";

import {
  Check,
  Edit2,
  Loader2,
  MessageSquare,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import type { CopilotConversation } from "./types";

interface ChatHistorySidebarProps {
  conversations: CopilotConversation[];
  currentConversationId: string | null;
  loadingHistory: boolean;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  editingId: string | null;
  editTitle: string;
  onEditTitleChange: (value: string) => void;
  onStartEdit: (conv: CopilotConversation, e: React.MouseEvent) => void;
  onCancelEdit: () => void;
  onSaveTitle: (convId: string, e: React.FormEvent) => void;
  onSelectConversation: (convId: string) => void;
  onDeleteConversation: (convId: string, e: React.MouseEvent) => void;
  onNewChat: () => void;
  onClearAllHistory: () => void;
  onCloseMobile: () => void;
}

export default function ChatHistorySidebar({
  conversations,
  currentConversationId,
  loadingHistory,
  searchQuery,
  onSearchChange,
  editingId,
  editTitle,
  onEditTitleChange,
  onStartEdit,
  onCancelEdit,
  onSaveTitle,
  onSelectConversation,
  onDeleteConversation,
  onNewChat,
  onClearAllHistory,
  onCloseMobile,
}: ChatHistorySidebarProps) {
  const filteredConversations = conversations.filter((c) =>
    c.title.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <>
      <div className="p-3 border-b border-slate-200/70 space-y-2.5 bg-white/70">
        <div className="flex items-center justify-between">
          <button
            onClick={onNewChat}
            className="flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-xs hover:shadow-sm transition-all cursor-pointer group"
          >
            <Plus className="w-4 h-4 group-hover:rotate-90 transition-transform" />
            <span>New Chat</span>
          </button>

          <button
            onClick={onCloseMobile}
            className="md:hidden ml-2 p-2 rounded-xl text-slate-500 hover:bg-slate-200/60"
            title="Close history"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search chats..."
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            className="w-full pl-7 pr-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {loadingHistory ? (
          <div className="p-4 flex items-center justify-center gap-2 text-xs text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin text-indigo-500" />
            <span>Loading past chats...</span>
          </div>
        ) : filteredConversations.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-400">
            <MessageSquare className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <p className="font-semibold text-slate-600">No chat history yet</p>
            <p className="text-[11px] mt-1 text-slate-400">
              Start asking doubts and your conversations will appear here automatically!
            </p>
          </div>
        ) : (
          filteredConversations.map((conv) => {
            const isActive = conv.id === currentConversationId;
            const isEditing = editingId === conv.id;

            return (
              <div
                key={conv.id}
                onClick={() => !isEditing && onSelectConversation(conv.id)}
                className={`group relative flex items-center justify-between p-2.5 rounded-xl text-xs cursor-pointer transition-all ${
                  isActive
                    ? "bg-white text-indigo-700 font-semibold border border-indigo-200/90 shadow-xs"
                    : "text-slate-700 hover:bg-slate-100/70 border border-transparent"
                }`}
              >
                {isEditing ? (
                  <form
                    onSubmit={(e) => onSaveTitle(conv.id, e)}
                    className="flex-1 flex items-center gap-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <input
                      type="text"
                      value={editTitle}
                      onChange={(e) => onEditTitleChange(e.target.value)}
                      className="w-full px-2 py-0.5 text-xs border border-indigo-300 rounded bg-white text-slate-900 focus:outline-none"
                      autoFocus
                    />
                    <button
                      type="submit"
                      className="p-1 text-emerald-600 hover:bg-emerald-50 rounded"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={onCancelEdit}
                      className="p-1 text-slate-400 hover:bg-slate-100 rounded"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </form>
                ) : (
                  <>
                    <div className="flex items-center gap-2 overflow-hidden flex-1 mr-1">
                      <MessageSquare
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isActive
                            ? "text-indigo-600"
                            : "text-slate-400 group-hover:text-slate-600"
                        }`}
                      />
                      <span className="truncate">{conv.title}</span>
                    </div>

                    <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                      <button
                        onClick={(e) => onStartEdit(conv, e)}
                        className="p-1 rounded text-slate-400 hover:text-indigo-600 hover:bg-slate-200/60"
                        title="Rename thread"
                      >
                        <Edit2 className="w-3 h-3" />
                      </button>
                      <button
                        onClick={(e) => onDeleteConversation(conv.id, e)}
                        className="p-1 rounded text-slate-400 hover:text-red-600 hover:bg-slate-200/60"
                        title="Delete thread"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </>
                )}
              </div>
            );
          })
        )}
      </div>

      {conversations.length > 0 && (
        <div className="p-2.5 border-t border-slate-200/70 bg-white/40">
          <button
            onClick={onClearAllHistory}
            className="w-full flex items-center justify-center gap-1.5 py-1 text-[11px] text-slate-500 hover:text-red-600 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear History</span>
          </button>
        </div>
      )}
    </>
  );
}
