import type { CSSProperties, ReactNode } from "react";
import { PEBBLES, PLANTS } from "./AuthScene";

/* De moestuin van de loginpagina als rustige strook onderaan de andere
   pagina's: zelfde planten en kleuren. Bij een paginawissel komen ze even op. */

/** Breder dan de scène op de login, zodat de planten op elk scherm klein blijven. */
const WIDTH = 2400;

/** [plant, x, schaal] */
const ROW: [string, number, number][] = [
  ["sunflower", 60, 1],
  ["cabbage", 160, 1],
  ["carrot", 262, 1],
  ["carrot", 312, 0.9],
  ["tomato", 420, 0.95],
  ["pumpkin", 540, 1],
  ["beet", 660, 1],
  ["beet", 716, 0.9],
  ["corn", 820, 0.9],
  ["cabbage", 934, 1],
  ["carrot", 1036, 0.95],
  ["carrot", 1086, 1.05],
  ["sunflower", 1190, 0.9],
  ["pumpkin", 1310, 1.05],
  ["beet", 1430, 0.95],
  ["beet", 1484, 1],
  ["tomato", 1590, 1],
  ["cabbage", 1700, 1],
  ["carrot", 1800, 1],
  ["carrot", 1850, 0.9],
  ["corn", 1960, 0.95],
  ["pumpkin", 2080, 0.95],
  ["beet", 2200, 1],
  ["sunflower", 2320, 1],
];

const HILL_FAR = "M0 170C260 80 560 110 860 165S1460 80 1800 140S2240 110 2400 150V400H0Z";
const HILL = "M0 225C300 170 560 240 880 214S1440 165 1760 218S2200 190 2400 222V400H0Z";

const SOIL_EDGE = Array.from({ length: WIDTH / 120 - 1 }, (_, i) => `T${(i + 2) * 120} 272`).join("");

/** Alleen lucht en heuvels, voor achter het canvas: planten zouden daar afleiden van de tuin zelf. */
export function CanvasLand() {
  return (
    <svg
      className="canvas-land"
      viewBox={`0 72 ${WIDTH} 230`}
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
      focusable="false"
    >
      <path className="as-hill-far" d={HILL_FAR} />
      <path className="as-hill" d={HILL} />
    </svg>
  );
}

/** Sluit een pagina af. `children` (de voettekst) staat op de aarde onder de planten. */
export function PageLand({ children }: { children?: ReactNode }) {
  return (
    <div className="land">
      <svg
        className="land-art"
        viewBox={`0 72 ${WIDTH} 308`}
        preserveAspectRatio="xMidYMax slice"
        aria-hidden="true"
        focusable="false"
      >
        <path className="as-hill-far" d={HILL_FAR} />
        <path className="as-hill" d={HILL} />
        <path className="as-soil" d={`M0 272Q60 265 120 272${SOIL_EDGE}V402H0Z`} />
        <path className="as-soil-deep" d="M0 358Q300 344 600 356T1200 354T1800 357T2400 352V402H0Z" />
        <g className="land-crops" transform="translate(0 272)">
          {[0, 1400].flatMap((offset) =>
            PEBBLES.map(([x, y, r]) => (
              <ellipse key={offset + x} className="as-pebble" cx={offset + x} cy={y} rx={r} ry={r * 0.65} />
            ))
          )}
          {ROW.map(([kind, x, s], i) => {
            const { top: Top, root: Root } = PLANTS[kind];
            return (
              <g
                key={x}
                transform={`translate(${x} 2) scale(${s})`}
                style={{ "--at": `${60 + ((i * 5) % 8) * 60}ms` } as CSSProperties}
              >
                {Root && (
                  <g className="land-root">
                    <Root />
                  </g>
                )}
                <g className="land-grow">
                  <Top />
                </g>
              </g>
            );
          })}
        </g>
      </svg>
      {children}
    </div>
  );
}
