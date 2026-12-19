"use client";

import { motion } from "motion/react";
import { Activity, CloudRain, MapPin } from "lucide-react";
import type { MetroSummary, TwoWheelerRisk } from "@/types/weather";

interface MetroPulseStripProps {
  metros: MetroSummary[];
  activeCity: string;
  onSelectCity: (city: string) => void;
}

const RISK_DOT: Record<TwoWheelerRisk, string> = {
  Low: "bg-emerald-400",
  Moderate: "bg-amber-400",
  High: "bg-orange-400",
  Severe: "bg-rose-500",
};

const RISK_TEXT: Record<TwoWheelerRisk, string> = {
  Low: "text-emerald-300",
  Moderate: "text-amber-300",
  High: "text-orange-300",
  Severe: "text-rose-300",
};

export function MetroPulseStrip({
  metros,
  activeCity,
  onSelectCity,
}: MetroPulseStripProps) {
  if (metros.length === 0) return null;

  return (
    <section aria-label="All-India Metro Pulse Matrix" className="mt-4">
      <div className="mb-2 flex items-center justify-between px-1">
        <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
          <Activity className="h-3.5 w-3.5 text-cyan-400" />
          All-India Metro Pulse
        </div>
        <span className="text-[11px] text-slate-500">
          Tap any metro to switch radar
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
        {metros.map((m) => {
          const isActive = m.city.toLowerCase() === activeCity.toLowerCase();
          return (
            <button
              key={m.city}
              type="button"
              onClick={() => onSelectCity(m.city)}
              className={`relative cursor-pointer rounded-2xl border p-3 text-left transition ${
                isActive
                  ? "border-cyan-400/60 bg-cyan-500/12 shadow-[0_0_24px_rgba(34,211,238,0.14)]"
                  : "border-slate-800/80 bg-slate-900/55 hover:border-slate-700"
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="metroMatrixHighlight"
                  transition={{ type: "spring", stiffness: 350, damping: 28 }}
                  className="pointer-events-none absolute inset-0 rounded-2xl ring-1 ring-cyan-400/35"
                />
              )}

              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-bold text-slate-100">
                  {m.city}
                </span>
                <span className="tabular-nums text-xs font-semibold text-slate-200">
                  {Math.round(m.temp_c)}°C
                </span>
              </div>

              <div className="mt-1.5 flex items-center justify-between text-[11px]">
                <span
                  className={`inline-flex items-center gap-1 font-medium ${
                    RISK_TEXT[m.two_wheeler_risk]
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      RISK_DOT[m.two_wheeler_risk]
                    }`}
                  />
                  {m.two_wheeler_risk}
                </span>
                <span className="tabular-nums text-slate-400">
                  Surge {m.cab_surge_likelihood}%
                </span>
              </div>

              <div className="mt-1.5 flex items-center justify-between border-t border-slate-800/70 pt-1.5 text-[10px] text-slate-400 tabular-nums">
                <span className="inline-flex items-center gap-1">
                  <CloudRain className="h-3 w-3 text-cyan-400" />
                  {m.precip_mm.toFixed(1)}mm
                </span>
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3 w-3 text-amber-400" />
                  {m.active_pins} pins
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
