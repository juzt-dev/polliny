import type { ReactNode } from "react";
import type { CampaignStatus } from "@/lib/research/contract";

/** Page title block: optional breadcrumb, title, meta line, sub line, and actions on the right. */
export function PageHead({
  title,
  crumb,
  meta,
  sub,
  actions,
}: {
  title: ReactNode;
  crumb?: ReactNode;
  meta?: ReactNode;
  sub?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="cv-ph">
      <div className="cv-ph__text">
        {crumb ? (
          <nav className="cv-crumb" aria-label="Breadcrumb">
            {crumb}
          </nav>
        ) : null}
        <h1 className="t-title">{title}</h1>
        {meta ? <div className="cv-ph__meta">{meta}</div> : null}
        {sub ? <p className="t-body muted">{sub}</p> : null}
      </div>
      {actions ? <div className="cv-actions">{actions}</div> : null}
    </div>
  );
}

export type PillTone = "ok" | "wait" | "bad" | "off" | "neutral";

/** A status word in a pill; the dot only reinforces it. */
export function Pill({ tone = "neutral", children }: { tone?: PillTone; children: ReactNode }) {
  return <span className={tone === "neutral" ? "cv-st" : `cv-st cv-st--${tone}`}>{children}</span>;
}

const STUDY_STATUS: Record<CampaignStatus, { tone: PillTone; label: string }> = {
  draft: { tone: "neutral", label: "Draft" },
  live: { tone: "ok", label: "Live" },
  closed: { tone: "off", label: "Closed" },
};

export function StudyStatus({ status }: { status: CampaignStatus }) {
  const { tone, label } = STUDY_STATUS[status];
  return <Pill tone={tone}>{label}</Pill>;
}

/** A notice that lines up with panel content (24px inset). */
export function Note({
  tone = "pollen",
  role,
  children,
  action,
}: {
  tone?: "pollen" | "quiet" | "bad";
  role?: "status" | "alert";
  children: ReactNode;
  action?: ReactNode;
}) {
  const cls = ["cv-note", tone !== "pollen" && `cv-note--${tone}`, action && "cv-note--row"].filter(Boolean).join(" ");
  return (
    <div className={cls} role={role}>
      {action ? (
        <>
          <p>{children}</p>
          {action}
        </>
      ) : (
        children
      )}
    </div>
  );
}

/** An error line for a failed request, or nothing. */
export function ErrorNote({ text }: { text: string | null | undefined }) {
  if (!text) return null;
  return (
    <Note tone="bad" role="alert">
      {text}
    </Note>
  );
}

/**
 * Two-part meter: ink for what is done, pollen for what is on its way, as shares of `total`.
 * The label is read out instead of the bar.
 */
export function Meter({ done, inFlight = 0, total, label }: { done: number; inFlight?: number; total: number; label: string }) {
  const share = (n: number) => (total > 0 ? Math.min(100, Math.max(0, (n / total) * 100)) : 0);
  const ink = share(done);
  const pollen = Math.min(share(inFlight), 100 - ink);
  return (
    <div className="cv-meter" role="img" aria-label={label}>
      {ink > 0 ? <span className="cv-m-ink" style={{ width: `${ink}%` }} /> : null}
      {pollen > 0 ? <span className="cv-m-pollen" style={{ width: `${pollen}%` }} /> : null}
    </div>
  );
}

/** What to tell the sponsor about a failed load: the server's own reason, or what to check. */
export function loadHint(error: string): string {
  if (/failed to fetch|load failed|networkerror|network request failed/i.test(error)) {
    return "Check your connection, then try again.";
  }
  if (/\(5\d\d\)|internal|did not answer|timed? ?out/i.test(error)) return "The server or the network is slow to answer. Try again in a minute.";
  const text = error.trim();
  return text ? `${text.charAt(0).toUpperCase()}${text.slice(1)}${/[.!?]$/.test(text) ? "" : "."}` : "Try again.";
}

/**
 * A card that failed to load, with a way to try again. `what` is lowercase ("interviews");
 * `partial` says the rest of the page loaded fine.
 */
export function LoadError({
  what,
  error,
  onRetry,
  partial = false,
}: {
  what: string;
  error: string;
  onRetry: () => void;
  partial?: boolean;
}) {
  return (
    <div className="cv-card cv-errline" role="alert">
      <p>
        <span className="cv-bad">Couldn’t load {what}.</span>{" "}
        <span className="muted">
          {loadHint(error)}
          {partial ? " The rest of the page is up to date." : null}
        </span>
      </p>
      <button type="button" className="pl-btn pl-btn--secondary pl-btn--sm" onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}

/** A grey placeholder bar while data loads; it pulses unless the viewer prefers reduced motion. */
export function Skel({ size, width }: { size?: "md" | "lg" | "num"; width?: number | string }) {
  return <span className={size ? `cv-skel cv-skel--${size}` : "cv-skel"} style={width ? { width } : undefined} />;
}
