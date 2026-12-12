"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

const EASE = "cubic-bezier(0.16, 1, 0.3, 1)";
const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Saldo che scorre fino al nuovo valore e mostra per un attimo la differenza
 * (“−50” quando punti, “+120” quando vinci): si capisce subito quanto si spende.
 */
export function Balance({ value }: { value: number }) {
  const [shown, setShown] = useState(value);
  const [delta, setDelta] = useState<{ n: number; k: number } | null>(null);
  const prev = useRef(value);
  useEffect(() => {
    const from = prev.current;
    prev.current = value;
    if (from === value) return;
    setDelta({ n: value - from, k: Date.now() });
    if (reduced()) return setShown(value);
    const t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / 500);
      const e = 1 - Math.pow(1 - p, 3);
      setShown(Math.round(from + (value - from) * e));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  useEffect(() => {
    if (!delta) return;
    const id = setTimeout(() => setDelta(null), 1400);
    return () => clearTimeout(id);
  }, [delta]);
  return (
    <span className="balance">
      <Chip size={18} />
      <b>{shown}</b>
      {delta && (
        <span key={delta.k} className={`delta ${delta.n > 0 ? "up" : "down"}`} aria-hidden="true">
          {delta.n > 0 ? "+" : "−"}
          {Math.abs(delta.n)}
        </span>
      )}
    </span>
  );
}

/** Quota che lampeggia quando cambia (qualcuno ha puntato). */
export function Odds({ value }: { value: number | null }) {
  const prev = useRef(value);
  const [flash, setFlash] = useState(0);
  useEffect(() => {
    if (prev.current !== value && prev.current !== null && value !== null) setFlash((f) => f + 1);
    prev.current = value;
  }, [value]);
  return (
    <span key={flash} className={`q ${flash ? "changed" : ""}`}>
      {value ? "×" + value.toFixed(2) : "—"}
    </span>
  );
}

/** Una fiche vista dall'alto. */
export function Chip({ size = 20, tone = "gold" }: { size?: number; tone?: "gold" | "wine" | "white" }) {
  const fill = tone === "gold" ? "#f2b705" : tone === "wine" ? "#7b1330" : "#f6eef0";
  const ring = tone === "white" ? "#7b1330" : "#fff";
  return (
    <svg className="chip-ico" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="11" fill={fill} />
      <circle cx="12" cy="12" r="7.5" fill="none" stroke={ring} strokeWidth="1.6" strokeDasharray="3.2 2.6" opacity=".85" />
      <circle cx="12" cy="12" r="4.2" fill={fill} stroke={ring} strokeWidth="1" opacity=".9" />
    </svg>
  );
}

/** Pila di fiche che cade una volta, nella schermata d'ingresso. */
export function ChipStack() {
  const chips: { tone: "gold" | "wine" | "white"; y: number }[] = [
    { tone: "wine", y: 54 },
    { tone: "white", y: 40 },
    { tone: "gold", y: 26 },
  ];
  return (
    <svg className="stack" width="96" height="84" viewBox="0 0 96 84" aria-hidden="true">
      {chips.map((c, i) => {
        const fill = c.tone === "gold" ? "#f2b705" : c.tone === "wine" ? "#5c0e24" : "#f6eef0";
        const edge = c.tone === "gold" ? "#c79500" : c.tone === "wine" ? "#3a0d1b" : "#cdbcc1";
        const ring = c.tone === "white" ? "#7b1330" : "#fff";
        return (
          <g key={i} className="stack-chip" style={{ animationDelay: `${i * 90}ms` }}>
            <ellipse cx="48" cy={c.y + 8} rx="40" ry="14" fill={edge} />
            <rect x="8" y={c.y} width="80" height="8" fill={edge} />
            <ellipse cx="48" cy={c.y} rx="40" ry="14" fill={fill} />
            <ellipse cx="48" cy={c.y} rx="27" ry="9" fill="none" stroke={ring} strokeWidth="2" strokeDasharray="6 5" opacity=".8" />
          </g>
        );
      })}
    </svg>
  );
}

export function CheckIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-label="suggerito" role="img">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

/** Le righe con `data-flip` scivolano al nuovo posto quando l'ordine cambia (classifica). */
export function useFlip(ref: React.RefObject<HTMLElement | null>) {
  const last = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const next = new Map<string, number>();
    root.querySelectorAll<HTMLElement>("[data-flip]").forEach((el) => {
      const key = el.dataset.flip!;
      const top = el.getBoundingClientRect().top + window.scrollY;
      next.set(key, top);
      const before = last.current.get(key);
      if (before !== undefined && Math.abs(before - top) > 2 && !reduced())
        el.animate([{ transform: `translateY(${before - top}px)` }, { transform: "none" }], { duration: 450, easing: EASE });
    });
    last.current = next;
  });
}
