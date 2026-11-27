/**
 * Landing illustrations (Polliny DS): 120-unit grid drawn at 256px, 1px lines in three
 * greys, hexagon nodes, one pollen dot. Classes are styled in landing.css; moving dots
 * carry `moving` so reduced motion hides them.
 */

import { useId } from "react";

export function Hex({ size = 22, core = false }: { size?: number; core?: boolean }) {
  return (
    <svg width={size} height={Math.round((size * 32) / 28)} viewBox="0 0 28 32" aria-hidden>
      <polygon points="14,1 27,8.5 27,23.5 14,31 1,23.5 1,8.5" fill="#f5b83d" />
      {core && <circle cx="14" cy="16" r="4.5" fill="#1c1404" />}
    </svg>
  );
}

const MARK_ANGLES = [0, 60, 120, 180, 240, 300];

/**
 * Brand mark: a hexagon split into six petals around an open centre. Each petal is
 * one sixth of the hex cut by a disk, so its inner tip rounds toward the centre.
 */
export function Mark({ size = 32, color = "#f5b83d" }: { size?: number; color?: string }) {
  const id = useId();
  // The hex is 96 units tall in a 100-unit box, so it fills the box edge to edge vertically.
  return (
    <svg className="pl-mark" width={size * 0.866} height={size} viewBox="-41.6 -48 83.2 96" aria-hidden>
      <defs>
        <clipPath id={`${id}s`}>
          <polygon points="0,0 20.78,-36 0,-48 -20.78,-36" />
        </clipPath>
        <mask id={`${id}m`}>
          {MARK_ANGLES.map((a) => (
            <circle key={a} cy="-48" r="31" fill="#fff" clipPath={`url(#${id}s)`} transform={`rotate(${a})`} />
          ))}
          {MARK_ANGLES.map((a) => (
            <line key={a} x2="20.78" y2="-36" stroke="#000" strokeWidth="4.4" transform={`rotate(${a})`} />
          ))}
        </mask>
      </defs>
      <rect x="-48" y="-48" width="96" height="96" fill={color} mask={`url(#${id}m)`} />
    </svg>
  );
}

/** Brand lockup: the mark and the wordmark, sized for the nav. */
export function Logo() {
  return (
    <>
      <Mark />
      <span className="pl-wordmark">Polliny</span>
    </>
  );
}

export function ArrowRight() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M3 8h10M9 4l4 4-4 4" />
    </svg>
  );
}

/** Marks a link that leaves the site. */
export function ArrowUpRight() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M5 11l6-6M6 5h5v5" />
    </svg>
  );
}

/** 01: one agent sends one tagged link to a shop. */
export function IlLink() {
  return (
    <svg className="il" viewBox="0 0 120 120" role="img" aria-label="One agent sends one tagged link to a shop">
      <path className="g3" d="M22 38 A22 22 0 0 1 22 82" />
      <path className="g3 dash" d="M22 28 A32 32 0 0 1 22 92" />
      <line className="g2 flow" x1="28" y1="60" x2="89" y2="60" />
      <polygon className="n1" points="22.0,54.0 27.2,57.0 27.2,63.0 22.0,66.0 16.8,63.0 16.8,57.0" />
      <rect className="n1" x="48" y="54" width="20" height="12" rx="6" />
      <circle className="fp" cx="54" cy="60" r="1.6" />
      <polygon className="n2" points="102.1,43.0 107.7,46.2 107.7,52.8 102.1,56.0 96.5,52.8 96.5,46.2" />
      <polygon className="n2" points="102.1,64.0 107.7,67.2 107.7,73.8 102.1,77.0 96.5,73.8 96.5,67.2" />
      <polygon className="n1" points="96.0,53.5 101.6,56.8 101.6,63.2 96.0,66.5 90.4,63.2 90.4,56.8" />
      <circle className="fp moving" r="1.8">
        <animateMotion dur="2.6s" repeatCount="indefinite" path="M30 60 H88" />
      </circle>
    </svg>
  );
}

/** 02: a commission moves from the vault's free ring into its locked core. */
export function IlLock() {
  return (
    <svg className="il" viewBox="0 0 120 120" role="img" aria-label="A commission moves from the outer free ring of the vault into its locked core">
      <polygon className="g2" points="60.0,26.0 89.4,43.0 89.4,77.0 60.0,94.0 30.6,77.0 30.6,43.0" />
      <line className="g3" x1="60" y1="26" x2="60" y2="40" />
      <line className="g3" x1="89.4" y1="43" x2="77.3" y2="50" />
      <line className="g3" x1="89.4" y1="77" x2="77.3" y2="70" />
      <line className="g3" x1="60" y1="94" x2="60" y2="80" />
      <line className="g3" x1="30.6" y1="77" x2="42.7" y2="70" />
      <line className="g3" x1="30.6" y1="43" x2="42.7" y2="50" />
      <polygon className="g1" points="60.0,40.0 77.3,50.0 77.3,70.0 60.0,80.0 42.7,70.0 42.7,50.0" />
      <line className="g2" x1="6" y1="60" x2="30.6" y2="60" />
      <polygon className="fp pulse" points="60.0,54.0 65.2,57.0 65.2,63.0 60.0,66.0 54.8,63.0 54.8,57.0" />
      <circle className="f1 moving" r="1.6">
        <animateMotion dur="2.4s" repeatCount="indefinite" path="M6 60 H52" />
      </circle>
    </svg>
  );
}

const TICKS: [number, number, number, number][] = [
  [60, 25, 60, 22],
  [77.5, 29.7, 79, 27.1],
  [90.3, 42.5, 92.9, 41],
  [95, 60, 98, 60],
  [90.3, 77.5, 92.9, 79],
  [77.5, 90.3, 79, 92.9],
  [60, 95, 60, 98],
  [42.5, 90.3, 41, 92.9],
  [29.7, 77.5, 27.1, 79],
  [25, 60, 22, 60],
  [29.7, 42.5, 27.1, 41],
  [42.5, 29.7, 41, 27.1],
];

/** 03: a countdown ring around the held commission, with a refund branch. */
export function IlHold() {
  return (
    <svg className="il" viewBox="0 0 120 120" role="img" aria-label="A countdown ring around the held commission, with a branch that returns a refund">
      {TICKS.map(([x1, y1, x2, y2]) => (
        <line key={`${x1}-${y1}`} className="g2" x1={x1} y1={y1} x2={x2} y2={y2} />
      ))}
      <circle className="g3" cx="60" cy="60" r="30" />
      <circle className="sp sweep" cx="60" cy="60" r="30" pathLength={100} transform="rotate(-90 60 60)" />
      <path className="g2 dash" d="M34 75 C20 88 22 104 40 106" />
      <circle className="n2" cx="40" cy="106" r="2.5" />
      <circle className="n1" cx="60" cy="30" r="2.5" />
      <polygon className="n1" points="60.0,54.0 65.2,57.0 65.2,63.0 60.0,66.0 54.8,63.0 54.8,57.0" />
    </svg>
  );
}

/** 04: one payout splits into a wide stream to the agent and a thin one to the platform. */
export function IlRelease() {
  return (
    <svg className="il" viewBox="0 0 120 120" role="img" aria-label="One payout splits into a wide stream to the agent and a thin one to the platform">
      <path className="g1" d="M52.5 59 C70 59 70 36 90.5 36" />
      <path className="g3" d="M52.5 61 C70 61 70 84 96 84" />
      <line className="g1" x1="23.2" y1="60" x2="47.5" y2="60" />
      <polygon className="n1" points="18.0,54.0 23.2,57.0 23.2,63.0 18.0,66.0 12.8,63.0 12.8,57.0" />
      <circle className="n1" cx="50" cy="60" r="2.5" />
      <polygon className="n1" points="100.0,25.0 109.5,30.5 109.5,41.5 100.0,47.0 90.5,41.5 90.5,30.5" />
      <polygon className="fp" points="100,32 103.5,34 103.5,38 100,40 96.5,38 96.5,34" />
      <circle className="n2" cx="98.5" cy="84" r="2.5" />
      <circle className="fp moving" r="1.8">
        <animateMotion dur="2.4s" repeatCount="indefinite" path="M52.5 59 C70 59 70 36 90.5 36" />
      </circle>
      <circle className="f3 moving" r="1.2">
        <animateMotion dur="2.4s" repeatCount="indefinite" path="M52.5 61 C70 61 70 84 96 84" />
      </circle>
    </svg>
  );
}

const SPOKES: [number, number, number, number][] = [
  [60, 14, 60, 38],
  [99.8, 37, 79.1, 49],
  [99.8, 83, 79.1, 71],
  [60, 106, 60, 82],
  [20.2, 83, 40.9, 71],
  [20.2, 37, 40.9, 49],
];

/** Why 1: six observers look into one vault and read its balance. */
export function IlBudget() {
  return (
    <svg className="il" viewBox="0 0 120 120" role="img" aria-label="Six observers look into one vault and read its balance">
      {SPOKES.map(([x1, y1, x2, y2]) => (
        <line key={`${x1}-${y1}`} className="g3 flow" x1={x1} y1={y1} x2={x2} y2={y2} />
      ))}
      <polygon className="g1" points="60.0,38.0 79.1,49.0 79.1,71.0 60.0,82.0 40.9,71.0 40.9,49.0" />
      <line className="g2" x1="47" y1="55" x2="73" y2="55" />
      <line className="g2" x1="47" y1="61" x2="73" y2="61" />
      <line className="sp" x1="47" y1="67" x2="57" y2="67" />
      {SPOKES.map(([x, y]) => (
        <circle key={`n-${x}-${y}`} className="n2" cx={x} cy={y} r="2.5" />
      ))}
    </svg>
  );
}

/** Honeycomb cells for "Paid only on real sales": [cx, cy, kind]. */
const COMB: [number, number, "g2" | "f1" | "fp" | "gone"][] = [
  [28.8, 39.7, "g2"], [44.4, 39.7, "f1"], [60.0, 39.7, "g2"], [75.6, 39.7, "g2"], [91.2, 39.7, "g2"],
  [36.6, 53.25, "g2"], [52.2, 53.25, "g2"], [67.8, 53.25, "f1"], [83.4, 53.25, "fp"],
  [28.8, 66.75, "f1"], [44.4, 66.75, "g2"], [60.0, 66.75, "gone"], [75.6, 66.75, "f1"], [91.2, 66.75, "g2"],
  [36.6, 80.25, "g2"], [52.2, 80.25, "f1"], [67.8, 80.25, "g2"], [83.4, 80.25, "g2"],
];

function hexPoints(cx: number, cy: number): string {
  const r = 7.8;
  const dx = 6.75;
  const dy = r / 2;
  return [
    [cx, cy - r],
    [cx + dx, cy - dy],
    [cx + dx, cy + dy],
    [cx, cy + r],
    [cx - dx, cy + dy],
    [cx - dx, cy - dy],
  ]
    .map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`)
    .join(" ");
}

/** Why 2: a honeycomb of orders; most are kept, one refunded cell stays empty. */
export function IlRealSales() {
  return (
    <svg className="il" viewBox="0 0 120 120" role="img" aria-label="A honeycomb of orders: most are kept, one refunded cell stays empty">
      {COMB.map(([cx, cy, kind]) => (
        <polygon
          key={`${cx}-${cy}`}
          className={kind === "gone" ? "g3 dash" : kind === "fp" ? "fp pulse" : kind}
          points={hexPoints(cx, cy)}
        />
      ))}
      <path className="g3 dash" d="M60 74.5 C60 92 44 100 26 100" />
      <circle className="n2" cx="24" cy="100" r="2.5" />
    </svg>
  );
}

const RING: [number, number, string][] = [
  [91.1, 32.9, "M91.1 32.9 L85.5 38.5"],
  [104, 64, "M104 64 L96 64"],
  [60, 108, "M60 108 L60 100"],
  [28.9, 95.1, "M28.9 95.1 L34.5 89.5"],
  [16, 64, "M16 64 L24 64"],
  [28.9, 32.9, "M28.9 32.9 L34.5 38.5"],
];

/** Why 3: an open ring; any outside node can trigger the payout, which leaves through the opening. */
export function IlNoKeys() {
  return (
    <svg className="il" viewBox="0 0 120 120" role="img" aria-label="An open ring: any of the outside nodes can trigger the payout, which leaves through the opening">
      <path className="g1" d="M72.7 36.8 A30 30 0 1 1 47.3 36.8" />
      {RING.map(([, , d]) => (
        <path key={d} className="g3 dash" d={d} />
      ))}
      <line className="g1 flow" x1="91.1" y1="95.1" x2="64.2" y2="68.2" />
      <line className="g2 dash" x1="60" y1="58" x2="60" y2="15" />
      {RING.map(([x, y]) => (
        <circle key={`n-${x}-${y}`} className="n2" cx={x} cy={y} r="2.2" />
      ))}
      <circle className="n1" cx="91.1" cy="95.1" r="2.5" />
      <circle className="n1" cx="60" cy="12" r="3" />
      <polygon className="fp" points="60.0,58.0 65.2,61.0 65.2,67.0 60.0,70.0 54.8,67.0 54.8,61.0" />
      <circle className="fp moving" r="1.8">
        <animateMotion dur="2.4s" repeatCount="indefinite" path="M60 58 V15" />
      </circle>
    </svg>
  );
}
