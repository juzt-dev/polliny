import type { ReactNode } from "react";

/**
 * Section heading: numbered title on the left; on the right a headline with a muted second
 * line, then a lead. `as` picks the left heading element (a page's own title uses "h1").
 */
export function SectionHead({
  id,
  n,
  title,
  headline,
  second,
  lead,
  as: Heading = "h2",
}: {
  id: string;
  n?: string;
  title: string;
  headline?: string;
  second?: string;
  lead?: ReactNode;
  as?: "h1" | "h2";
}) {
  return (
    <div className="pl-head">
      <Heading id={id} className="t-title">
        {n && <span className="pl-head__n">{n}</span>}
        {title}
      </Heading>
      <div className="pl-head__r">
        {(headline || second) && (
          <p className="t-title">
            {headline}
            {headline && second && <br />}
            {second && <span className="muted">{second}</span>}
          </p>
        )}
        {lead && <p className="t-lead pl-lead">{lead}</p>}
      </div>
    </div>
  );
}
