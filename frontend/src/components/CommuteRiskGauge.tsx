"use client";

import { motion } from "motion/react";
import { Bike, Car, Clock, ShieldAlert, Sparkles } from "lucide-react";
import { AnimatedNumber } from "@/components/AnimatedNumber";
import type { TwoWheelerRisk } from "@/types/weather";

interface CommuteRiskGaugeProps {
  twoWheelerRisk: TwoWheelerRisk;
  twoWheelerAdvice: string;
  cabSurgeLikelihood: number;
  cabSurgeLabel: string;
  overallVerdict: string;
  isRushHour: boolean;
  istTime: string;
  isPreview?: boolean;
}

const RISK_STYLES: Record<
  TwoWheelerRisk,
  { badge: string; ring: string; glow: string }
> = {
  Low: {
    badge: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
    ring: "#10B981",
    glow: "shadow-emerald-500/15",
  },
  Moderate: {
    badge: "border-amber-500/40 bg-amber-500/15 text-amber-300",
    ring: "#F59E0B",
    glow: "shadow-amber-500/15",
  },
  High: {
    badge: "border-orange-500/40 bg-orange-500/15 text-orange-300",
    ring: "#F97316",
    glow: "shadow-orange-500/20",
  },
  Severe: {
    badge: "border-rose-500/50 bg-rose-500/20 text-rose-300",
    ring: "#F43F5E",
    glow: "shadow-rose-500/25",
  },
};

function verdictStyle(verdict: string) {
  if (verdict.includes("Work From Home")) {
    return "border-rose-500/40 bg-rose-500/15 text-rose-200";
  }
  if (verdict.includes("Wait")) {
    return "border-amber-500/40 bg-amber-500/15 text-amber-200";
  }
  return "border-cyan-400/40 bg-cyan-500/15 text-cyan-200";
}

export function CommuteRiskGauge({
  twoWheelerRisk,
  twoWheelerAdvice,
  cabSurgeLikelihood,
  cabSurgeLabel,
  overallVerdict,
  isRushHour,
  istTime,
  isPreview = false,
}: CommuteRiskGaugeProps) {
  const style = RISK_STYLES[twoWheelerRisk];
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const clampedSurge = Math.max(0, Math.min(100, cabSurgeLikelihood));
  const strokeDashoffset =
    circumference - (clampedSurge / 100) * circumference;

  const gaugeColor =
    clampedSurge >= 70
      ? "#F43F5E"
      : clampedSurge >= 40
      ? "#F59E0B"
      : "#22D3EE";

  return (
    <div className="glass-card rounded-3xl p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-300">
            <ShieldAlert className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-sm font-semibold tracking-tight text-slate-100">
              Commute Risk Index
            </h2>
            <p className="text-xs text-slate-400">
              {isPreview ? "Forecast Hour Simulation" : `Live IST • ${istTime}`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {isRushHour && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[11px] font-medium text-amber-300">
              <Clock className="h-3 w-3" />
              Rush Hour
            </span>
          )}
          <motion.span
            key={overallVerdict}
            initial={{ scale: 0.92, opacity: 0.7 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: "spring", stiffness: 280, damping: 22 }}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${verdictStyle(
              overallVerdict
            )}`}
          >
            <Sparkles className="h-3 w-3" />
            {overallVerdict}
          </motion.span>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-1 items-center gap-5 sm:grid-cols-[140px_1fr]">
        {/* Animated Radial Cab Surge Gauge */}
        <div className="relative mx-auto flex h-32 w-32 items-center justify-center">
          <svg className="h-32 w-32 -rotate-90" viewBox="0 0 128 128">
            <circle
              cx="64"
              cy="64"
              r={radius}
              fill="none"
              stroke="rgba(148, 163, 184, 0.14)"
              strokeWidth="10"
            />
            <motion.circle
              cx="64"
              cy="64"
              r={radius}
              fill="none"
              stroke={gaugeColor}
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={circumference}
              initial={{ strokeDashoffset: circumference }}
              animate={{ strokeDashoffset }}
              transition={{ type: "spring", stiffness: 110, damping: 18 }}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
              Cab Surge
            </span>
            <AnimatedNumber
              value={clampedSurge}
              suffix="%"
              className="text-2xl font-bold text-slate-50"
            />
            <span className="text-[11px] font-medium text-slate-300">
              {cabSurgeLabel}
            </span>
          </div>
        </div>

        {/* Two-Wheeler & Advisory Breakdown */}
        <div className="space-y-3">
          <div className="flex items-center justify-between rounded-2xl border border-slate-800/80 bg-slate-950/45 px-3.5 py-2.5">
            <div className="flex items-center gap-2.5">
              <Bike className="h-4 w-4 text-cyan-300" />
              <span className="text-xs font-medium text-slate-300">
                Two-Wheeler Risk
              </span>
            </div>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${style.badge}`}
            >
              {twoWheelerRisk}
            </span>
          </div>

          <div className="flex items-center justify-between rounded-2xl border border-slate-800/80 bg-slate-950/45 px-3.5 py-2.5">
            <div className="flex items-center gap-2.5">
              <Car className="h-4 w-4 text-amber-300" />
              <span className="text-xs font-medium text-slate-300">
                Ride-Hailing Demand
              </span>
            </div>
            <span className="tabular-nums text-xs font-semibold text-slate-200">
              {cabSurgeLabel} ({clampedSurge}/100)
            </span>
          </div>

          <p className="rounded-2xl border border-slate-800/60 bg-slate-900/50 px-3.5 py-2.5 text-xs leading-relaxed text-slate-300">
            {twoWheelerAdvice}
          </p>
        </div>
      </div>
    </div>
  );
}
