import type { ReactNode } from "react";

/** One cell of a `pl-stats` band; render inside `<dl className="pl-stats">`. */
export function Stat({
  label,
  value,
  unit,
  tone,
}: {
  label: ReactNode;
  value: ReactNode;
  unit?: string;
  tone?: string;
}) {
  return (
    <div>
      <dt className="t-caption muted">{label}</dt>
      <dd className={tone ? `t-num-lg ${tone}` : "t-num-lg"}>
        {value}
        {unit && (
          <>
            {" "}
            <span className="muted">{unit}</span>
          </>
        )}
      </dd>
    </div>
  );
}
