"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { Bike, Car, CheckCircle2, Clock, TrainFront } from "lucide-react";
import { AnimatedNumber } from "@/components/AnimatedNumber";
import type { TwoWheelerRisk } from "@/types/weather";

type CommuteMode = "two_wheeler" | "cab" | "metro";

interface CommuteAdvisorProps {
  city: string;
  precipMm: number;
  windKph: number;
  visKm: number;
  cabSurgeLikelihood: number;
  twoWheelerRisk: TwoWheelerRisk;
}

const MODES: { id: CommuteMode; label: string; icon: typeof Bike }[] = [
  { id: "two_wheeler", label: "Two-Wheeler", icon: Bike },
  { id: "cab", label: "Cab / Auto", icon: Car },
  { id: "metro", label: "Metro + Walk", icon: TrainFront },
];

const DISTANCES = [5, 15, 25] as const;

const READINESS_ITEMS = [
  "Rain Shell / Poncho",
  "Waterproof Phone Pouch",
  "Metro Backup Route",
  "Fuel / Charge > 40%",
] as const;

export function CommuteAdvisor({
  city,
  precipMm,
  windKph,
  visKm,
  cabSurgeLikelihood,
  twoWheelerRisk,
}: CommuteAdvisorProps) {
  const [mode, setMode] = useState<CommuteMode>("two_wheeler");
  const [distanceKm, setDistanceKm] = useState<(typeof DISTANCES)[number]>(15);
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({});

  const toggleItem = (item: string) => {
    setCheckedItems((prev) => ({ ...prev, [item]: !prev[item] }));
  };

  const completedCount = READINESS_ITEMS.filter((i) => checkedItems[i]).length;
  const readinessPct = Math.round(
    (completedCount / READINESS_ITEMS.length) * 100
  );

  const baseMins =
    mode === "metro" ? distanceKm * 2.1 : distanceKm * 2.6;
  const rainPenalty =
    mode === "metro"
      ? precipMm * 0.9
      : mode === "cab"
      ? precipMm * 3.1
      : precipMm * 2.4;
  const estDuration = Math.round(baseMins + rainPenalty);
  const extraDelay = Math.round(rainPenalty);

  const surgeMultiplier = (1 + (cabSurgeLikelihood / 100) * 1.15).toFixed(2);

  const tips: string[] =
    mode === "two_wheeler"
      ? [
          precipMm >= 2
            ? "Waterproof shell & clear anti-fog visor recommended"
            : "Light windbreaker sufficient for this stretch",
          windKph >= 25
            ? "Strong crosswinds on elevated flyovers—keep speed under 45 km/h"
            : "Crosswinds manageable on arterial roads",
          visKm < 4
            ? "Low visibility: keep hazard/tail light visible"
            : `Road visibility (${visKm.toFixed(1)} km) is clear`,
        ]
      : mode === "cab"
      ? [
          `Estimated ride-hailing surge: ~${surgeMultiplier}x normal fare`,
          precipMm >= 4
            ? "Expect +15–25 min pickup wait near IT corridors & stations"
            : "Normal driver availability expected",
          "Prefer main arterial roads over low-lying underpasses",
        ]
      : [
          `Metro bypasses ${city} road waterlogging—only last-mile walk affected`,
          precipMm >= 1.5
            ? "Carry a compact umbrella for station-to-office walk"
            : "Dry last-mile walk conditions",
          "Fastest predictable ETA during monsoon rush",
        ];

  return (
    <div className="glass-card rounded-3xl p-5 sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-semibold tracking-tight text-slate-100">
            Interactive Trip &amp; Mode Simulator
          </h2>
          <p className="text-xs text-slate-400">
            Compare ETA, surge impact, and gear checklist for {city}
          </p>
        </div>

        {/* Distance Pills */}
        <div className="flex items-center gap-1 rounded-2xl border border-slate-800 bg-slate-950/50 p-1">
          {DISTANCES.map((d) => {
            const active = distanceKm === d;
            return (
              <button
                key={d}
                type="button"
                onClick={() => setDistanceKm(d)}
                className={`relative cursor-pointer rounded-xl px-2.5 py-1 text-xs font-medium tabular-nums transition ${
                  active ? "text-cyan-200" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="distancePill"
                    transition={{ type: "spring", stiffness: 360, damping: 28 }}
                    className="absolute inset-0 rounded-xl border border-cyan-400/40 bg-cyan-500/20"
                  />
                )}
                <span className="relative z-10">{d} km</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="mt-4 grid grid-cols-3 gap-2">
        {MODES.map((m) => {
          const Icon = m.icon;
          const active = mode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => setMode(m.id)}
              className={`relative flex cursor-pointer items-center justify-center gap-2 rounded-2xl border px-3 py-2.5 text-xs font-semibold transition ${
                active
                  ? "border-cyan-400/50 text-cyan-100"
                  : "border-slate-800/80 bg-slate-950/40 text-slate-400 hover:text-slate-200"
              }`}
            >
              {active && (
                <motion.span
                  layoutId="commuteModePill"
                  transition={{ type: "spring", stiffness: 360, damping: 28 }}
                  className="absolute inset-0 rounded-2xl bg-gradient-to-r from-cyan-500/20 to-teal-500/15"
                />
              )}
              <Icon className="relative z-10 h-4 w-4" />
              <span className="relative z-10 hidden sm:inline">{m.label}</span>
            </button>
          );
        })}
      </div>

      {/* Live Output Strip */}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="flex items-center justify-between rounded-2xl border border-slate-800/80 bg-slate-950/50 px-4 py-3 lg:col-span-5">
          <div>
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <Clock className="h-3.5 w-3.5 text-cyan-300" />
              Estimated Trip Time
            </div>
            <div className="mt-1 text-2xl font-bold text-slate-50">
              <AnimatedNumber value={estDuration} suffix=" mins" />
            </div>
            <div className="text-[11px] text-amber-300/90 tabular-nums">
              +{extraDelay} min weather delay •{" "}
              {mode === "two_wheeler"
                ? `${twoWheelerRisk} Risk`
                : mode === "cab"
                ? `${surgeMultiplier}x Surge`
                : "On-Time"}
            </div>
          </div>
        </div>

        <ul className="space-y-1.5 rounded-2xl border border-slate-800/70 bg-slate-950/35 px-4 py-3 text-xs text-slate-300 lg:col-span-7">
          {tips.map((tip) => (
            <li key={tip} className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-400" />
              <span>{tip}</span>
            </li>
          ))}
        </ul>
      </div>

      {/* Interactive Commuter Readiness Checklist */}
      <div className="mt-4 rounded-2xl border border-slate-800/75 bg-slate-950/40 p-3.5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-slate-200">
            Monsoon Gear &amp; Route Readiness
          </span>
          <span
            className={`tabular-nums font-semibold ${
              readinessPct === 100 ? "text-emerald-300" : "text-cyan-300"
            }`}
          >
            {readinessPct}% Ready
          </span>
        </div>

        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800/90">
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: `${readinessPct}%` }}
            transition={{ type: "spring", stiffness: 260, damping: 24 }}
            className={`h-full rounded-full ${
              readinessPct === 100
                ? "bg-gradient-to-r from-emerald-400 to-teal-300"
                : "bg-gradient-to-r from-cyan-500 to-teal-400"
            }`}
          />
        </div>

        <div className="mt-2.5 flex flex-wrap gap-2">
          {READINESS_ITEMS.map((item) => {
            const done = !!checkedItems[item];
            return (
              <button
                key={item}
                type="button"
                onClick={() => toggleItem(item)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium transition ${
                  done
                    ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-200"
                    : "border-slate-800 bg-slate-900/70 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                }`}
              >
                <CheckCircle2
                  className={`h-3 w-3 ${
                    done ? "text-emerald-400" : "text-slate-600"
                  }`}
                />
                {item}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
