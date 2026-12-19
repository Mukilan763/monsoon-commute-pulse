"use client";

import { motion } from "motion/react";
import { Palette } from "lucide-react";
import type { AppTheme } from "@/components/WeatherCanvas";

interface ThemeSwitcherProps {
  theme: AppTheme;
  onChange: (theme: AppTheme) => void;
}

const THEMES: { id: AppTheme; label: string; dot: string }[] = [
  { id: "slate", label: "Monsoon Slate", dot: "bg-cyan-400" },
  { id: "amber", label: "Cyclone Amber", dot: "bg-amber-400" },
  { id: "neon", label: "Neon Coastal", dot: "bg-violet-400" },
];

export function ThemeSwitcher({ theme, onChange }: ThemeSwitcherProps) {
  return (
    <div
      role="group"
      aria-label="Theme Switcher"
      className="inline-flex items-center gap-1 rounded-full border border-slate-800/90 bg-slate-900/75 p-1 backdrop-blur-xl"
    >
      <Palette className="ml-2 mr-1 h-3.5 w-3.5 text-slate-400" />
      {THEMES.map((item) => {
        const active = theme === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onChange(item.id)}
            className={`relative inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
              active ? "text-slate-50" : "text-slate-400 hover:text-slate-200"
            }`}
          >
            {active && (
              <motion.span
                layoutId="activeThemePill"
                transition={{ type: "spring", stiffness: 360, damping: 28 }}
                className="absolute inset-0 rounded-full border border-slate-600/70 bg-slate-800/90"
              />
            )}
            <span className={`relative z-10 h-2 w-2 rounded-full ${item.dot}`} />
            <span className="relative z-10 hidden sm:inline">{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}
