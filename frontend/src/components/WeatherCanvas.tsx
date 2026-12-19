"use client";

import { useEffect, useRef } from "react";

export type AppTheme = "slate" | "amber" | "neon";

interface WeatherCanvasProps {
  precipMm: number;
  windKph: number;
  theme?: AppTheme;
}

const THEME_PALETTE: Record<
  AppTheme,
  { orbRgb: string; dropRgb: string }
> = {
  slate: { orbRgb: "34, 211, 238", dropRgb: "103, 232, 249" },
  amber: { orbRgb: "245, 158, 11", dropRgb: "253, 186, 116" },
  neon: { orbRgb: "167, 139, 250", dropRgb: "196, 181, 253" },
};

interface Raindrop {
  x: number;
  y: number;
  len: number;
  speed: number;
  opacity: number;
  width: number;
}

interface MistOrb {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  alpha: number;
}

export function WeatherCanvas({
  precipMm,
  windKph,
  theme = "slate",
}: WeatherCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const targetRef = useRef({ precipMm, windKph, theme });

  useEffect(() => {
    targetRef.current = { precipMm, windKph, theme };
  }, [precipMm, windKph, theme]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animId = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener("resize", resize);

    const maxDrops = 240;
    const drops: Raindrop[] = Array.from({ length: maxDrops }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      len: 12 + Math.random() * 18,
      speed: 8 + Math.random() * 10,
      opacity: 0.15 + Math.random() * 0.35,
      width: 0.9 + Math.random() * 0.9,
    }));

    const orbs: MistOrb[] = Array.from({ length: 6 }, (_, i) => ({
      x: (width / 6) * i + Math.random() * 120,
      y: Math.random() * height * 0.75,
      r: 180 + Math.random() * 180,
      vx: (0.15 + Math.random() * 0.25) * (i % 2 === 0 ? 1 : -1),
      vy: 0.05 + Math.random() * 0.1,
      alpha: 0.03 + Math.random() * 0.035,
    }));

    let smoothPrecip = targetRef.current.precipMm;
    let smoothWind = targetRef.current.windKph;

    const render = () => {
      smoothPrecip += (targetRef.current.precipMm - smoothPrecip) * 0.05;
      smoothWind += (targetRef.current.windKph - smoothWind) * 0.05;

      ctx.clearRect(0, 0, width, height);

      // Ambient monsoon mist / glow when dry or misty
      const mistFactor = smoothPrecip < 0.3 ? 1.1 : 0.45;
      for (const orb of orbs) {
        orb.x += orb.vx + smoothWind * 0.01;
        orb.y += orb.vy;
        if (orb.x - orb.r > width) orb.x = -orb.r;
        if (orb.x + orb.r < 0) orb.x = width + orb.r;
        if (orb.y - orb.r > height) orb.y = -orb.r;

        const grad = ctx.createRadialGradient(
          orb.x,
          orb.y,
          0,
          orb.x,
          orb.y,
          orb.r
        );
        const palette = THEME_PALETTE[targetRef.current.theme];
        grad.addColorStop(
          0,
          `rgba(${palette.orbRgb}, ${orb.alpha * mistFactor})`
        );
        grad.addColorStop(1, "rgba(7, 11, 20, 0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(orb.x, orb.y, orb.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Rain streaks scaled by precipMm and windKph
      if (smoothPrecip >= 0.15) {
        const activeCount = Math.min(
          maxDrops,
          Math.max(18, Math.floor(smoothPrecip * 24))
        );
        const slant = Math.min(14, smoothWind * 0.26);
        const speedBoost = 1 + Math.min(1.4, smoothPrecip * 0.12);

        const palette = THEME_PALETTE[targetRef.current.theme];
        ctx.lineCap = "round";
        for (let i = 0; i < activeCount; i++) {
          const d = drops[i];
          const dx = slant * 0.85;
          const dy = d.len * (0.9 + Math.min(0.8, smoothPrecip * 0.08));

          ctx.strokeStyle = `rgba(${palette.dropRgb}, ${d.opacity})`;
          ctx.lineWidth = d.width;
          ctx.beginPath();
          ctx.moveTo(d.x, d.y);
          ctx.lineTo(d.x + dx, d.y + dy);
          ctx.stroke();

          d.x += dx * 0.48 * speedBoost;
          d.y += d.speed * speedBoost;

          if (d.y > height + 30) {
            d.y = -30 - Math.random() * 40;
            d.x = Math.random() * (width + 120) - 60;
          }
          if (d.x > width + 60) {
            d.x = -40;
          }
        }
      }

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0"
    />
  );
}
