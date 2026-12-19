import type {
  CitySearchResult,
  CreatePinRequest,
  MetroSummary,
  WaterloggingPin,
  WeatherResponse,
} from "@/types/weather";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, "") ||
  (typeof window !== "undefined" ? "" : "http://localhost:8080");

export function getPinsWsUrl(): string | null {
  const configured = process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, "");
  if (!configured && typeof window !== "undefined") {
    const host = window.location.hostname;
    if (host !== "localhost" && host !== "127.0.0.1") {
      return null;
    }
  }
  const wsBase = (configured || "http://localhost:8080")
    .replace(/^http:/, "ws:")
    .replace(/^https:/, "wss:");
  return `${wsBase}/ws/pins`;
}

export async function fetchWeather(city: string): Promise<WeatherResponse> {
  const res = await fetch(
    `${API_BASE_URL}/api/weather?q=${encodeURIComponent(city)}`,
    { cache: "no-store" }
  );
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(
      body.error || `Failed to load weather for ${city} (${res.status})`
    );
  }
  return res.json();
}

export async function fetchMetros(): Promise<MetroSummary[]> {
  const res = await fetch(`${API_BASE_URL}/api/metros`, {
    cache: "no-store",
  });
  if (!res.ok) return [];
  return res.json();
}

export async function searchCities(query: string): Promise<CitySearchResult[]> {
  if (query.trim().length < 2) return [];
  const res = await fetch(
    `${API_BASE_URL}/api/search?q=${encodeURIComponent(query.trim())}`,
    { cache: "no-store" }
  );
  if (!res.ok) return [];
  return res.json();
}

export async function fetchPins(
  city: string,
  lat?: number,
  lng?: number
): Promise<WaterloggingPin[]> {
  const params = new URLSearchParams({ city });
  if (typeof lat === "number" && typeof lng === "number") {
    params.set("lat", String(lat));
    params.set("lng", String(lng));
  }
  const res = await fetch(`${API_BASE_URL}/api/pins?${params.toString()}`, {
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch waterlogging pins (${res.status})`);
  }
  return res.json();
}

export async function createPin(
  payload: CreatePinRequest
): Promise<WaterloggingPin> {
  const res = await fetch(`${API_BASE_URL}/api/pins`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Failed to submit pin (${res.status})`);
  }
  return res.json();
}

export async function confirmPin(id: string): Promise<WaterloggingPin> {
  const res = await fetch(
    `${API_BASE_URL}/api/pins/${encodeURIComponent(id)}/confirm`,
    { method: "POST" }
  );
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Failed to confirm pin (${res.status})`);
  }
  return res.json();
}

export async function resolvePin(id: string): Promise<WaterloggingPin> {
  const res = await fetch(
    `${API_BASE_URL}/api/pins/${encodeURIComponent(id)}/resolve`,
    { method: "POST" }
  );
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Failed to mark pin drained (${res.status})`);
  }
  return res.json();
}
