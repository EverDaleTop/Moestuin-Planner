import { useLayoutEffect, useRef } from "react";

const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";

/**
 * Laat kinderen met `data-flip` vloeiend naar hun nieuwe plek schuiven als de
 * volgorde verandert, en nieuwe kinderen infaden. `signature` beschrijft de
 * volgorde; alleen als die wijzigt wordt er geanimeerd.
 */
export function useFlip<T extends HTMLElement>(signature: string) {
  const ref = useRef<T | null>(null);
  const prev = useRef<{ signature: string; pos: Map<string, { x: number; y: number }> } | null>(null);

  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    // offsetLeft/Top: los van scrollen en van nog lopende animaties.
    const els = [...root.querySelectorAll<HTMLElement>("[data-flip]")];
    const pos = new Map(els.map((el) => [el.dataset.flip!, { x: el.offsetLeft, y: el.offsetTop }]));
    const before = prev.current;
    prev.current = { signature, pos };
    if (!before || before.signature === signature) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    for (const el of els) {
      const from = before.pos.get(el.dataset.flip!);
      const to = pos.get(el.dataset.flip!)!;
      if (!from) {
        el.animate([{ opacity: 0, transform: "scale(0.97)" }, {}], { duration: 260, easing: EASE });
      } else if (from.x !== to.x || from.y !== to.y) {
        el.animate(
          [{ transform: `translate(${from.x - to.x}px, ${from.y - to.y}px)` }, { transform: "none" }],
          { duration: 420, easing: EASE }
        );
      }
    }
  });

  return ref;
}
