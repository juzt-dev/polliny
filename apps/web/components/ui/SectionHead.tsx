import type { ReactNode } from "react";

/** Section heading: numbered title on the left, muted second line and lead on the right. */
export function SectionHead({
  id,
  n,
  title,
  second,
  lead,
}: {
  id: string;
  n?: string;
  title: string;
  second?: string;
  lead?: ReactNode;
}) {
  return (
    <div className="pl-head">
      <h2 id={id} className="t-title">
        {n && <span className="pl-head__n">{n}</span>}
        {title}
      </h2>
      <div className="pl-head__r">
        {second && (
          <p className="t-title">
            <span className="muted">{second}</span>
          </p>
        )}
        {lead && <p className="t-lead pl-lead">{lead}</p>}
      </div>
    </div>
  );
}
