import Link from "next/link";
import type { ReactNode } from "react";
import { IconSpinner } from "@/components/console/icons";

const STEP_NAMES = ["Cohort", "Signal", "Draft", "Fund and publish"] as const;

/** Breadcrumb of every wizard page. */
export const newStudyCrumb = (
  <>
    <Link href="/research">Studies</Link>
    <span aria-hidden="true">/</span>
    <span>New study</span>
  </>
);

/**
 * The four wizard steps. `current` is 0-based; a finished step becomes a link only when
 * `links` gives one (going back must never re-run an analysis or a draft by itself).
 */
export function Steps({ current, links = {} }: { current: number; links?: Partial<Record<number, string>> }) {
  return (
    <ol className="cv-steps" aria-label="New study progress">
      {STEP_NAMES.map((name, i) => {
        const state = i < current ? "done" : i === current ? "current" : "todo";
        const inner = (
          <>
            <span className="cv-k">
              Step {i + 1}
              {state === "done" ? <span className="cv-sr">, done</span> : null}
            </span>
            {name}
          </>
        );
        const href = state === "done" ? links[i] : undefined;
        return (
          <li key={name} data-state={state} aria-current={state === "current" ? "step" : undefined}>
            {href ? <Link href={href}>{inner}</Link> : <div>{inner}</div>}
          </li>
        );
      })}
    </ol>
  );
}

/** The sticky bar under a wizard page: what happens next on the left, the actions on the right. */
export function WizardBar({ note, noteId, children }: { note: ReactNode; noteId?: string; children: ReactNode }) {
  return (
    <div className="cv-bar">
      <div className="cv-wrap cv-bar__in">
        <p className="cv-p muted" id={noteId}>
          {note}
        </p>
        <div className="cv-actions">{children}</div>
      </div>
    </div>
  );
}

/** A page with a wizard bar: the bar sits inside `main`, after the content. */
export function WizardPage({ children, bar }: { children: ReactNode; bar: ReactNode }) {
  return (
    <main className="cv-main cv-main--bar">
      <div className="cv-wrap cv-stack">{children}</div>
      {bar}
    </main>
  );
}

/** A button that stays focusable while unavailable, with the reason read out from `why`. */
export function OffButton({
  children,
  variant = "primary",
  why,
}: {
  children: ReactNode;
  variant?: "primary" | "secondary";
  why?: string;
}) {
  return (
    <button type="button" className={`pl-btn pl-btn--${variant}`} aria-disabled="true" aria-describedby={why}>
      {children}
    </button>
  );
}

/** A one-line status with a spinner, announced as it changes. */
export function Working({ children, as: Tag = "p" }: { children: ReactNode; as?: "p" | "h2" }) {
  return (
    <Tag className="cv-row cv-p">
      <IconSpinner />
      <span role="status">{children}</span>
    </Tag>
  );
}

/** Label, input and optional unit and hint; `error` replaces the hint and marks the input. */
export function UnitField({
  id,
  label,
  value,
  onChange,
  unit,
  hint,
  error,
  inputMode = "numeric",
  disabled,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  unit?: string;
  hint?: string;
  error?: string | null;
  inputMode?: "numeric" | "decimal" | "text";
  disabled?: boolean;
}) {
  const note = error ?? hint;
  const input = (
    <input
      id={id}
      className={error ? "cv-input cv-input--bad" : "cv-input"}
      value={value}
      inputMode={inputMode}
      disabled={disabled}
      aria-invalid={error ? true : undefined}
      aria-describedby={note ? `${id}-h` : undefined}
      onChange={(e) => onChange(e.target.value)}
    />
  );
  return (
    <div className="cv-field">
      <label className="cv-label" htmlFor={id}>
        {label}
      </label>
      {unit ? (
        <div className="cv-unit">
          {input}
          <span>{unit}</span>
        </div>
      ) : (
        input
      )}
      {note ? (
        <p className={error ? "cv-hint cv-bad" : "cv-hint"} id={`${id}-h`}>
          {note}
        </p>
      ) : null}
    </div>
  );
}

/** Label and value rows; `total` marks the summing row. */
export function Rows({ items }: { items: { label: ReactNode; value: ReactNode; total?: boolean }[] }) {
  return (
    <dl className="cv-rows">
      {items.map((r, i) => (
        <div key={i} className={r.total ? "cv-total" : undefined}>
          <dt>{r.label}</dt>
          <dd>{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** One stat in a `cv-stats` strip. */
export function Stat({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) {
  return (
    <div>
      <span className="cv-lab">{label}</span>
      <span className="cv-val">{value}</span>
      {note ? <span className="cv-sub muted">{note}</span> : null}
    </div>
  );
}
