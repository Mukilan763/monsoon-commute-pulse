"use client";

import { useRef, useState } from "react";
import { motion } from "motion/react";
import { CloudRain, Compass, RotateCcw, Wind } from "lucide-react";
import type { DriestWindow, HourlyForecast } from "@/types/weather";

interface DriestWindowScrubberProps {
  hourly: HourlyForecast[];
  driestWindow: DriestWindow;
  selectedHourIndex: number | null;
  onSelectHour: (index: number | null) => void;
}

function shortHourLabel(timeStr: string): string {
  const parts = timeStr.split(" ");
  return parts[1] ? parts[1].slice(0, 5) : timeStr;
}

export function DriestWindowScrubber({
  hourly,
  driestWindow,
  selectedHourIndex,
  onSelectHour,
}: DriestWindowScrubberProps) {
  const hours = hourly.slice(0, 12);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const maxPrecip = Math.max(
    1.5,
    ...hours.map((h) => h.precip_mm)
  );

  const updateFromPointer = (clientX: number) => {
    const el = trackRef.current;
    if (!el || hours.length === 0) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(
      0,
      Math.min(0.9999, (clientX - rect.left) / rect.width)
    );
    const idx = Math.floor(ratio * hours.length);
    onSelectHour(idx);
  };

  return (
    <div className="glass-card rounded-3xl p-5 sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-teal-500/15 text-teal-300">
              <Compass className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-semibold tracking-tight text-slate-100">
                Driest Window Scrubber (Next 12 Hours)
              </h2>
              <p className="text-xs text-slate-400">
                Drag or tap any hour to preview commute conditions &amp; risk
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/12 px-3 py-1 text-xs font-medium text-emerald-300">
            <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
            {driestWindow.summary}
          </div>

          <span className="rounded-full border border-slate-700/80 bg-slate-900/75 px-2.5 py-1 text-[11px] font-medium tabular-nums text-slate-300">
            {driestWindow.start_index === 0
              ? "Optimal window open now"
              : `Starts in ~${driestWindow.start_index}h`}
          </span>

          {selectedHourIndex !== null && (
            <button
              type="button"
              onClick={() => onSelectHour(null)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-cyan-400/35 bg-cyan-500/15 px-3 py-1 text-xs font-medium text-cyan-200 transition-colors hover:bg-cyan-500/25"
            >
              <RotateCcw className="h-3 w-3" />
              Back to Live
            </button>
          )}
        </div>
      </div>

      {/* Interactive Scrubber Track */}
      <div
        ref={trackRef}
        onPointerDown={(e) => {
          setDragging(true);
          e.currentTarget.setPointerCapture(e.pointerId);
          updateFromPointer(e.clientX);
        }}
        onPointerMove={(e) => {
          if (dragging) updateFromPointer(e.clientX);
        }}
        onPointerUp={() => setDragging(false)}
        onPointerCancel={() => setDragging(false)}
        className="mt-5 grid cursor-ew-resize select-none grid-cols-6 gap-1.5 sm:grid-cols-12 sm:gap-2"
      >
        {hours.map((h, idx) => {
          const isDriest =
            idx === driestWindow.start_index || idx === driestWindow.end_index;
          const isSelected = selectedHourIndex === idx;
          const barHeightPct = Math.max(
            12,
            Math.round((h.precip_mm / maxPrecip) * 100)
          );

          return (
            <button
              key={h.time_epoch}
              type="button"
              onClick={() => onSelectHour(idx)}
              className={`group relative flex flex-col items-center rounded-2xl border p-2 transition-colors ${
                isSelected
                  ? "border-cyan-400/70 bg-cyan-500/15 shadow-[0_0_20px_rgba(34,211,238,0.18)]"
                  : isDriest
                  ? "border-emerald-500/40 bg-emerald-500/10 hover:border-emerald-400/60"
                  : "border-slate-800/80 bg-slate-950/40 hover:border-slate-700"
              }`}
            >
              {isDriest && (
                <span className="mb-1 rounded-full bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-emerald-300">
                  Best
                </span>
              )}
              {!isDriest && <span className="mb-1 h-[17px]" />}

              {/* Precipitation Bar */}
              <div className="flex h-20 w-full items-end justify-center px-1">
                <motion.div
                  initial={{ height: 0 }}
                  animate={{ height: `${barHeightPct}%` }}
                  transition={{ type: "spring", stiffness: 220, damping: 24 }}
                  className={`w-full max-w-[18px] rounded-t-lg ${
                    isSelected
                      ? "bg-gradient-to-t from-cyan-500 to-teal-300"
                      : isDriest
                      ? "bg-gradient-to-t from-emerald-500/75 to-emerald-300/90"
                      : h.precip_mm >= 4
                      ? "bg-gradient-to-t from-rose-500/75 to-amber-400/80"
                      : "bg-gradient-to-t from-cyan-600/60 to-cyan-400/70"
                  }`}
                />
              </div>

              <div className="mt-2 text-center">
                <div className="tabular-nums text-[11px] font-semibold text-slate-200">
                  {shortHourLabel(h.time)}
                </div>
                <div className="tabular-nums text-[10px] text-cyan-300/90">
                  {h.precip_mm.toFixed(1)}mm
                </div>
                <div className="tabular-nums text-[10px] text-slate-400">
                  {Math.round(h.temp_c)}°C
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Active Scrubber Readout Strip */}
      {selectedHourIndex !== null && hours[selectedHourIndex] && (
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-cyan-500/25 bg-cyan-500/10 px-4 py-2.5 text-xs"
        >
          <div className="flex items-center gap-3">
            <span className="font-semibold text-cyan-200">
              Previewing {shortHourLabel(hours[selectedHourIndex].time)}
            </span>
            <span className="text-slate-300">
              {hours[selectedHourIndex].condition.text}
            </span>
          </div>
          <div className="flex items-center gap-4 tabular-nums text-slate-200">
            <span className="inline-flex items-center gap-1">
              <CloudRain className="h-3.5 w-3.5 text-cyan-300" />
              {hours[selectedHourIndex].precip_mm.toFixed(1)} mm (
              {hours[selectedHourIndex].chance_of_rain}%)
            </span>
            <span className="inline-flex items-center gap-1">
              <Wind className="h-3.5 w-3.5 text-teal-300" />
              {hours[selectedHourIndex].wind_kph.toFixed(0)} km/h
            </span>
          </div>
        </motion.div>
      )}
    </div>
  );
}
