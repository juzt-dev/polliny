import { useId } from "react";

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
