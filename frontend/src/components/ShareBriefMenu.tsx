"use client";

import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  Check,
  Copy,
  Mail,
  MessageCircle,
  Send,
  Share2,
} from "lucide-react";

interface ShareBriefMenuProps {
  city: string;
  briefText: string;
}

export function ShareBriefMenu({ city, briefText }: ShareBriefMenuProps) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, []);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(briefText);
      setCopied(true);
      setTimeout(() => {
        setCopied(false);
        setOpen(false);
      }, 1100);
    } catch {
      // Ignore clipboard errors
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({
          title: `${city} Monsoon & Commute Pulse`,
          text: briefText,
          url: window.location.href,
        });
        setOpen(false);
      } catch {
        // User cancelled native share
      }
    }
  };

  const encoded = encodeURIComponent(briefText);
  const subject = encodeURIComponent(`${city} Monsoon & Commute Pulse Update`);
  const appUrl =
    typeof window !== "undefined" ? encodeURIComponent(window.location.href) : "";

  const canNativeShare =
    typeof navigator !== "undefined" && typeof navigator.share === "function";

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-700/80 bg-slate-900/75 px-3 py-1 font-medium text-slate-200 transition hover:border-cyan-400/50 hover:text-cyan-200"
      >
        {copied ? (
          <>
            <Check className="h-3.5 w-3.5 text-emerald-400" />
            Copied!
          </>
        ) : (
          <>
            <Share2 className="h-3.5 w-3.5 text-cyan-300" />
            Share Brief
          </>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            initial={{ opacity: 0, y: 6, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.96 }}
            transition={{ duration: 0.15 }}
            className="glass-card absolute right-0 z-50 mt-2 w-56 overflow-hidden rounded-2xl p-1.5 shadow-2xl"
          >
            <div className="px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Share {city} Brief
            </div>

            <a
              role="menuitem"
              href={`https://wa.me/?text=${encoded}`}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-medium text-slate-200 transition hover:bg-emerald-500/15 hover:text-emerald-200"
            >
              <MessageCircle className="h-4 w-4 text-emerald-400" />
              WhatsApp
            </a>

            <a
              role="menuitem"
              href={`mailto:?subject=${subject}&body=${encoded}`}
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-medium text-slate-200 transition hover:bg-sky-500/15 hover:text-sky-200"
            >
              <Mail className="h-4 w-4 text-sky-400" />
              Email
            </a>

            <a
              role="menuitem"
              href={`https://t.me/share/url?url=${appUrl}&text=${encoded}`}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-medium text-slate-200 transition hover:bg-cyan-500/15 hover:text-cyan-200"
            >
              <Send className="h-4 w-4 text-cyan-400" />
              Telegram
            </a>

            <a
              role="menuitem"
              href={`https://twitter.com/intent/tweet?text=${encoded}`}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-800 hover:text-white"
            >
              <Share2 className="h-4 w-4 text-slate-300" />
              X (Twitter)
            </a>

            <div className="my-1 border-t border-slate-800/80" />

            <button
              type="button"
              role="menuitem"
              onClick={handleCopy}
              className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-slate-200 transition hover:bg-cyan-500/15 hover:text-cyan-200"
            >
              {copied ? (
                <Check className="h-4 w-4 text-emerald-400" />
              ) : (
                <Copy className="h-4 w-4 text-cyan-300" />
              )}
              {copied ? "Copied to Clipboard!" : "Copy Text"}
            </button>

            {canNativeShare && (
              <button
                type="button"
                role="menuitem"
                onClick={handleNativeShare}
                className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-slate-200 transition hover:bg-slate-800"
              >
                <Share2 className="h-4 w-4 text-violet-300" />
                More Apps…
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
