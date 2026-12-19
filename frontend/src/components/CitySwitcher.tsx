"use client";

import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { MapPin, Search, X, Loader2 } from "lucide-react";
import { searchCities } from "@/lib/api";
import type { CitySearchResult } from "@/types/weather";

export const INDIAN_METROS = [
  "Chennai",
  "Mumbai",
  "Bengaluru",
  "Delhi",
  "Hyderabad",
  "Kolkata",
] as const;

interface CitySwitcherProps {
  activeCity: string;
  onSelectCity: (city: string) => void;
}

export function CitySwitcher({ activeCity, onSelectCity }: CitySwitcherProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<CitySearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }

    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const items = await searchCities(trimmed);
        setResults(items.slice(0, 6));
      } catch {
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 260);

    return () => clearTimeout(timer);
  }, [query]);

  const handleChoose = (cityName: string) => {
    onSelectCity(cityName);
    setQuery("");
    setResults([]);
    setOpen(false);
  };

  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
      {/* Metro Pill Switcher */}
      <div
        role="tablist"
        aria-label="Indian Metro Quick-Switcher"
        className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-slate-800/80 bg-slate-900/70 p-1.5 backdrop-blur-xl"
      >
        {INDIAN_METROS.map((city) => {
          const isActive =
            activeCity.toLowerCase() === city.toLowerCase();
          return (
            <button
              key={city}
              role="tab"
              aria-selected={isActive}
              onClick={() => onSelectCity(city)}
              className={`relative cursor-pointer rounded-xl px-3.5 py-1.5 text-sm font-medium transition-colors ${
                isActive
                  ? "text-cyan-50"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="activeCityPill"
                  transition={{ type: "spring", stiffness: 380, damping: 30 }}
                  className="absolute inset-0 rounded-xl border border-cyan-400/30 bg-gradient-to-r from-cyan-500/25 to-teal-500/20 shadow-[0_0_20px_rgba(34,211,238,0.18)]"
                />
              )}
              <span className="relative z-10">{city}</span>
            </button>
          );
        })}
      </div>

      {/* Live Indian City Search */}
      <div ref={containerRef} className="relative w-full lg:w-72">
        <div className="flex items-center gap-2 rounded-2xl border border-slate-800/80 bg-slate-900/75 px-3.5 py-2 backdrop-blur-xl focus-within:border-cyan-500/50 focus-within:ring-2 focus-within:ring-cyan-500/20">
          <Search className="h-4 w-4 shrink-0 text-slate-400" />
          <input
            type="text"
            value={query}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            placeholder="Search any Indian city..."
            className="w-full bg-transparent text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
          />
          {searching ? (
            <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
          ) : (
            query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setQuery("");
                  setResults([]);
                }}
                className="text-slate-400 hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            )
          )}
        </div>

        <AnimatePresence>
          {open && (results.length > 0 || (query.trim().length >= 2 && !searching)) && (
            <motion.div
              initial={{ opacity: 0, y: 6, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 4, scale: 0.98 }}
              transition={{ duration: 0.16 }}
              className="absolute right-0 z-50 mt-2 w-full overflow-hidden rounded-2xl border border-slate-700/70 bg-slate-900/95 shadow-2xl backdrop-blur-2xl"
            >
              {results.length === 0 ? (
                <div className="px-4 py-3 text-xs text-slate-400">
                  No matching cities found for &ldquo;{query}&rdquo;
                </div>
              ) : (
                <ul className="divide-y divide-slate-800/80">
                  {results.map((item, idx) => (
                    <li key={`${item.name}-${item.lat}-${idx}`}>
                      <button
                        type="button"
                        onClick={() => handleChoose(item.name)}
                        className="flex w-full cursor-pointer items-center justify-between px-4 py-2.5 text-left transition-colors hover:bg-cyan-500/10"
                      >
                        <div className="flex items-center gap-2.5">
                          <MapPin className="h-3.5 w-3.5 text-cyan-400" />
                          <div>
                            <div className="text-sm font-medium text-slate-100">
                              {item.name}
                            </div>
                            <div className="text-xs text-slate-400">
                              {item.region}
                              {item.country ? `, ${item.country}` : ""}
                            </div>
                          </div>
                        </div>
                        <span className="text-[11px] font-mono text-slate-500">
                          Select
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
