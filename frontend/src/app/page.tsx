"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { motion, AnimatePresence, MotionConfig } from "motion/react";
import {
  AlertTriangle,
  CloudLightning,
  CloudRain,
  Droplets,
  Eye,
  Gauge,
  LocateFixed,
  RefreshCw,
  Thermometer,
  Wind,
} from "lucide-react";
import { WeatherCanvas, type AppTheme } from "@/components/WeatherCanvas";
import { ThemeSwitcher } from "@/components/ThemeSwitcher";
import { ShareBriefMenu } from "@/components/ShareBriefMenu";
import { AnimatedNumber } from "@/components/AnimatedNumber";
import { CitySwitcher } from "@/components/CitySwitcher";
import { CommuteRiskGauge } from "@/components/CommuteRiskGauge";
import { DriestWindowScrubber } from "@/components/DriestWindowScrubber";
import { DropPinModal } from "@/components/DropPinModal";

const WaterloggingMap = dynamic(
  () =>
    import("@/components/WaterloggingMap").then((m) => m.WaterloggingMap),
  {
    ssr: false,
    loading: () => (
      <div className="glass-card flex h-[480px] items-center justify-center rounded-3xl text-xs text-slate-400">
        Loading 3D Waterlogging Radar…
      </div>
    ),
  }
);
import { TiltCard } from "@/components/TiltCard";
import { CommuteAdvisor } from "@/components/CommuteAdvisor";
import { MetroPulseStrip } from "@/components/MetroPulseStrip";
import {
  confirmPin,
  createPin,
  fetchMetros,
  fetchPins,
  fetchWeather,
  getPinsWsUrl,
  resolvePin,
} from "@/lib/api";
import type {
  MetroSummary,
  PinBroadcastMessage,
  PinSeverity,
  WaterloggingPin,
  WeatherResponse,
} from "@/types/weather";

type StormPreset = "live" | "shower" | "cloudburst" | "cyclone";

const STORM_PRESETS: Record<
  StormPreset,
  {
    label: string;
    precip_mm: number;
    wind_kph: number;
    vis_km: number;
    condition: string;
    two_wheeler_risk: "Moderate" | "High" | "Severe";
    advice: string;
    surge: number;
    surge_label: string;
    verdict: string;
  } | null
> = {
  live: null,
  shower: {
    label: "Moderate Shower",
    precip_mm: 3.8,
    wind_kph: 26,
    vis_km: 4.5,
    condition: "Simulated Moderate Monsoon",
    two_wheeler_risk: "High",
    advice: "Hydroplaning risk on arterial roads; avoid flyovers & wear high-vis gear",
    surge: 68,
    surge_label: "Rising",
    verdict: "Wait 30–60 Mins",
  },
  cloudburst: {
    label: "Cloudburst",
    precip_mm: 12.5,
    wind_kph: 42,
    vis_km: 2.2,
    condition: "Simulated Heavy Cloudburst",
    two_wheeler_risk: "Severe",
    advice: "Severe waterlogging & low visibility; avoid flyovers and underpasses",
    surge: 94,
    surge_label: "High Surge Likely",
    verdict: "Work From Home / Delay",
  },
  cyclone: {
    label: "Cyclone Squall",
    precip_mm: 24.0,
    wind_kph: 64,
    vis_km: 1.4,
    condition: "Simulated Cyclonic Squall",
    two_wheeler_risk: "Severe",
    advice: "Extreme crosswinds & flash flooding; suspend non-essential travel",
    surge: 100,
    surge_label: "High Surge Likely",
    verdict: "Work From Home / Delay",
  },
};

export default function HomePage() {
  const [city, setCity] = useState("Chennai");
  const [weather, setWeather] = useState<WeatherResponse | null>(null);
  const [metros, setMetros] = useState<MetroSummary[]>([]);
  const [pins, setPins] = useState<WaterloggingPin[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedHourIndex, setSelectedHourIndex] = useState<number | null>(
    null
  );
  const [stormPreset, setStormPreset] = useState<StormPreset>("live");
  const [theme, setTheme] = useState<AppTheme>("slate");
  const [wsConnected, setWsConnected] = useState(false);

  const [dropModalOpen, setDropModalOpen] = useState(false);
  const [dropCoords, setDropCoords] = useState({ lat: 13.0827, lng: 80.2707 });
  const [userCoords, setUserCoords] = useState<{
    lat: number;
    lng: number;
  } | null>(null);
  const [locationStatus, setLocationStatus] = useState<
    "detecting" | "granted" | "denied" | "manual"
  >("detecting");
  const geoAttemptedRef = useRef(false);
  const skipNextCityLoadRef = useRef(false);

  const activeCityRef = useRef(city);
  useEffect(() => {
    activeCityRef.current = city;
  }, [city]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("mcp_theme") as AppTheme | null;
      if (saved === "slate" || saved === "amber" || saved === "neon") {
        setTheme(saved);
        document.documentElement.dataset.theme = saved;
      }
    } catch {
      // Ignore storage access errors
    }
  }, []);

  const handleThemeChange = (next: AppTheme) => {
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("mcp_theme", next);
    } catch {
      // Ignore storage access errors
    }
  };

  const loadCityData = useCallback(async (targetCity: string) => {
    setLoading(true);
    setError(null);
    setSelectedHourIndex(null);
    try {
      const weatherData = await fetchWeather(targetCity);
      const [pinData, metroData] = await Promise.all([
        fetchPins(
          weatherData.location.name,
          weatherData.location.lat,
          weatherData.location.lon
        ).catch(() => [] as WaterloggingPin[]),
        fetchMetros().catch(() => [] as MetroSummary[]),
      ]);
      setWeather(weatherData);
      setPins(pinData);
      if (metroData.length > 0) setMetros(metroData);
      setDropCoords({
        lat: weatherData.location.lat,
        lng: weatherData.location.lon,
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to connect to Monsoon & Commute Pulse backend."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const detectAndLoadUserLocation = useCallback(() => {
    if (typeof window === "undefined" || !navigator.geolocation) {
      setLocationStatus("denied");
      loadCityData("Chennai");
      return;
    }

    setLocationStatus("detecting");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const coordQuery = `${pos.coords.latitude.toFixed(
          4
        )},${pos.coords.longitude.toFixed(4)}`;
        setUserCoords({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
        setLocationStatus("granted");
        setLoading(true);
        setError(null);
        setSelectedHourIndex(null);
        setStormPreset("live");
        try {
          const weatherData = await fetchWeather(coordQuery);
          const resolvedCity = weatherData.location.name;
          const [pinData, metroData] = await Promise.all([
            fetchPins(
              resolvedCity,
              weatherData.location.lat,
              weatherData.location.lon
            ).catch(() => [] as WaterloggingPin[]),
            fetchMetros().catch(() => [] as MetroSummary[]),
          ]);
          if (resolvedCity.toLowerCase() !== activeCityRef.current.toLowerCase()) {
            skipNextCityLoadRef.current = true;
          }
          setCity(resolvedCity);
          setWeather(weatherData);
          setPins(pinData);
          if (metroData.length > 0) setMetros(metroData);
          setDropCoords({
            lat: weatherData.location.lat,
            lng: weatherData.location.lon,
          });
        } catch (err) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load weather for your location."
          );
        } finally {
          setLoading(false);
        }
      },
      () => {
        setLocationStatus("denied");
        loadCityData("Chennai");
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 300000 }
    );
  }, [loadCityData]);

  useEffect(() => {
    if (!geoAttemptedRef.current) {
      geoAttemptedRef.current = true;
      detectAndLoadUserLocation();
      return;
    }
    if (skipNextCityLoadRef.current) {
      skipNextCityLoadRef.current = false;
      return;
    }
    loadCityData(city);
  }, [city, loadCityData, detectAndLoadUserLocation]);

  // Keep All-India Metro Pulse pin count synced with live pins for the active city
  useEffect(() => {
    if (!weather) return;
    const activeName = weather.location.name.toLowerCase();
    setMetros((prev) =>
      prev.map((m) =>
        m.city.toLowerCase() === activeName
          ? { ...m, active_pins: pins.length }
          : m
      )
    );
  }, [pins.length, weather]);

  // WebSocket live waterlogging pins stream with auto-reconnect
  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let disposed = false;
    let attempt = 0;

    const connect = () => {
      if (disposed) return;
      const wsUrl = getPinsWsUrl();
      if (!wsUrl) return;
      try {
        ws = new WebSocket(wsUrl);
      } catch {
        scheduleReconnect();
        return;
      }

      ws.onopen = () => {
        attempt = 0;
        setWsConnected(true);
      };

      ws.onmessage = (event) => {
        try {
          const msg: PinBroadcastMessage = JSON.parse(event.data);
          if (msg.event === "pin_created" && msg.pin) {
            if (
              msg.pin.city.toLowerCase() ===
              activeCityRef.current.toLowerCase()
            ) {
              setPins((prev) => {
                if (prev.some((p) => p.id === msg.pin.id)) return prev;
                return [msg.pin, ...prev];
              });
            }
          } else if (msg.event === "pin_updated" && msg.pin) {
            setPins((prev) =>
              prev.map((p) => (p.id === msg.pin.id ? msg.pin : p))
            );
          }
        } catch {
          // Ignore malformed WS frames
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        scheduleReconnect();
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    const scheduleReconnect = () => {
      if (disposed) return;
      const delay = Math.min(10000, 1200 * Math.pow(1.6, attempt));
      attempt += 1;
      reconnectTimer = setTimeout(connect, delay);
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, []);

  const activeHour = useMemo(() => {
    if (!weather || selectedHourIndex === null) return null;
    return weather.hourly[selectedHourIndex] ?? null;
  }, [weather, selectedHourIndex]);

  const stormOverride = STORM_PRESETS[stormPreset];

  const heroPrecip = stormOverride
    ? stormOverride.precip_mm
    : activeHour
    ? activeHour.precip_mm
    : weather?.current.precip_mm ?? 0;
  const heroWind = stormOverride
    ? stormOverride.wind_kph
    : activeHour
    ? activeHour.wind_kph
    : weather?.current.wind_kph ?? 10;
  const heroTemp = activeHour
    ? activeHour.temp_c
    : weather?.current.temp_c ?? 28;
  const heroFeelsLike = activeHour
    ? activeHour.feelslike_c
    : weather?.current.feelslike_c ?? 30;
  const heroVis = stormOverride
    ? stormOverride.vis_km
    : activeHour
    ? activeHour.vis_km
    : weather?.current.vis_km ?? 6;
  const heroHumidity = stormOverride
    ? 96
    : activeHour
    ? activeHour.humidity
    : weather?.current.humidity ?? 80;
  const heroCondition = stormOverride
    ? stormOverride.condition
    : activeHour
    ? activeHour.condition.text
    : weather?.current.condition.text ?? "Monsoon Pulse";

  const activeRisk = stormOverride
    ? {
        two_wheeler_risk: stormOverride.two_wheeler_risk,
        two_wheeler_advice: stormOverride.advice,
        cab_surge_likelihood: stormOverride.surge,
        cab_surge_label: stormOverride.surge_label,
        overall_verdict: stormOverride.verdict,
      }
    : activeHour
    ? activeHour.risk_preview
    : weather?.commute_risk;

  const handleRequestDropPin = (coords: { lat: number; lng: number }) => {
    setDropCoords(coords);
    setDropModalOpen(true);
  };

  const handleSubmitPin = async (payload: {
    lat: number;
    lng: number;
    city: string;
    severity: PinSeverity;
    note?: string;
  }) => {
    const created = await createPin(payload);
    setPins((prev) => {
      if (prev.some((p) => p.id === created.id)) return prev;
      return [created, ...prev];
    });
  };

  const handleConfirmPin = async (id: string) => {
    const updated = await confirmPin(id);
    setPins((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
  };

  const handleResolvePin = async (id: string) => {
    const updated = await resolvePin(id);
    setPins((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
  };

  const briefText =
    weather && activeRisk
      ? `${weather.location.name} Monsoon & Commute Pulse: ${Math.round(
          heroTemp
        )}°C | Rain ${heroPrecip.toFixed(1)}mm | Wind ${Math.round(
          heroWind
        )}km/h | Two-Wheeler: ${activeRisk.two_wheeler_risk} | Cab Surge: ${
          activeRisk.cab_surge_likelihood
        }% | Verdict: ${activeRisk.overall_verdict} | ${
          weather.commute_risk.driest_window.summary
        }`
      : "";

  return (
    <MotionConfig
      reducedMotion="user"
      transition={{ type: "spring", stiffness: 260, damping: 26, mass: 0.9 }}
    >
      <div className="relative min-h-screen">
      <WeatherCanvas precipMm={heroPrecip} windKph={heroWind} theme={theme} />

      <main className="relative z-10 mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        {/* Top Bar */}
        <header className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="theme-brand-badge flex h-10 w-10 items-center justify-center rounded-2xl border">
                <CloudRain className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-lg font-bold tracking-tight text-slate-50 sm:text-xl">
                  Monsoon &amp; Commute Pulse
                </h1>
                <p className="text-xs text-slate-400">
                  India Metro Weather Radar, Two-Wheeler Risk &amp; Waterlogging
                  Live Feed
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <ThemeSwitcher theme={theme} onChange={handleThemeChange} />
              <button
                type="button"
                onClick={detectAndLoadUserLocation}
                title="Detect my current location"
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 font-medium transition ${
                  locationStatus === "granted"
                    ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                    : "border-slate-700/80 bg-slate-900/75 text-slate-200 hover:border-cyan-400/50 hover:text-cyan-200"
                }`}
              >
                <LocateFixed
                  className={`h-3.5 w-3.5 ${
                    locationStatus === "detecting"
                      ? "animate-spin text-cyan-300"
                      : locationStatus === "granted"
                      ? "text-emerald-400"
                      : "text-cyan-300"
                  }`}
                />
                <span>
                  {locationStatus === "detecting"
                    ? "Locating…"
                    : locationStatus === "granted"
                    ? "My Location"
                    : "Use My Location"}
                </span>
              </button>
              {weather && (
                <>
                  <button
                    type="button"
                    onClick={() => loadCityData(city)}
                    title="Refresh live weather & road pins"
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-slate-700/80 bg-slate-900/75 px-2.5 py-1 font-medium text-slate-200 transition hover:border-cyan-400/50 hover:text-cyan-200"
                  >
                    <RefreshCw className="h-3.5 w-3.5 text-cyan-300" />
                    <span className="hidden sm:inline">Refresh</span>
                  </button>
                  <ShareBriefMenu
                    city={weather.location.name}
                    briefText={briefText}
                  />
                  <span
                    className={`rounded-full border px-3 py-1 font-medium ${
                      weather.is_mock
                        ? "border-amber-500/30 bg-amber-500/10 text-amber-300"
                        : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                    }`}
                  >
                    {weather.is_mock
                      ? "Demo Monsoon Mode"
                      : "Live WeatherAPI"}
                  </span>
                </>
              )}
            </div>
          </div>

          <CitySwitcher
            activeCity={city}
            onSelectCity={(nextCity) => {
              setLocationStatus("manual");
              setCity(nextCity);
            }}
          />
          <MetroPulseStrip
            metros={metros}
            activeCity={city}
            onSelectCity={(nextCity) => {
              setLocationStatus("manual");
              setCity(nextCity);
            }}
          />
        </header>

        {/* Severe Weather / IMD Alert Banner */}
        <AnimatePresence>
          {weather && weather.alerts.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="mt-5 rounded-2xl border border-rose-500/40 bg-gradient-to-r from-rose-950/75 via-amber-950/50 to-slate-900/80 p-4 backdrop-blur-xl"
            >
              <div className="flex items-start gap-3">
                <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-rose-500/20 text-rose-300">
                  <AlertTriangle className="h-4 w-4" />
                </span>
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-rose-300">
                      {weather.alerts[0].severity} Alert
                    </span>
                    <span className="text-sm font-semibold text-slate-100">
                      {weather.alerts[0].headline}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-slate-300">
                    {weather.alerts[0].desc || weather.alerts[0].areas}
                  </p>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Error State */}
        {error && !loading && (
          <div className="glass-card mt-6 rounded-3xl border-rose-500/30 p-8 text-center">
            <p className="text-sm font-medium text-rose-300">{error}</p>
            <p className="mt-1 text-xs text-slate-400">
              Ensure the Rust Axum backend is running on{" "}
              <code className="font-mono text-cyan-300">
                http://localhost:8080
              </code>
              .
            </p>
            <button
              type="button"
              onClick={() => loadCityData(city)}
              className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-2xl bg-cyan-500/20 px-4 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/30"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry Connection
            </button>
          </div>
        )}

        {/* Loading Skeleton */}
        {loading && (
          <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="space-y-5 lg:col-span-5">
              <div className="glass-card h-64 animate-pulse rounded-3xl bg-slate-900/60" />
              <div className="glass-card h-64 animate-pulse rounded-3xl bg-slate-900/60" />
            </div>
            <div className="lg:col-span-7">
              <div className="glass-card h-[532px] animate-pulse rounded-3xl bg-slate-900/60" />
            </div>
          </div>
        )}

        {/* Main Bento Grid */}
        {!loading && weather && activeRisk && (
          <motion.div
            key={weather.location.name}
            initial={{ opacity: 0, y: 12, filter: "blur(6px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
            className="mt-6 space-y-5"
          >
            {/* Interactive Storm Stress-Test Simulator Bar */}
            <div className="glass-card flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-2.5">
              <div className="flex items-center gap-2 text-xs">
                <CloudLightning className="h-4 w-4 text-amber-300" />
                <span className="font-semibold text-slate-200">
                  Storm Stress-Test:
                </span>
                <span className="hidden text-slate-400 sm:inline">
                  Simulate heavy monsoon impact on rain, risk &amp; ETA
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1 rounded-2xl border border-slate-800/80 bg-slate-950/50 p-1">
                {(["live", "shower", "cloudburst", "cyclone"] as StormPreset[]).map(
                  (preset) => {
                    const active = stormPreset === preset;
                    const label =
                      preset === "live"
                        ? "Live Weather"
                        : STORM_PRESETS[preset]!.label;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          setStormPreset(preset);
                          setSelectedHourIndex(null);
                        }}
                        className={`relative cursor-pointer rounded-xl px-3 py-1 text-xs font-medium transition-colors ${
                          active
                            ? preset === "live"
                              ? "text-emerald-200"
                              : "text-amber-200"
                            : "text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="stormPresetPill"
                            transition={{ type: "spring", stiffness: 380, damping: 30 }}
                            className={`absolute inset-0 rounded-xl border ${
                              preset === "live"
                                ? "border-emerald-400/50 bg-emerald-500/15"
                                : "border-amber-400/60 bg-amber-500/20"
                            }`}
                          />
                        )}
                        <span className="relative z-10">{label}</span>
                      </button>
                    );
                  }
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              {/* Left Column: Hero Weather + Commute Risk Gauge (with 3D Tilt) */}
              <div className="space-y-5 lg:col-span-5">
                <TiltCard>
                  {/* Hero Weather Card */}
                  <div className="glass-card rounded-3xl p-5 sm:p-6">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-2xl font-bold tracking-tight text-slate-50">
                          {weather.location.name}
                        </h2>
                        <span className="rounded-full border border-slate-700/80 bg-slate-800/70 px-2.5 py-0.5 text-[11px] text-slate-300">
                          {weather.location.region}
                        </span>
                        {activeHour && (
                          <span className="rounded-full border border-cyan-400/40 bg-cyan-500/15 px-2.5 py-0.5 text-[11px] font-medium text-cyan-200">
                            Simulating {activeHour.time.split(" ")[1]?.slice(0, 5)}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-sm text-cyan-300/90">
                        {heroCondition}
                      </p>
                    </div>

                    <div className="text-right">
                      <div className="text-4xl font-extrabold tracking-tight text-slate-50">
                        <AnimatedNumber value={heroTemp} suffix="°C" />
                      </div>
                      <div className="text-xs text-slate-400">
                        Feels <AnimatedNumber value={heroFeelsLike} suffix="°C" />
                      </div>
                    </div>
                  </div>

                  {/* Key Metrics Grid */}
                  <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-2xl border border-slate-800/80 bg-slate-950/45 p-3">
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                        <CloudRain className="h-3.5 w-3.5 text-cyan-400" />
                        Rain
                      </div>
                      <div className="mt-1 text-base font-semibold text-slate-100">
                        <AnimatedNumber value={heroPrecip} decimals={1} suffix=" mm" />
                      </div>
                    </div>

                    <div className="rounded-2xl border border-slate-800/80 bg-slate-950/45 p-3">
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                        <Wind className="h-3.5 w-3.5 text-teal-400" />
                        Wind
                      </div>
                      <div className="mt-1 text-base font-semibold text-slate-100">
                        <AnimatedNumber value={heroWind} suffix=" km/h" />
                      </div>
                    </div>

                    <div className="rounded-2xl border border-slate-800/80 bg-slate-950/45 p-3">
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                        <Eye className="h-3.5 w-3.5 text-sky-400" />
                        Visibility
                      </div>
                      <div className="mt-1 text-base font-semibold text-slate-100">
                        <AnimatedNumber value={heroVis} decimals={1} suffix=" km" />
                      </div>
                    </div>

                    <div className="rounded-2xl border border-slate-800/80 bg-slate-950/45 p-3">
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                        <Droplets className="h-3.5 w-3.5 text-indigo-400" />
                        Humidity
                      </div>
                      <div className="mt-1 text-base font-semibold text-slate-100">
                        <AnimatedNumber value={heroHumidity} suffix="%" />
                      </div>
                    </div>
                  </div>

                  {/* AQI & Local Time Strip */}
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-3 text-xs text-slate-400">
                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                      <Thermometer className="h-3.5 w-3.5 text-slate-400" />
                      Local: {weather.location.localtime}
                    </span>
                    {weather.current.aqi?.pm2_5 != null && (
                      <span className="inline-flex items-center gap-1.5 tabular-nums">
                        <Gauge className="h-3.5 w-3.5 text-amber-300" />
                        PM2.5: {weather.current.aqi.pm2_5.toFixed(1)} µg/m³
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            weather.current.aqi.pm2_5 <= 30
                              ? "bg-emerald-500/15 text-emerald-300"
                              : weather.current.aqi.pm2_5 <= 60
                              ? "bg-amber-500/15 text-amber-300"
                              : "bg-rose-500/15 text-rose-300"
                          }`}
                        >
                          {weather.current.aqi.pm2_5 <= 30
                            ? "Good"
                            : weather.current.aqi.pm2_5 <= 60
                            ? "Moderate"
                            : "Poor"}
                        </span>
                      </span>
                    )}
                  </div>
                </div>
                </TiltCard>

                {/* Commute Risk Gauge */}
                <TiltCard>
                  <CommuteRiskGauge
                    twoWheelerRisk={activeRisk.two_wheeler_risk}
                    twoWheelerAdvice={activeRisk.two_wheeler_advice}
                    cabSurgeLikelihood={activeRisk.cab_surge_likelihood}
                    cabSurgeLabel={activeRisk.cab_surge_label}
                    overallVerdict={activeRisk.overall_verdict}
                    isRushHour={weather.commute_risk.is_rush_hour}
                    istTime={weather.commute_risk.ist_time}
                    isPreview={activeHour !== null || stormOverride !== null}
                  />
                </TiltCard>
              </div>

              {/* Right Column: Interactive MapLibre Waterlogging Radar */}
              <div className="lg:col-span-7">
                <WaterloggingMap
                  city={weather.location.name}
                  lat={weather.location.lat}
                  lon={weather.location.lon}
                  pins={pins}
                  wsConnected={wsConnected}
                  userCoords={userCoords}
                  onRequestDropPin={handleRequestDropPin}
                  onConfirmPin={handleConfirmPin}
                  onResolvePin={handleResolvePin}
                />
              </div>
            </div>

            {/* Bottom Full-Width: Driest Window Scrubber */}
            <DriestWindowScrubber
              hourly={weather.hourly}
              driestWindow={weather.commute_risk.driest_window}
              selectedHourIndex={selectedHourIndex}
              onSelectHour={(idx) => {
                setStormPreset("live");
                setSelectedHourIndex(idx);
              }}
            />

            {/* Interactive Trip & Mode Simulator */}
            <CommuteAdvisor
              city={weather.location.name}
              precipMm={heroPrecip}
              windKph={heroWind}
              visKm={heroVis}
              cabSurgeLikelihood={activeRisk.cab_surge_likelihood}
              twoWheelerRisk={activeRisk.two_wheeler_risk}
            />
          </motion.div>
        )}
      </main>

      <DropPinModal
        open={dropModalOpen}
        city={weather?.location.name || city}
        initialLat={dropCoords.lat}
        initialLng={dropCoords.lng}
        onClose={() => setDropModalOpen(false)}
        onSubmit={handleSubmitPin}
      />
      </div>
    </MotionConfig>
  );
}
