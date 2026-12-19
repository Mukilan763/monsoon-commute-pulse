"use client";

import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Crosshair, Loader2, MapPin, Send, X } from "lucide-react";
import type { PinSeverity } from "@/types/weather";

interface DropPinModalProps {
  open: boolean;
  city: string;
  initialLat: number;
  initialLng: number;
  onClose: () => void;
  onSubmit: (payload: {
    lat: number;
    lng: number;
    city: string;
    severity: PinSeverity;
    note?: string;
  }) => Promise<void>;
}

const SEVERITY_OPTIONS: {
  value: PinSeverity;
  label: string;
  desc: string;
  ring: string;
  dot: string;
}[] = [
  {
    value: "ankle_deep",
    label: "Ankle-Deep",
    desc: "Slow traffic, passable with caution",
    ring: "border-amber-500/60 bg-amber-500/15 text-amber-200",
    dot: "bg-amber-400",
  },
  {
    value: "traffic_stalled",
    label: "Traffic Stalled",
    desc: "Knee-deep / road blocked or diverted",
    ring: "border-rose-500/60 bg-rose-500/15 text-rose-200",
    dot: "bg-rose-500",
  },
  {
    value: "clear",
    label: "Clear Road",
    desc: "Drained & smooth for two-wheelers",
    ring: "border-emerald-500/60 bg-emerald-500/15 text-emerald-200",
    dot: "bg-emerald-400",
  },
];

export function DropPinModal({
  open,
  city,
  initialLat,
  initialLng,
  onClose,
  onSubmit,
}: DropPinModalProps) {
  const [severity, setSeverity] = useState<PinSeverity>("ankle_deep");
  const [note, setNote] = useState("");
  const [lat, setLat] = useState(initialLat);
  const [lng, setLng] = useState(initialLng);
  const [submitting, setSubmitting] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLat(initialLat);
    setLng(initialLng);
    setError(null);
  }, [initialLat, initialLng, open]);

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setError("Geolocation is not supported by your browser.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(Number(pos.coords.latitude.toFixed(5)));
        setLng(Number(pos.coords.longitude.toFixed(5)));
        setLocating(false);
      },
      () => {
        setError("Unable to access GPS location; using map coordinates.");
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 6000 }
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit({
        lat,
        lng,
        city,
        severity,
        note: note.trim() || undefined,
      });
      setNote("");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit pin");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/70 p-4 backdrop-blur-sm sm:items-center"
        >
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.97 }}
            transition={{ type: "spring", stiffness: 320, damping: 26 }}
            className="glass-card w-full max-w-md rounded-3xl p-6"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-300">
                  <MapPin className="h-4 w-4" />
                </span>
                <div>
                  <h3 className="text-base font-semibold text-slate-100">
                    Drop Waterlogging Pulse
                  </h3>
                  <p className="text-xs text-slate-400">
                    Live broadcast to {city} commuters (2h TTL)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="cursor-pointer rounded-xl p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              {/* 1-tap Severity Picker */}
              <div className="grid grid-cols-1 gap-2">
                {SEVERITY_OPTIONS.map((opt) => {
                  const active = severity === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setSeverity(opt.value)}
                      className={`flex cursor-pointer items-center justify-between rounded-2xl border px-3.5 py-2.5 text-left transition-all ${
                        active
                          ? opt.ring
                          : "border-slate-800 bg-slate-900/50 text-slate-300 hover:border-slate-700"
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <span className={`h-2.5 w-2.5 rounded-full ${opt.dot}`} />
                        <div>
                          <div className="text-sm font-medium">{opt.label}</div>
                          <div className="text-[11px] opacity-75">{opt.desc}</div>
                        </div>
                      </div>
                      {active && (
                        <span className="text-[11px] font-semibold uppercase tracking-wider">
                          Selected
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Coordinates + GPS */}
              <div className="flex items-center justify-between rounded-2xl border border-slate-800 bg-slate-950/50 px-3.5 py-2.5 text-xs">
                <span className="font-mono tabular-nums text-slate-300">
                  {lat.toFixed(4)}, {lng.toFixed(4)}
                </span>
                <button
                  type="button"
                  onClick={handleUseGps}
                  disabled={locating}
                  className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-cyan-300 hover:text-cyan-200 disabled:opacity-50"
                >
                  {locating ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Crosshair className="h-3.5 w-3.5" />
                  )}
                  Use GPS
                </button>
              </div>

              {/* Optional Short Note */}
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Road / Landmark Note (optional)
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="e.g., Silk Board flyover ramp waterlogged"
                  className="w-full rounded-2xl border border-slate-800 bg-slate-950/60 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-500/50 focus:outline-none"
                />
              </div>

              {error && (
                <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-500 to-teal-500 px-4 py-3 text-sm font-semibold text-slate-950 shadow-lg shadow-cyan-500/20 transition hover:brightness-110 disabled:opacity-60"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                Broadcast Pulse Pin
              </button>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
