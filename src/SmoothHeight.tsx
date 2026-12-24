import { useLayoutEffect, useRef, type ReactNode } from "react";

const DURATION = 260;
const EASING = "cubic-bezier(0.22, 1, 0.36, 1)";

/** Laat de hoogte vloeiend meebewegen als de inhoud groter of kleiner wordt. */
export function SmoothHeight({ children }: { children: ReactNode }) {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;
    let { width, height } = inner.getBoundingClientRect();
    let anim: Animation | null = null;

    // De observer vuurt vóór het tekenen, dus de nieuwe hoogte flitst niet even op.
    const observer = new ResizeObserver(() => {
      const next = inner.getBoundingClientRect();
      const widthChanged = Math.abs(next.width - width) > 0.5;
      const heightChanged = Math.abs(next.height - height) > 0.5;
      // Halverwege een animatie: ga verder vanaf de hoogte die nu zichtbaar is.
      const from = anim?.playState === "running" ? outer.getBoundingClientRect().height : height;
      width = next.width;
      height = next.height;
      if (!widthChanged && !heightChanged) return;

      anim?.cancel();
      anim = null;
      // Venster geschaald: direct volgen, niet animeren.
      if (widthChanged || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      anim = outer.animate(
        [
          { height: `${from}px`, overflow: "clip" },
          { height: `${height}px`, overflow: "clip" },
        ],
        { duration: DURATION, easing: EASING }
      );
    });
    observer.observe(inner);
    return () => {
      observer.disconnect();
      anim?.cancel();
    };
  }, []);

  return (
    <div ref={outerRef} className="smooth-height">
      <div ref={innerRef} className="smooth-height-inner">
        {children}
      </div>
    </div>
  );
}
