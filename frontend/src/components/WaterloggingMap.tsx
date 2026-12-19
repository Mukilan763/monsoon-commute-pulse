"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import {
  Box,
  Check,
  CloudRain,
  Crosshair,
  Droplet,
  Layers,
  MapPinPlus,
  Navigation,
  Radar,
  Radio,
} from "lucide-react";
import type { PinSeverity, WaterloggingPin } from "@/types/weather";

interface WaterloggingMapProps {
  city: string;
  lat: number;
  lon: number;
  pins: WaterloggingPin[];
  wsConnected: boolean;
  userCoords?: { lat: number; lng: number } | null;
  onRequestDropPin: (coords: { lat: number; lng: number }) => void;
  onConfirmPin?: (id: string) => Promise<void>;
  onResolvePin?: (id: string) => Promise<void>;
}

const SEVERITY_COLORS: Record<
  PinSeverity,
  { hex: string; label: string; badgeClass: string }
> = {
  ankle_deep: {
    hex: "#F59E0B",
    label: "Ankle-Deep",
    badgeClass: "bg-amber-500/20 text-amber-300 border-amber-500/40",
  },
  traffic_stalled: {
    hex: "#F43F5E",
    label: "Traffic Stalled",
    badgeClass: "bg-rose-500/20 text-rose-300 border-rose-500/40",
  },
  clear: {
    hex: "#10B981",
    label: "Clear Road",
    badgeClass: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40",
  },
};

function haversineKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function WaterloggingMap({
  city,
  lat,
  lon,
  pins,
  wsConnected,
  userCoords = null,
  onRequestDropPin,
  onConfirmPin,
  onResolvePin,
}: WaterloggingMapProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);
  const pickModeRef = useRef(false);
  const radarTileUrlRef = useRef<string | null>(null);
  const radarLoadingRef = useRef<Promise<void> | null>(null);
  const styleEpochRef = useRef(0);

  const [mapReady, setMapReady] = useState(false);
  const [mapStyle, setMapStyle] = useState<"dark" | "liberty">("dark");
  const [showRainRadar, setShowRainRadar] = useState(true);
  const [showFloodZones, setShowFloodZones] = useState(true);
  const [radarStatus, setRadarStatus] = useState<
    "loading" | "ready" | "unavailable"
  >("loading");
  const [is3D, setIs3D] = useState(true);
  const [severityFilter, setSeverityFilter] = useState<PinSeverity | "all">(
    "all"
  );
  const [focusIdx, setFocusIdx] = useState(0);
  const [confirmedIds, setConfirmedIds] = useState<Record<string, boolean>>({});
  const [pickMode, setPickMode] = useState(false);

  const is3DRef = useRef(is3D);
  const showRainRef = useRef(showRainRadar);
  const showZonesRef = useRef(showFloodZones);
  const pinsRef = useRef(pins);

  useEffect(() => {
    pickModeRef.current = pickMode;
  }, [pickMode]);
  useEffect(() => {
    is3DRef.current = is3D;
  }, [is3D]);
  useEffect(() => {
    showRainRef.current = showRainRadar;
  }, [showRainRadar]);
  useEffect(() => {
    showZonesRef.current = showFloodZones;
  }, [showFloodZones]);
  useEffect(() => {
    pinsRef.current = pins;
  }, [pins]);

  const buildFloodGeoJson = useCallback(
    (sourcePins: WaterloggingPin[]): GeoJSON.FeatureCollection => ({
      type: "FeatureCollection",
      features: sourcePins
        .filter((p) => p.severity !== "clear")
        .map((p) => ({
          type: "Feature",
          geometry: { type: "Point", coordinates: [p.lng, p.lat] },
          properties: {
            severity: p.severity,
            color:
              p.severity === "traffic_stalled" ? "#F43F5E" : "#F59E0B",
          },
        })),
    }),
    []
  );

  const attachCustomLayers = useCallback(
    async (map: maplibregl.Map, epoch: number) => {
      if (epoch !== styleEpochRef.current) return;
      // 1. 3D Extruded Buildings layer
      const styleSources = map.getStyle()?.sources || {};
      const vectorSourceKey = Object.keys(styleSources).find(
        (k) => styleSources[k]?.type === "vector"
      );
      if (vectorSourceKey && !map.getLayer("3d-buildings")) {
        map.addLayer({
          id: "3d-buildings",
          source: vectorSourceKey,
          "source-layer": "building",
          type: "fill-extrusion",
          minzoom: 11.5,
          paint: {
            "fill-extrusion-color": [
              "interpolate",
              ["linear"],
              ["coalesce", ["get", "render_height"], 12],
              0,
              "#0f172a",
              35,
              "#164e63",
              80,
              "#0e7490",
            ],
            "fill-extrusion-height": [
              "coalesce",
              ["get", "render_height"],
              12,
            ],
            "fill-extrusion-base": [
              "coalesce",
              ["get", "render_min_height"],
              0,
            ],
            "fill-extrusion-opacity": 0.72,
          },
          layout: { visibility: is3DRef.current ? "visible" : "none" },
        });
      }

      // 2. Flood Risk Bottleneck Radius Zones
      if (!map.getSource("flood-zones-src")) {
        map.addSource("flood-zones-src", {
          type: "geojson",
          data: buildFloodGeoJson(pinsRef.current),
        });
      }
      if (!map.getLayer("flood-zones-layer")) {
        map.addLayer({
          id: "flood-zones-layer",
          type: "circle",
          source: "flood-zones-src",
          paint: {
            "circle-radius": [
              "interpolate",
              ["linear"],
              ["zoom"],
              10,
              14,
              14,
              46,
            ],
            "circle-color": ["get", "color"],
            "circle-opacity": 0.18,
            "circle-stroke-width": 1.2,
            "circle-stroke-color": ["get", "color"],
            "circle-stroke-opacity": 0.45,
          },
          layout: { visibility: showZonesRef.current ? "visible" : "none" },
        });
      }

      // 3. RainViewer Radar Tiles (deduplicated across concurrent style.load events)
      if (!radarTileUrlRef.current) {
        if (!radarLoadingRef.current) {
          radarLoadingRef.current = (async () => {
            let loaded = false;
            for (let attempt = 0; attempt < 2 && !loaded; attempt++) {
              const controller = new AbortController();
              const timer = setTimeout(() => controller.abort(), 5000);
              try {
                const rvRes = await fetch(
                  "https://api.rainviewer.com/public/weather-maps.json",
                  { signal: controller.signal }
                );
                if (rvRes.ok) {
                  const rvData = await rvRes.json();
                  const frames = rvData?.radar?.past;
                  const latest = Array.isArray(frames)
                    ? frames[frames.length - 1]
                    : null;
                  if (latest?.path) {
                    radarTileUrlRef.current = `https://tilecache.rainviewer.com${latest.path}/256/{z}/{x}/{y}/2/1_1.png`;
                    loaded = true;
                  }
                }
              } catch {
                // Retry once on transient connection error
              } finally {
                clearTimeout(timer);
              }
            }
            setRadarStatus(loaded ? "ready" : "unavailable");
          })();
        }
        await radarLoadingRef.current;
      }

      if (epoch !== styleEpochRef.current) return;

      if (radarTileUrlRef.current) {
        try {
          if (!map.getSource("wa-precip")) {
            map.addSource("wa-precip", {
              type: "raster",
              tiles: [radarTileUrlRef.current],
              tileSize: 256,
              maxzoom: 7,
            });
          }
          if (!map.getLayer("wa-precip-layer")) {
            map.addLayer({
              id: "wa-precip-layer",
              type: "raster",
              source: "wa-precip",
              paint: { "raster-opacity": 0.52 },
              layout: { visibility: showRainRef.current ? "visible" : "none" },
            });
          }
        } catch {
          // Ignore duplicate source/layer race during rapid style reloads
        }
      }
    },
    [buildFloodGeoJson]
  );

  // Initialize MapLibre GL JS
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    if (typeof window !== "undefined") {
      maplibregl.setWorkerUrl("/maplibre-gl-worker.mjs");
    }

    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: "https://tiles.openfreemap.org/styles/dark",
      center: [lon, lat],
      zoom: 12.4,
      pitch: 48,
      bearing: -15,
      attributionControl: false,
    });

    map.addControl(
      new maplibregl.NavigationControl({ visualizePitch: true }),
      "top-right"
    );

    map.on("styleimagemissing", (e) => {
      if (!map.hasImage(e.id)) {
        map.addImage(e.id, {
          width: 1,
          height: 1,
          data: new Uint8Array([0, 0, 0, 0]),
        });
      }
    });

    map.on("style.load", async () => {
      const epoch = ++styleEpochRef.current;
      await attachCustomLayers(map, epoch);
      if (epoch !== styleEpochRef.current) return;
      map.resize();
      setMapReady(true);
    });

    map.on("click", (e) => {
      if (pickModeRef.current) {
        setPickMode(false);
        onRequestDropPin({
          lat: Number(e.lngLat.lat.toFixed(5)),
          lng: Number(e.lngLat.lng.toFixed(5)),
        });
      }
    });

    mapRef.current = map;

    return () => {
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch basemap style (Dark <-> Streets Liberty)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const styleUrl =
      mapStyle === "dark"
        ? "https://tiles.openfreemap.org/styles/dark"
        : "https://tiles.openfreemap.org/styles/liberty";
    map.setStyle(styleUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapStyle]);

  // Fly to city when coordinates change
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    setFocusIdx(0);
    map.flyTo({
      center: [lon, lat],
      zoom: is3D ? 12.4 : 11.4,
      pitch: is3D ? 48 : 0,
      bearing: is3D ? -15 : 0,
      speed: 1.4,
      essential: true,
    });
  }, [lat, lon, is3D]);

  // Toggle Rain Radar, 3D Buildings, and Flood Zones
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    if (map.getLayer("wa-precip-layer")) {
      map.setLayoutProperty(
        "wa-precip-layer",
        "visibility",
        showRainRadar ? "visible" : "none"
      );
    }
    if (map.getLayer("3d-buildings")) {
      map.setLayoutProperty(
        "3d-buildings",
        "visibility",
        is3D ? "visible" : "none"
      );
    }
    if (map.getLayer("flood-zones-layer")) {
      map.setLayoutProperty(
        "flood-zones-layer",
        "visibility",
        showFloodZones ? "visible" : "none"
      );
    }
  }, [mapReady, showRainRadar, is3D, showFloodZones]);

  // Update Flood Zone GeoJSON data when pins change
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const src = map.getSource("flood-zones-src") as
      | maplibregl.GeoJSONSource
      | undefined;
    if (src) {
      src.setData(buildFloodGeoJson(pins));
    }
  }, [pins, mapReady, buildFloodGeoJson]);

  // Render glowing GPS "You" beacon when userCoords is available
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    userMarkerRef.current?.remove();
    userMarkerRef.current = null;
    if (!userCoords) return;

    const el = document.createElement("div");
    el.className = "relative flex h-6 w-6 items-center justify-center";
    const halo = document.createElement("span");
    halo.className = "pin-pulse-ring absolute h-6 w-6 rounded-full bg-sky-400";
    const core = document.createElement("span");
    core.className =
      "relative h-3.5 w-3.5 rounded-full border-2 border-white bg-sky-500 shadow-lg";
    el.appendChild(halo);
    el.appendChild(core);

    const popupNode = document.createElement("div");
    popupNode.className = "text-xs font-semibold text-sky-300";
    popupNode.textContent = "Your Live GPS Location";

    userMarkerRef.current = new maplibregl.Marker({ element: el })
      .setLngLat([userCoords.lng, userCoords.lat])
      .setPopup(new maplibregl.Popup({ offset: 12 }).setDOMContent(popupNode))
      .addTo(map);
  }, [userCoords]);

  const refLat = userCoords?.lat ?? lat;
  const refLng = userCoords?.lng ?? lon;

  const severityCounts = useMemo(() => {
    const counts: Record<PinSeverity, number> = {
      ankle_deep: 0,
      traffic_stalled: 0,
      clear: 0,
    };
    for (const p of pins) {
      counts[p.severity] += 1;
    }
    return counts;
  }, [pins]);

  const filteredPins =
    severityFilter === "all"
      ? pins
      : pins.filter((p) => p.severity === severityFilter);

  // Render pulsing waterlogging markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    for (const pin of filteredPins) {
      const cfg = SEVERITY_COLORS[pin.severity];
      const distKm = haversineKm(refLat, refLng, pin.lat, pin.lng);

      const wrapper = document.createElement("div");
      wrapper.className =
        "relative flex h-6 w-6 cursor-pointer items-center justify-center";

      const ring = document.createElement("span");
      ring.className = "pin-pulse-ring absolute h-6 w-6 rounded-full";
      ring.style.backgroundColor = cfg.hex;

      const dot = document.createElement("span");
      dot.className =
        "relative h-3.5 w-3.5 rounded-full border-2 border-slate-950 shadow-lg";
      dot.style.backgroundColor = cfg.hex;

      wrapper.appendChild(ring);
      wrapper.appendChild(dot);

      // Build XSS-safe popup DOM
      const popupNode = document.createElement("div");
      popupNode.className = "space-y-1 text-xs";

      const title = document.createElement("div");
      title.className = "font-semibold";
      title.style.color = cfg.hex;
      title.textContent = `${cfg.label} • ${distKm.toFixed(1)} km away`;
      popupNode.appendChild(title);

      if (pin.note) {
        const noteEl = document.createElement("div");
        noteEl.className = "max-w-[210px] text-slate-200";
        noteEl.textContent = pin.note;
        popupNode.appendChild(noteEl);
      }

      const timeEl = document.createElement("div");
      timeEl.className = "text-[10px] text-slate-400";
      const parsed = new Date(pin.created_at);
      const count = pin.confirmations ?? 1;
      const timeLabel = Number.isNaN(parsed.getTime())
        ? "Reported recently"
        : `Reported ${parsed.toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          })}`;
      timeEl.textContent = `${timeLabel} • ${count} confirmed`;
      popupNode.appendChild(timeEl);

      const popup = new maplibregl.Popup({ offset: 14 }).setDOMContent(popupNode);

      const marker = new maplibregl.Marker({ element: wrapper })
        .setLngLat([pin.lng, pin.lat])
        .setPopup(popup)
        .addTo(map);

      markersRef.current.push(marker);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pins, severityFilter, refLat, refLng]);

  const flyToPinAt = (idx: number) => {
    const map = mapRef.current;
    const target = filteredPins[idx];
    if (!map || !target) return;

    for (const m of markersRef.current) {
      const p = m.getPopup();
      if (p && p.isOpen()) {
        p.remove();
      }
    }

    map.flyTo({
      center: [target.lng, target.lat],
      zoom: 14.2,
      pitch: is3D ? 55 : 0,
      bearing: ((idx * 35) % 90) - 25,
      speed: 1.3,
    });
    const marker = markersRef.current[idx];
    const popup = marker?.getPopup();
    if (marker && popup && !popup.isOpen()) {
      marker.togglePopup();
    }
  };

  const handleCyclePin = () => {
    if (filteredPins.length === 0) return;
    const nextIdx = focusIdx % filteredPins.length;
    setFocusIdx((nextIdx + 1) % filteredPins.length);
    flyToPinAt(nextIdx);
  };

  const handleRecenter = () => {
    const map = mapRef.current;
    if (!map) return;
    map.flyTo({
      center: [refLng, refLat],
      zoom: is3D ? 12.6 : 11.6,
      pitch: is3D ? 48 : 0,
      bearing: is3D ? -15 : 0,
      speed: 1.4,
    });
  };

  const handleVerifyPin = async (id: string) => {
    if (!onConfirmPin || confirmedIds[id]) return;
    setConfirmedIds((prev) => ({ ...prev, [id]: true }));
    try {
      await onConfirmPin(id);
    } catch {
      setConfirmedIds((prev) => ({ ...prev, [id]: false }));
    }
  };

  const formatFreshness = (iso: string) => {
    const diffMins = Math.max(
      0,
      Math.floor((Date.now() - new Date(iso).getTime()) / 60000)
    );
    if (Number.isNaN(diffMins)) return "Live";
    if (diffMins < 1) return "Just now";
    if (diffMins < 60) return `${diffMins}m ago`;
    return `${Math.floor(diffMins / 60)}h ago`;
  };

  const handleQuickDrop = () => {
    const center = mapRef.current?.getCenter();
    onRequestDropPin({
      lat: Number((center?.lat ?? lat).toFixed(5)),
      lng: Number((center?.lng ?? lon).toFixed(5)),
    });
  };

  return (
    <div className="glass-card relative flex flex-col overflow-hidden rounded-3xl lg:h-full lg:min-h-[540px]">
      {/* Map Header Overlay */}
      <div className="z-10 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 bg-slate-950/60 px-4 py-3 backdrop-blur-xl">
        <div className="flex items-center gap-2.5">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
              wsConnected
                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                : "border-slate-700 bg-slate-800/70 text-slate-400"
            }`}
          >
            <Radio className="h-3 w-3" />
            {wsConnected ? "Live Pulse" : "Syncing"}
          </span>
          <h2 className="text-sm font-semibold text-slate-100">
            {city} Waterlogging Radar
          </h2>
          <span className="tabular-nums text-xs text-slate-400">
            ({pins.length} active)
          </span>
        </div>

        {/* Layer, Style & 3D Toggles */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() =>
              setMapStyle((s) => (s === "dark" ? "liberty" : "dark"))
            }
            title="Switch between Dark and Street basemap"
            className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-slate-700/80 bg-slate-900/70 px-2.5 py-1 text-xs font-medium text-slate-200 transition hover:border-cyan-400/50 hover:text-cyan-200"
          >
            <Layers className="h-3.5 w-3.5 text-cyan-300" />
            {mapStyle === "dark" ? "Dark" : "Streets"}
          </button>

          <button
            type="button"
            onClick={() => setIs3D((v) => !v)}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-xl border px-2.5 py-1 text-xs font-medium transition ${
              is3D
                ? "border-sky-400/50 bg-sky-500/20 text-sky-200"
                : "border-slate-800 bg-slate-900/60 text-slate-400 hover:text-slate-200"
            }`}
          >
            <Box className="h-3.5 w-3.5" />
            3D
          </button>

          <button
            type="button"
            onClick={() => setShowFloodZones((v) => !v)}
            title="Show bottleneck radius around flooded pins"
            className={`inline-flex cursor-pointer items-center gap-1 rounded-xl border px-2.5 py-1 text-xs font-medium transition ${
              showFloodZones
                ? "border-amber-400/50 bg-amber-500/20 text-amber-200"
                : "border-slate-800 bg-slate-900/60 text-slate-400 hover:text-slate-200"
            }`}
          >
            <Radar className="h-3.5 w-3.5" />
            Zones
          </button>

          <button
            type="button"
            onClick={() => setShowRainRadar((v) => !v)}
            disabled={radarStatus === "unavailable"}
            title={
              radarStatus === "unavailable"
                ? "RainViewer radar tiles temporarily unreachable"
                : "Toggle live precipitation radar"
            }
            className={`inline-flex cursor-pointer items-center gap-1 rounded-xl border px-2.5 py-1 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${
              showRainRadar && radarStatus !== "unavailable"
                ? "border-cyan-400/50 bg-cyan-500/20 text-cyan-200"
                : "border-slate-800 bg-slate-900/60 text-slate-400 hover:text-slate-200"
            }`}
          >
            <CloudRain className="h-3.5 w-3.5" />
            {radarStatus === "unavailable" ? "Offline" : "Radar"}
          </button>

          <button
            type="button"
            onClick={handleRecenter}
            title="Recenter map"
            className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-slate-700/80 bg-slate-900/70 px-2 py-1 text-xs font-medium text-slate-200 transition hover:border-cyan-400/50 hover:text-cyan-200"
          >
            <Crosshair className="h-3.5 w-3.5 text-cyan-300" />
          </button>

          {filteredPins.length > 0 && (
            <button
              type="button"
              onClick={handleCyclePin}
              className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-slate-700/80 bg-slate-900/70 px-2.5 py-1 text-xs font-medium text-slate-200 transition hover:border-cyan-400/50 hover:text-cyan-200"
            >
              <Navigation className="h-3.5 w-3.5 text-cyan-300" />
              Tour Pins
            </button>
          )}
        </div>
      </div>

      {/* Map Canvas */}
      <div className="relative h-[420px] shrink-0 lg:h-auto lg:min-h-[420px] lg:flex-1">
        <div
          ref={mapContainerRef}
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
          className={pickMode ? "cursor-crosshair" : ""}
        />

        {pickMode && (
          <div className="pointer-events-none absolute top-3 left-1/2 z-10 -translate-x-1/2 rounded-full border border-cyan-400/50 bg-slate-950/90 px-4 py-1.5 text-xs font-medium text-cyan-200 shadow-lg backdrop-blur-md">
            Tap anywhere on the map to place your waterlogging pin
          </div>
        )}

        {/* Bottom-left Legend & 1-Tap Action */}
        <div className="pointer-events-none absolute right-3 bottom-3 left-3 z-10 flex flex-wrap items-end justify-between gap-2">
          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-2xl border border-slate-800/80 bg-slate-950/85 px-2 py-1 text-[11px] backdrop-blur-md">
            {(["ankle_deep", "traffic_stalled", "clear"] as PinSeverity[]).map(
              (sev) => {
                const active = severityFilter === sev;
                return (
                  <button
                    key={sev}
                    type="button"
                    onClick={() =>
                      setSeverityFilter((prev) => (prev === sev ? "all" : sev))
                    }
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-2 py-0.5 tabular-nums transition ${
                      active
                        ? "bg-slate-800 text-slate-100 ring-1 ring-cyan-400/50"
                        : severityFilter === "all"
                        ? "text-slate-300 hover:text-white"
                        : "text-slate-500 hover:text-slate-300"
                    }`}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: SEVERITY_COLORS[sev].hex }}
                    />
                    {SEVERITY_COLORS[sev].label} ({severityCounts[sev]})
                  </button>
                );
              }
            )}
          </div>

          <div className="pointer-events-auto flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPickMode((v) => !v)}
              className={`cursor-pointer rounded-2xl border px-3 py-2 text-xs font-medium backdrop-blur-md transition ${
                pickMode
                  ? "border-cyan-400 bg-cyan-500/25 text-cyan-100"
                  : "border-slate-700/80 bg-slate-950/85 text-slate-200 hover:border-slate-600"
              }`}
            >
              {pickMode ? "Cancel Pick" : "Pick on Map"}
            </button>

            <button
              type="button"
              onClick={handleQuickDrop}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-2xl bg-gradient-to-r from-cyan-400 to-teal-400 px-3.5 py-2 text-xs font-semibold text-slate-950 shadow-lg shadow-cyan-500/25 transition hover:brightness-110"
            >
              <MapPinPlus className="h-3.5 w-3.5" />
              Drop Pulse Pin
            </button>
          </div>
        </div>
      </div>

      {/* Scannable Live Road Pulse Strip */}
      {filteredPins.length > 0 && (
        <div className="border-t border-slate-800/80 bg-slate-950/75 px-3.5 py-2.5">
          <div className="dark-scroll flex gap-2 overflow-x-auto pb-1">
            {filteredPins.slice(0, 6).map((pin, idx) => {
              const cfg = SEVERITY_COLORS[pin.severity];
              const confirmed = confirmedIds[pin.id];
              const distKm = haversineKm(refLat, refLng, pin.lat, pin.lng);
              return (
                <div
                  key={pin.id}
                  className="flex min-w-[245px] max-w-[275px] shrink-0 items-center justify-between gap-2 rounded-2xl border border-slate-800/90 bg-slate-900/75 px-3 py-2 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => flyToPinAt(idx)}
                    className="min-w-0 flex-1 cursor-pointer text-left"
                  >
                    <div className="flex items-center gap-1.5">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: cfg.hex }}
                      />
                      <span className="truncate font-semibold text-slate-100">
                        {cfg.label}
                      </span>
                      <span className="tabular-nums text-[10px] text-cyan-300/80">
                        {distKm.toFixed(1)}km
                      </span>
                      <span className="text-[10px] text-slate-500">
                        {formatFreshness(pin.created_at)}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-slate-400">
                      {pin.note || `${pin.lat.toFixed(3)}, ${pin.lng.toFixed(3)}`}
                    </p>
                  </button>

                  <div className="flex shrink-0 items-center gap-1">
                    {onConfirmPin && (
                      <button
                        type="button"
                        disabled={confirmed}
                        onClick={() => handleVerifyPin(pin.id)}
                        title="Confirm this road report is still active"
                        className={`inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-xl border px-2 py-1 text-[10px] font-semibold tabular-nums transition ${
                          confirmed
                            ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                            : "border-slate-700 bg-slate-800/80 text-slate-300 hover:border-cyan-400/50 hover:text-cyan-200"
                        }`}
                      >
                        <Check className="h-3 w-3" />
                        {pin.confirmations ?? 1}
                      </button>
                    )}

                    {onResolvePin && pin.severity !== "clear" && (
                      <button
                        type="button"
                        onClick={() => onResolvePin(pin.id)}
                        title="Mark this road as drained / clear"
                        className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-2 py-1 text-[10px] font-semibold text-emerald-300 transition hover:bg-emerald-500/20"
                      >
                        <Droplet className="h-3 w-3" />
                        Drained
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
