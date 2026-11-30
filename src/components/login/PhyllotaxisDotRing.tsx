"use client";

import React, { useEffect, useRef } from "react";

/* Phyllotaxis dot ring for the YETAF Holding login brand panel.
   Golden-angle spiral of ~460 dots: assembles from outside on load, then
   rotates slowly and breathes. Dots flee the pointer on hover. Reacts to
   login form state via `mode` prop. Pauses when the tab is hidden and
   cleans up rAF/listeners on unmount. Handles devicePixelRatio and resize. */

const N = 460;
const GOLDEN_ANGLE_RAD = 2.399963;

type DotRingMode = "idle" | "pw" | "load" | "ok";

type Dot = {
  tx: number;
  ty: number;
  sx: number;
  sy: number;
  r: number;
  d: number;
  z: number;
};

interface DotRingProps {
  className?: string;
  mode?: DotRingMode;
  onReady?: () => void;
}

export function PhyllotaxisDotRing({
  className = "",
  mode = "idle",
  onReady,
}: DotRingProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const brandRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number>(0);
  const hiddenRef = useRef(false);
  const dotsRef = useRef<Dot[]>([]);
  const stateRef = useRef<{
    W: number;
    H: number;
    mode: DotRingMode;
    spin: number;
    scale: number;
    tScale: number;
    flash: number;
    mx: number;
    my: number;
    t0: number;
  }>({
    W: 0,
    H: 0,
    mode: "idle",
    spin: 0,
    scale: 1,
    tScale: 1,
    flash: 0,
    mx: -999,
    my: -999,
    t0: 0,
  });

  const reduceMotion =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Assemble dots from outside on first mount
  useEffect(() => {
    const dotsArr: Dot[] = [];
    for (let i = 0; i < N; i++) {
      const a = i * GOLDEN_ANGLE_RAD;
      const r = Math.sqrt((i + 0.5) / N);
      const b = Math.random() * 6.28318530718;
      const o = 1.6 + Math.random() * 1.2;
      dotsArr.push({
        tx: Math.cos(a) * r,
        ty: Math.sin(a) * r,
        sx: Math.cos(b) * o,
        sy: Math.sin(b) * o,
        r,
        d: Math.random() * 0.5 + r * 0.7,
        z: 1.1 + 1.9 * r,
      });
    }
    dotsRef.current = dotsArr;
    onReady?.();
  }, [onReady]);

  // Start time after mount (not during render)
  useEffect(() => {
    stateRef.current.t0 = performance.now();
  }, []);

  // Sync prop mode to internal state
  useEffect(() => {
    stateRef.current.mode = mode;
    stateRef.current.tScale =
      mode === "load" ? 0.55 : mode === "ok" ? 1.25 : mode === "pw" ? 0.82 : 1;
  }, [mode]);

  // Animation loop + event listeners
  useEffect(() => {
    const el = brandRef.current;
    if (!el) return;

    // Local draw function — closure over refs, safe in effect
    const drawFrame = (now: number, ctx: CanvasRenderingContext2D) => {
      const s = stateRef.current;
      const t0 = s.t0 ?? now;
      const t = (now - t0) / 1000;
      s.scale += (s.tScale - s.scale) * 0.06;
      s.flash += ((s.mode === "ok" ? 1 : 0) - s.flash) * 0.08;
      s.spin +=
        s.mode === "load" ? 0.035 : s.mode === "pw" ? 0.015 : 0.0012;

      const W = s.W,
        H = s.H;
      const R = Math.min(W, H) * 0.36;
      const cx = W / 2;
      const cy = H * 0.46;
      const breath = 1 + Math.sin(t * 0.8) * 0.015;
      const cs = Math.cos(s.spin);
      const sn = Math.sin(s.spin);

      ctx.clearRect(0, 0, W, H);

      for (const p of dotsRef.current) {
        const k = reduceMotion
          ? 1
          : Math.min(1, Math.max(0, (t - 0.25 - p.d * 0.9) / 1.3));
        const easeK = 1 - Math.pow(1 - k, 3);
        const ux = p.sx + (p.tx - p.sx) * easeK;
        const uy = p.sy + (p.ty - p.sy) * easeK;
        const baseScale =
          s.scale *
          breath *
          (s.mode === "load" ? 1 + Math.sin(t * 5 - p.r * 6) * 0.04 : 1) *
          (s.mode === "pw" ? 1.05 : 1);
        let x =
          cx +
          (ux * cs - uy * sn) * R * baseScale *
            (s.mode === "ok" ? 1.18 : 1);
        let y =
          cy +
          (ux * sn + uy * cs) * R * baseScale *
            (s.mode === "ok" ? 1.18 : 1);

        const dx = x - s.mx;
        const dy = y - s.my;
        const dd = Math.sqrt(dx * dx + dy * dy);
        if (dd < 110 && dd > 0) {
          const f = (1 - dd / 110) * 18;
          x += (dx / dd) * f;
          y += (dy / dd) * f;
        }

        const al =
          (0.25 + 0.75 * (1 - p.r * 0.6)) * Math.min(1, easeK * 1.5) *
          (s.mode === "ok" ? 1 + s.flash * 0.5 : 1);
        const flashMult = 1 + s.flash * 0.5;
        const r = 199 + 56 * flashMult;
        const g = 154 + 80 * flashMult;
        const b = 59 + 100 * flashMult;
        ctx.fillStyle = `rgba(${Math.round(r)},${Math.round(g)},${Math.round(
          b
        )},${Math.min(1, al).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(x, y, p.z * (1 + flashMult * 0.3), 0, 6.28318530718);
        ctx.fill();
      }

      if (!reduceMotion && !hiddenRef.current) {
        rafRef.current = requestAnimationFrame((n) => drawFrame(n, ctx));
      }
    };

    // Resize handler
    const size = () => {
      const cv = canvasRef.current;
      if (!cv) return;
      const d = Math.min(window.devicePixelRatio || 1, 2);
      const bb = el.getBoundingClientRect();
      stateRef.current.W = bb.width;
      stateRef.current.H = bb.height;
      cv.width = bb.width * d;
      cv.height = bb.height * d;
      cv.style.width = `${bb.width}px`;
      cv.style.height = `${bb.height}px`;
      const ctx = cv.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(d, 0, 0, d, 0, 0);
    };

    const onVisibility = () => {
      hiddenRef.current = document.visibilityState === "hidden";
      if (!hiddenRef.current && dotsRef.current.length > 0) {
        const ctx = canvasRef.current!.getContext("2d");
        if (ctx) drawFrame(0, ctx);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const bb = el.getBoundingClientRect();
      stateRef.current.mx = e.clientX - bb.left;
      stateRef.current.my = e.clientY - bb.top;
    };

    const onPointerLeave = () => {
      stateRef.current.mx = -999;
      stateRef.current.my = -999;
    };

    const onResize = size;

    el.addEventListener("pointermove", onPointerMove);
    el.addEventListener("pointerleave", onPointerLeave);
    el.addEventListener("resize", onResize);
    document.addEventListener("visibilitychange", onVisibility);

    size();
    if (!reduceMotion && dotsRef.current.length > 0) {
      const ctx = el.querySelector("canvas")!.getContext("2d")!;
      rafRef.current = requestAnimationFrame((n) => drawFrame(n, ctx));
    }

    return () => {
      el.removeEventListener("pointermove", onPointerMove);
      el.removeEventListener("pointerleave", onPointerLeave);
      el.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibility);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [reduceMotion]);

  if (reduceMotion) {
    return (
      <div
        ref={brandRef}
        className={`absolute inset-0 -z-10 pointer-events-none ${className}`}
      />
    );
  }

  return (
    <div
      ref={brandRef}
      className={`absolute inset-0 -z-10 pointer-events-none ${className}`}
    >
      <canvas ref={canvasRef} aria-hidden="true" />
    </div>
  );
}
