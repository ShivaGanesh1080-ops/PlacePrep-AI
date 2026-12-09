"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Download, Smartphone, X } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/**
 * Registers the PWA Service Worker cleanly and exposes an install trigger
 * button/banner for Chrome, Edge, Android, and iOS Safari ("Add to Home Screen").
 */
export function usePwaInstall() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState(false);

  const isStandalone = useSyncExternalStore(
    () => () => {},
    () =>
      window.matchMedia("(display-mode: standalone)").matches ||
      Boolean((window.navigator as unknown as { standalone?: boolean }).standalone),
    () => false
  );

  const isIos = useSyncExternalStore(
    () => () => {},
    () => /iphone|ipad|ipod/i.test(window.navigator.userAgent),
    () => false
  );

  useEffect(() => {
    if (typeof window === "undefined") return;

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch((err) => {
        console.warn("Service worker registration skipped:", err);
      });
    }

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
    };
  }, []);

  async function installApp() {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    setDeferredPrompt(null);
    return choice.outcome === "accepted";
  }

  return {
    canPromptInstall: Boolean(deferredPrompt) && !isStandalone,
    showIosHint: isIos && !isStandalone && !dismissed,
    isStandalone,
    installApp,
    dismissIosHint: () => setDismissed(true),
  };
}

export function PwaInstallButton({
  className = "",
  compact = false,
}: {
  className?: string;
  compact?: boolean;
}) {
  const { canPromptInstall, showIosHint, installApp, dismissIosHint } =
    usePwaInstall();
  const [showIosModal, setShowIosModal] = useState(false);

  if (!canPromptInstall && !showIosHint) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          if (canPromptInstall) {
            void installApp();
          } else {
            setShowIosModal(true);
          }
        }}
        className={`inline-flex items-center gap-1.5 rounded-lg border border-[#382418]/15 bg-[#F2E8DA]/70 hover:bg-[#F2E8DA] text-[#382418] text-xs font-semibold transition-colors cursor-pointer ${
          compact ? "px-2 py-1 text-[11px]" : "px-3 py-1.5"
        } ${className}`}
        title="Install PlacePrep AI as an app on your phone or desktop"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>{compact ? "Install" : "Install App"}</span>
      </button>

      {showIosModal && (
        <div
          className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-black/50 p-4"
          onClick={() => setShowIosModal(false)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 max-w-sm w-full p-5 space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm">
                <Smartphone className="w-4 h-4 text-indigo-600" />
                <span>Install PlacePrep AI on iPhone / iPad</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowIosModal(false);
                  dismissIosHint();
                }}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <ol className="text-xs text-slate-600 space-y-1.5 list-decimal pl-4 leading-relaxed">
              <li>
                Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.
              </li>
              <li>
                Scroll down and select <strong>Add to Home Screen</strong>.
              </li>
              <li>
                Tap <strong>Add</strong> to launch PlacePrep AI in full-screen app mode.
              </li>
            </ol>
          </div>
        </div>
      )}
    </>
  );
}

export default function PwaManager() {
  usePwaInstall();
  return null;
}
