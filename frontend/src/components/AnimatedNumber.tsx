"use client";

import { useEffect, useState } from "react";
import { useSpring } from "motion/react";

interface AnimatedNumberProps {
  value: number;
  decimals?: number;
  suffix?: string;
  className?: string;
}

export function AnimatedNumber({
  value,
  decimals = 0,
  suffix = "",
  className = "",
}: AnimatedNumberProps) {
  const spring = useSpring(value, {
    stiffness: 160,
    damping: 22,
    mass: 0.7,
  });
  const [display, setDisplay] = useState(() =>
    decimals > 0 ? value.toFixed(decimals) : String(Math.round(value))
  );

  useEffect(() => {
    spring.set(value);
  }, [spring, value]);

  useEffect(() => {
    const unsubscribe = spring.on("change", (latest) => {
      setDisplay(
        decimals > 0 ? latest.toFixed(decimals) : String(Math.round(latest))
      );
    });
    return () => unsubscribe();
  }, [spring, decimals]);

  return (
    <span className={`tabular-nums ${className}`}>
      {display}
      {suffix}
    </span>
  );
}
