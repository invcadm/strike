"use client";
import { useRef, type PointerEvent, type ReactNode } from "react";

/**
 * Pointer-reactive 3D tilt with a light glare. Original implementation:
 * no external library, no re-render on move, disabled for touch and reduced motion.
 */
export function Tilt({
  children,
  className = "",
  max = 5,
}: {
  children: ReactNode;
  className?: string;
  max?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const glare = useRef<HTMLSpanElement>(null);

  const reset = () => {
    if (ref.current) ref.current.style.transform = "";
    if (glare.current) glare.current.style.background = "transparent";
  };

  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - 0.5;
    const py = (e.clientY - r.top) / r.height - 0.5;
    el.style.transform = `perspective(900px) rotateX(${(-py * max).toFixed(2)}deg) rotateY(${(px * max).toFixed(2)}deg)`;
    if (glare.current) {
      glare.current.style.background = `radial-gradient(220px circle at ${((px + 0.5) * 100).toFixed(1)}% ${((py + 0.5) * 100).toFixed(1)}%, color-mix(in oklab, var(--fg) 12%, transparent), transparent 65%)`;
    }
  };

  return (
    <div ref={ref} onPointerMove={move} onPointerLeave={reset} className={`tilt ${className}`}>
      {children}
      <span ref={glare} className="tilt-glare" aria-hidden />
    </div>
  );
}