# Monsoon & Commute Pulse (India)

A full-stack weather intelligence & urban commute dashboard built for Indian metro commuters (**Chennai, Mumbai, Bengaluru, Delhi NCR, Hyderabad, and Kolkata**).

Combines a high-concurrency **Rust (Axum)** backend with a 60fps animated **Next.js (TypeScript)** frontend.

---

## Architecture

- `/backend` — **Rust (Axum + Tokio + Reqwest + Moka)**
  - Proxies WeatherAPI.com (`forecast.json` & `search.json`) with `WEATHER_API_KEY` kept strictly server-side.
  - Graceful **mock-data fallback mode** when `WEATHER_API_KEY` is omitted so the app runs immediately.
  - **Moka** async in-memory caching (10-minute TTL for weather responses, 2-hour TTL for crowdsourced waterlogging pins).
  - **Commute Risk Engine** (`src/risk.rs`): computes Two-Wheeler Risk (`Low` | `Moderate` | `High` | `Severe`), Cab Surge Likelihood (`0–100`), IST rush-hour detection (`08:00–11:00` & `17:30–21:00`), and the optimal **2-hour Driest Window**.
  - **WebSocket Live Pulse** (`/ws/pins`): broadcasts newly submitted waterlogging pins in real time to all connected clients, seeded with realistic metro demo pins on startup.

- `/frontend` — **Next.js (App Router, TypeScript, Tailwind CSS, Motion, MapLibre GL JS)**
  - `<WeatherCanvas />`: 60fps HTML5 Canvas rain & wind-slant particle layer driven by live `precip_mm` and `wind_kph`.
  - `<CitySwitcher />`: `layoutId` spring-animated Indian metro switcher + live city search.
  - `<CommuteRiskGauge />`: spring-animated radial gauge for Cab Surge & Two-Wheeler advisory.
  - `<DriestWindowScrubber />`: interactive 12-hour draggable/clickable scrubber highlighting the optimal 2-hour commute window.
  - `<WaterloggingMap />` & `<DropPinModal />`: MapLibre GL vector map with WeatherAPI Precipitation & Wind tile overlays, pulsing severity markers, and 2-click pin reporting.

---

## Local Setup & Run

### 1. Start the Rust Backend (`http://localhost:8080`)

```bash
cd backend
cp .env.example .env
# Optional: add your WeatherAPI.com key to backend/.env
# WEATHER_API_KEY=your_key_here
cargo run
```

> If `WEATHER_API_KEY` is left empty, the backend automatically serves realistic Indian metro monsoon demo data.

### 2. Start the Next.js Frontend (`http://localhost:3000`)

```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.
