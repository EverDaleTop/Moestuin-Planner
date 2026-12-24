import type { CSSProperties, ReactNode } from "react";

/* Getekende moestuin achter de loginpagina. Elke plant staat met zijn voet op
   (0,0): omhoog is negatief, onder de grond positief. Zo kan CSS ze vanaf de
   grond laten groeien (zie .as-* in App.css). */

const LEAF = "#5FA55A";
const LEAF_DARK = "#2F7F58";
const LEAF_LIGHT = "#8CC27F";
const STEM = "#3F8A4F";

interface LeafProps {
  x?: number;
  y?: number;
  /** draaiing in graden; 0 wijst naar rechts, -90 omhoog */
  r: number;
  l: number;
  w: number;
  c?: string;
  d?: string;
}

/** Blad met een lichte en een donkere helft. */
function Leaf({ x = 0, y = 0, r, l, w, c = LEAF, d = LEAF_DARK }: LeafProps) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${r})`}>
      <path d={`M0 0Q${l * 0.4} ${-w} ${l} 0Z`} fill={c} />
      <path d={`M0 0Q${l * 0.4} ${w} ${l} 0Z`} fill={d} />
    </g>
  );
}

function Sunflower() {
  return (
    <>
      <path d="M0 2C-6 -60 8 -120 0 -180" stroke={STEM} strokeWidth={7} fill="none" />
      <Leaf y={-46} r={-28} l={54} w={26} />
      <Leaf y={-70} r={-150} l={52} w={-26} />
      <Leaf y={-108} r={-32} l={42} w={20} />
      <Leaf y={-128} r={-146} l={36} w={-18} />
      <g transform="translate(0 -186)">
        {Array.from({ length: 16 }, (_, i) => (
          <Leaf key={i} r={i * 22.5} l={42} w={13} c="#F7CB62" d="#EDA72F" />
        ))}
        <circle r={20} fill="#6B3F22" />
        <circle r={12} fill="#54301A" />
      </g>
    </>
  );
}

function Tomato() {
  const fruit = [
    [-20, -52, 13],
    [21, -76, 14],
    [-19, -112, 12],
    [17, -138, 10],
  ];
  return (
    <>
      <path d="M7 6V-190" stroke="#B98A5A" strokeWidth={6} strokeLinecap="round" />
      <path d="M0 2C-10 -40 14 -70 2 -110S8 -150 4 -172" stroke={STEM} strokeWidth={5} fill="none" />
      {[-30, -62, -94, -126, -154].map((y, i) => {
        const side = i % 2 ? -1 : 1;
        const s = 1 - i * 0.1;
        return (
          <g key={y} transform={`translate(2 ${y}) scale(${side * s} ${s})`}>
            <Leaf r={-22} l={50} w={17} />
            <Leaf x={14} y={-5} r={-68} l={28} w={11} c={LEAF_LIGHT} d={LEAF} />
            <Leaf x={16} y={-5} r={24} l={28} w={11} />
          </g>
        );
      })}
      <Leaf x={4} y={-168} r={-60} l={26} w={10} c={LEAF_LIGHT} d={LEAF} />
      <Leaf x={4} y={-168} r={-125} l={26} w={-10} c={LEAF_LIGHT} d={LEAF} />
      {fruit.map(([x, y, r]) => (
        <g key={y} transform={`translate(${x} ${y})`}>
          <circle r={r} fill="#E4573A" />
          <path d={`M0 ${-r}A${r} ${r} 0 0 1 0 ${r}Z`} fill="#C93A1B" />
          {[-160, -125, -90, -55, -20].map((a) => (
            <Leaf key={a} y={-r + 3} r={a + 180} l={9} w={3} c={LEAF_DARK} />
          ))}
        </g>
      ))}
    </>
  );
}

function Corn() {
  return (
    <>
      <path d="M0 2V-178" stroke={STEM} strokeWidth={8} />
      {[-125, -108, -90, -72, -55].map((r) => (
        <path key={r} d="M0 0L30 0" transform={`translate(0 -176) rotate(${r})`} stroke="#E0B25A" strokeWidth={4} strokeLinecap="round" />
      ))}
      {[
        [-20, 1, 1],
        [-48, -1, 1.05],
        [-92, 1, 0.95],
        [-122, -1, 0.85],
        [-148, 1, 0.65],
      ].map(([y, side, s]) => (
        <g key={y} transform={`translate(0 ${y}) scale(${side * s} ${s})`}>
          <path d="M0 0C18 -48 52 -48 72 -8C50 -30 24 -24 0 14Z" fill={side > 0 ? LEAF : LEAF_DARK} />
        </g>
      ))}
      <g transform="translate(7 -72) rotate(16)">
        <rect x={-9} y={-44} width={18} height={50} rx={9} fill="#F7CB62" />
        <path d="M0 -44A9 9 0 0 1 9 -35V-3A9 9 0 0 1 0 6Z" fill="#EDA72F" />
        <path d="M-12 -14Q-10 12 0 14Q10 12 12 -14Q4 -4 0 -4T-12 -14Z" fill={LEAF_LIGHT} />
      </g>
    </>
  );
}

function CarrotTop() {
  return (
    <>
      {[-128, -109, -90, -71, -52].map((r, i) => {
        const l = [44, 58, 66, 58, 44][i];
        return (
          <g key={r} transform={`rotate(${r})`}>
            <path d={`M0 0H${l}`} stroke={STEM} strokeWidth={3} strokeLinecap="round" />
            {[0.38, 0.58, 0.78].map((t) => (
              <g key={t}>
                <Leaf x={l * t} r={-42} l={17} w={7} c={LEAF_LIGHT} d={LEAF} />
                <Leaf x={l * t} r={42} l={17} w={7} />
              </g>
            ))}
            <Leaf x={l - 4} r={0} l={16} w={7} c={LEAF_LIGHT} d={LEAF} />
          </g>
        );
      })}
    </>
  );
}

function CarrotRoot() {
  return (
    <>
      <path d="M-14 -3Q0 -9 14 -3C15 28 7 56 0 78C-7 56 -15 28 -14 -3Z" fill="#F0913A" />
      <path d="M0 -6Q8 -6 14 -3C15 28 7 56 0 78Z" fill="#DD7A2F" />
      <path d="M-12 14H-3M12 24H4M-8 38H-1M7 48H2" stroke="#B85C18" strokeWidth={2.5} strokeLinecap="round" />
    </>
  );
}

function BeetTop() {
  return (
    <>
      {[-134, -112, -90, -68, -46].map((r, i) => {
        const l = [40, 54, 64, 54, 40][i];
        return (
          <g key={r} transform={`rotate(${r})`}>
            <Leaf x={14} r={0} l={l} w={20} c={i % 2 ? LEAF : LEAF_LIGHT} d={i % 2 ? LEAF_DARK : LEAF} />
            <path d={`M0 0H${l * 0.85}`} stroke="#B03A62" strokeWidth={3.5} strokeLinecap="round" />
          </g>
        );
      })}
    </>
  );
}

function BeetRoot() {
  return (
    <>
      <path d="M-9 -4H9C25 0 27 24 14 36C6 44 3 54 0 68C-3 54 -6 44 -14 36C-27 24 -25 0 -9 -4Z" fill="#A23A62" />
      <path d="M0 -4H9C25 0 27 24 14 36C6 44 3 54 0 68Z" fill="#7E2A4C" />
    </>
  );
}

function Cabbage() {
  return (
    <>
      <path d="M0 4C-30 6 -58 -10 -56 -40C-40 -48 -14 -34 0 4Z" fill={LEAF_DARK} />
      <path d="M0 4C30 6 58 -10 56 -40C40 -48 14 -34 0 4Z" fill="#256848" />
      <circle cy={-30} r={33} fill={LEAF_LIGHT} />
      <path d="M0 -63A33 33 0 0 1 0 3Z" fill="#76B36C" />
      <path d="M0 2V-54M0 -12L-17 -30M0 -12L17 -30M0 -30L-11 -45M0 -30L11 -45" stroke="#C5E0B4" strokeWidth={2.5} strokeLinecap="round" fill="none" />
      <path d="M0 5C-22 8 -46 0 -44 -24C-24 -26 -6 -14 0 5Z" fill={LEAF} />
      <path d="M0 5C22 8 46 0 44 -24C24 -26 6 -14 0 5Z" fill="#4A9150" />
    </>
  );
}

function Pumpkin() {
  return (
    <>
      <path d="M0 -56Q-2 -72 12 -76" stroke={LEAF_DARK} strokeWidth={8} strokeLinecap="round" fill="none" />
      <ellipse cx={-32} cy={-27} rx={20} ry={27} fill="#F0913A" />
      <ellipse cx={32} cy={-27} rx={20} ry={27} fill="#C85F1A" />
      <ellipse cx={-16} cy={-29} rx={20} ry={31} fill="#F5A551" />
      <ellipse cx={16} cy={-29} rx={20} ry={31} fill="#DD7A2F" />
      <ellipse cy={-30} rx={15} ry={32} fill="#F0913A" />
      <Leaf x={-2} y={-58} r={-160} l={38} w={-18} />
    </>
  );
}

export const PLANTS: Record<string, { top: () => ReactNode; root?: () => ReactNode }> = {
  sunflower: { top: Sunflower },
  tomato: { top: Tomato },
  corn: { top: Corn },
  carrot: { top: CarrotTop, root: CarrotRoot },
  beet: { top: BeetTop, root: BeetRoot },
  cabbage: { top: Cabbage },
  pumpkin: { top: Pumpkin },
};

/** [plant, x, schaal]. Een telefoon toont alleen het deel tot ongeveer x=680. */
const ROW: [string, number, number][] = [
  ["sunflower", 62, 1],
  ["carrot", 140, 0.95],
  ["carrot", 188, 1.05],
  ["tomato", 278, 1],
  ["cabbage", 376, 1],
  ["beet", 462, 1],
  ["beet", 516, 0.9],
  ["corn", 604, 1],
  ["pumpkin", 706, 1.05],
  ["carrot", 796, 1],
  ["carrot", 844, 0.9],
  ["tomato", 930, 0.95],
  ["cabbage", 1030, 1],
  ["beet", 1116, 1],
  ["corn", 1200, 0.95],
  ["pumpkin", 1296, 0.95],
  ["sunflower", 1390, 1.05],
];

export const PEBBLES = [
  [100, 44, 9], [236, 70, 7], [330, 38, 10], [420, 84, 8], [570, 58, 9], [660, 90, 7], [752, 46, 10],
  [890, 74, 8], [980, 40, 9], [1070, 88, 7], [1160, 60, 9], [1250, 92, 8], [1350, 48, 10],
];

export function AuthScene() {
  return (
    <div className="as" aria-hidden="true">
      <span className="as-stars" />
      <span className="as-sun" />
      <span className="as-moon" />
      <svg className="as-land" viewBox="0 0 1440 400" focusable="false">
        <path className="as-hill-far" d="M0 180C200 90 420 100 640 170S1120 70 1440 150V400H0Z" />
        <path className="as-hill" d="M0 232C260 170 460 240 720 214S1180 160 1440 222V400H0Z" />
        <path
          className="as-soil"
          d="M0 276Q60 264 120 272T240 272T360 270T480 273T600 270T720 273T840 270T960 273T1080 270T1200 273T1320 270T1440 274V402H0Z"
        />
        <path className="as-soil-deep" d="M0 356Q180 342 360 354T720 352T1080 355T1440 350V402H0Z" />
        <g transform="translate(0 272)">
          {PEBBLES.map(([x, y, r]) => (
            <ellipse key={x} className="as-pebble" cx={x} cy={y} rx={r} ry={r * 0.65} />
          ))}
          {ROW.map(([kind, x, s], i) => {
            const { top: Top, root: Root } = PLANTS[kind];
            const style = {
              "--at": `${150 + (i % 8) * 110}ms`,
              "--sway": `${4.5 + (i % 3) * 0.8}s`,
            } as CSSProperties;
            return (
              <g key={x} transform={`translate(${x} 2) scale(${s})`} style={style}>
                {Root && (
                  <g className="as-root">
                    <Root />
                  </g>
                )}
                <g className="as-grow">
                  <g className={kind === "pumpkin" || kind === "cabbage" ? undefined : "as-sway"}>
                    <Top />
                  </g>
                </g>
              </g>
            );
          })}
        </g>
      </svg>
    </div>
  );
}
