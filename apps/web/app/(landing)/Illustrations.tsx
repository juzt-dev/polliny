/**
 * Landing illustrations (Polliny DS): 120-unit grid drawn at 256px, 1px lines in three
 * greys, hexagon nodes, one pollen dot. Classes are styled in landing.css; moving dots
 * carry `moving` so reduced motion hides them.
 */

export function Hex({ size = 22, core = false }: { size?: number; core?: boolean }) {
  return (
    <svg width={size} height={Math.round((size * 32) / 28)} viewBox="0 0 28 32" aria-hidden>
      <polygon points="14,1 27,8.5 27,23.5 14,31 1,23.5 1,8.5" fill="#f5b83d" />
      {core && <circle cx="14" cy="16" r="4.5" fill="#1c1404" />}
    </svg>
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

/** 01: a signal travels from a wallet cohort to a study. */
export function IlLink() {
  return (
    <svg className="il" viewBox="0 0 120 120" role="img" aria-label="A signal travels from a wallet cohort to a study">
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

/** 02: funding moves from the vault's free ring into its locked core. */
export function IlLock() {
  return (
    <svg className="il" viewBox="0 0 120 120" role="img" aria-label="Funding moves from the outer free ring of the vault into its locked core">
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

/** Polliny's voice inside the orb: [x, half height, delay in s]; negative delays start mid-swing. */
const VOICE: [number, number, number][] = [
  [78, 3, 0],
  [81, 6, -0.3],
  [84, 8.5, -0.6],
  [87, 6, -0.15],
  [90, 3, -0.45],
];

/** 03: a wallet signs, passes the eligibility gate and talks with Polliny's voice; others turn away. */
export function IlInterview() {
  return (
    <svg
      className="il"
      viewBox="0 0 120 120"
      role="img"
      aria-label="A wallet passes the eligibility gate and talks with Polliny's voice; wallets that do not qualify turn away"
    >
      <line className="g2 flow" x1="21.2" y1="60" x2="39" y2="60" />
      <line className="g2 flow" x1="53" y1="60" x2="70" y2="60" />
      <path className="g3 dash" d="M46 67 C46 82 40 90 28.5 92" />
      <circle className="n2" cx="26" cy="92" r="2.5" />
      <polygon className="n1" points="16.0,54.0 21.2,57.0 21.2,63.0 16.0,66.0 10.8,63.0 10.8,57.0" />
      <polygon className="n1" points="46,53 53,60 46,67 39,60" />
      <path className="g1" d="M43.2 60.2 L45.2 62.2 L49 58.2" />
      <circle className="g3 dash" cx="84" cy="60" r="24" />
      <circle className="g2 pulse" cx="84" cy="60" r="19" />
      <circle className="n1" cx="84" cy="60" r="14" />
      {VOICE.map(([x, h, delay]) => (
        <line
          key={x}
          className="sp wave"
          x1={x}
          y1={60 - h}
          x2={x}
          y2={60 + h}
          style={{ animationDelay: `${delay}s` }}
        />
      ))}
      <circle className="fp moving" r="1.8">
        <animateMotion dur="2.4s" repeatCount="indefinite" path="M22 60 H70" />
      </circle>
    </svg>
  );
}

/**
 * 04: a completed interview releases the reward to the participant and a thin fee to the platform,
 * and its transcript becomes a quoted finding.
 */
export function IlRelease() {
  return (
    <svg
      className="il"
      viewBox="0 0 120 120"
      role="img"
      aria-label="A completed interview releases the reward to the participant and a thin fee to the platform, and its transcript becomes a quoted finding"
    >
      <path className="g1" d="M38.5 59 C58 59 60 32 79.8 32" />
      <line className="g3" x1="38.5" y1="60" x2="95.5" y2="60" />
      <path className="g2 dash" d="M38.5 61 C58 61 60 88 74 88" />
      <line className="g1" x1="21.2" y1="60" x2="33.5" y2="60" />
      <polygon className="n1" points="16.0,54.0 21.2,57.0 21.2,63.0 16.0,66.0 10.8,63.0 10.8,57.0" />
      <circle className="n1" cx="36" cy="60" r="2.5" />
      <polygon className="n1" points="88.0,22.5 96.2,27.3 96.2,36.8 88.0,41.5 79.8,36.8 79.8,27.3" />
      <polygon className="fp" points="88,28.5 91.5,30.5 91.5,34.5 88,36.5 84.5,34.5 84.5,30.5" />
      <circle className="n2" cx="98" cy="60" r="2.5" />
      <rect className="n1" x="74" y="77" width="32" height="22" rx="3" />
      <circle className="fp" cx="79.5" cy="83" r="1.3" />
      <circle className="fp" cx="83.5" cy="83" r="1.3" />
      <line className="g2" x1="79" y1="88.5" x2="101" y2="88.5" />
      <line className="g2" x1="79" y1="93.5" x2="94" y2="93.5" />
      <circle className="fp moving" r="1.8">
        <animateMotion dur="2.4s" repeatCount="indefinite" path="M38.5 59 C58 59 60 32 79.8 32" />
      </circle>
      <circle className="f3 moving" r="1.2">
        <animateMotion dur="2.4s" repeatCount="indefinite" path="M38.5 60 H95.5" />
      </circle>
      <circle className="f1 moving" r="1.4">
        <animateMotion dur="3s" repeatCount="indefinite" path="M38.5 61 C58 61 60 88 74 88" />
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

/** The three objective checks a call passes on its way to the reward: x of each gate. */
const GATES = [40, 58, 76];

/**
 * Why 2: the interview passes three objective checks (ended normally, long enough, enough answers)
 * on its way to the reward; what was said sits apart and is stopped short of the payout line.
 */
export function IlCompletionChecks() {
  return (
    <svg
      className="il"
      viewBox="0 0 120 120"
      role="img"
      aria-label="An interview passes three objective checks on its way to the reward; what was said sits apart and never reaches the payout"
    >
      <line className="g2 flow" x1="24" y1="44" x2="94.6" y2="44" />
      <circle className="n1" cx="16" cy="44" r="8" />
      <line className="sp" x1="13" y1="42" x2="13" y2="46" />
      <line className="sp" x1="16" y1="40" x2="16" y2="48" />
      <line className="sp" x1="19" y1="42" x2="19" y2="46" />
      {GATES.map((x) => (
        <g key={x}>
          <circle className="n1" cx={x} cy="44" r="5.5" />
          <path className="g1" d={`M${x - 2.6} 44.2 L${x - 0.8} 46 L${x + 2.8} 42.2`} />
        </g>
      ))}
      <polygon className="n1" points="100.0,37.8 105.4,40.9 105.4,47.1 100.0,50.2 94.6,47.1 94.6,40.9" />
      <polygon className="fp pulse" points="100.0,41.0 102.6,42.5 102.6,45.5 100.0,47.0 97.4,45.5 97.4,42.5" />
      <line className="g3 dash" x1="58" y1="72" x2="58" y2="59" />
      <line className="g2" x1="52" y1="58" x2="64" y2="58" />
      <rect className="g2 dash" x="42" y="72" width="32" height="16" rx="4" />
      <path className="g2 dash" d="M50 88 L47 93 L55 88" />
      <line className="g3" x1="47" y1="78" x2="69" y2="78" />
      <line className="g3" x1="47" y1="83" x2="62" y2="83" />
      <circle className="fp moving" r="1.8">
        <animateMotion dur="2.6s" repeatCount="indefinite" path="M24 44 H94" />
      </circle>
    </svg>
  );
}

/**
 * Why 3: one verifier key lets the vault send one fixed reward to one wallet;
 * the AI services sit outside a boundary and never reach the funds.
 */
export function IlVerifierOnly() {
  return (
    <svg
      className="il"
      viewBox="0 0 120 120"
      role="img"
      aria-label="One verifier key lets the vault send one fixed reward to one wallet; the interviewer and the analysis sit outside a boundary and never touch funds"
    >
      <line className="g2 dash" x1="34" y1="22" x2="34" y2="98" />
      <line className="g2" x1="20.5" y1="40" x2="28" y2="40" />
      <line className="g2" x1="20.5" y1="80" x2="28" y2="80" />
      <circle className="n2" cx="18" cy="40" r="2.5" />
      <circle className="n2" cx="18" cy="80" r="2.5" />
      <line className="sp" x1="60" y1="20" x2="60" y2="42" />
      <circle className="n1" cx="60" cy="16" r="4" />
      <circle className="fp" cx="60" cy="16" r="1.5" />
      <polygon className="g1" points="60.0,42.0 75.6,51.0 75.6,69.0 60.0,78.0 44.4,69.0 44.4,51.0" />
      <polygon className="fp pulse" points="60.0,54.0 65.2,57.0 65.2,63.0 60.0,66.0 54.8,63.0 54.8,57.0" />
      <line className="g1 flow" x1="75.6" y1="60" x2="92.8" y2="60" />
      <polygon className="n1" points="98.0,54.0 103.2,57.0 103.2,63.0 98.0,66.0 92.8,63.0 92.8,57.0" />
      <circle className="fp moving" r="1.8">
        <animateMotion dur="2.4s" repeatCount="indefinite" path="M66 60 H92" />
      </circle>
    </svg>
  );
}
