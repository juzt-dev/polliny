"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { type ClipboardEvent, type DragEvent, type KeyboardEvent, useEffect, useRef, useState } from "react";
import { ErrorNote, LoadError, Note, PageHead, Skel } from "@/components/console/parts";
import {
  OffButton,
  Rows,
  Stat,
  Steps,
  UnitField,
  WizardBar,
  WizardPage,
  Working,
  newStudyCrumb,
} from "@/components/console/wizard";
import { Button } from "@/components/ui";
import { researchApi } from "@/lib/client/research";
import {
  type Campaign,
  KNOWN_PROGRAMS,
  MAX_COHORT,
  MAX_SCAN_LIMIT,
  type Snapshot,
  type WalletActivity,
} from "@/lib/research/contract";
import { shortAddr } from "@/lib/format";
import {
  MAX_PROGRAM_NAME,
  MAX_TARGET_PROGRAMS,
  cleanProgramName,
  pasteAsList,
  presetLabel,
  splitProgramIds,
  whyNotProgramIds,
  whyNotProgramName,
} from "@/lib/research/programs";
import { SAMPLE_COHORTS, type SampleCohort } from "@/lib/research/samples";
import {
  MIN_STOPPED,
  type WalletGroups,
  checkCohortLines,
  groupWallets,
  programName,
  wholeMedian,
  withoutLines,
} from "@/lib/research/wizard";

/** `programId` is a preset id or OTHER, which reads `otherId` and `otherName`. */
type CohortForm = { programId: string; otherId: string; otherName: string; text: string; days: string; scan: string };

const OTHER = "other";

const EMPTY: CohortForm = { programId: KNOWN_PROGRAMS[0].id, otherId: "", otherName: "", text: "", days: "30", scan: "50" };

/** A sample cohort as the form: its program as Other, its wallets, its quiet days. */
function sampleForm(s: SampleCohort): CohortForm {
  return {
    programId: OTHER,
    otherId: s.programId,
    otherName: s.programName,
    text: s.wallets.join("\n"),
    days: String(s.inactivityDays),
    scan: "50",
  };
}

const errText = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);

/** The program part of the analyze request; an empty name leaves presets their own. */
function targetOf(f: CohortForm): { programIds: string[]; programLabel?: string } {
  if (f.programId !== OTHER) return { programIds: [f.programId] };
  const name = cleanProgramName(f.otherName);
  return { programIds: splitProgramIds(f.otherId), ...(name ? { programLabel: name } : {}) };
}

/**
 * The cohort form refilled from an earlier analysis (after a reload on the signal step). Anything
 * but one preset under its own name (several programs, a custom id or name) comes back as Other,
 * so the next analysis keeps the same target. A name the presets generated is left out: the
 * server makes it again, and it can be longer than a typed name may be.
 */
function cohortFrom(s: Snapshot): CohortForm {
  const ids = s.metrics.programIds;
  const generated = presetLabel(ids) === s.metrics.programLabel;
  const asPreset = ids.length === 1 && generated;
  return {
    programId: asPreset ? ids[0] : ids.length ? OTHER : EMPTY.programId,
    otherId: asPreset ? "" : ids.join(", "),
    otherName: generated ? "" : s.metrics.programLabel,
    text: s.wallets.map((w) => w.wallet).join("\n"),
    days: String(s.metrics.inactivityDays),
    scan: String(s.metrics.scanLimitPerWallet),
  };
}

/**
 * Steps 1 and 2 of a new study. The cohort lives in memory only; the analysis is saved
 * server side and its id goes in `?snapshot=` so the signal survives a reload. Drafting
 * creates the study, and the draft step lives at /research/:id.
 */
export function NewStudy() {
  const router = useRouter();
  const params = useSearchParams();
  const snapshotId = params.get("snapshot");
  // Set when the signal is opened from an existing draft: it leads back there instead of drafting again.
  const studyId = params.get("study");
  const [cohort, setCohort] = useState<CohortForm>(EMPTY);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loadError, setLoadError] = useState<{ id: string; message: string } | null>(null);
  const [phase, setPhase] = useState<"idle" | "reading" | "read" | "drafting">("idle");
  const [error, setError] = useState<string | null>(null);
  const run = useRef(0);

  // When the URL moves to another step (a link, or the browser's back button), the
  // finished or abandoned request no longer owns the screen.
  const [shownFor, setShownFor] = useState(snapshotId);
  if (shownFor !== snapshotId) {
    setShownFor(snapshotId);
    if (phase !== "idle") setPhase("idle");
    setError(null);
  }

  const needsLoad = snapshotId !== null && snapshot?.id !== snapshotId && loadError?.id !== snapshotId;
  useEffect(() => {
    if (!needsLoad || !snapshotId) return;
    let live = true;
    researchApi<Snapshot>("GET", `/api/research/snapshots/${snapshotId}`)
      .then((s) => live && setSnapshot(s))
      .catch((err: unknown) => live && setLoadError({ id: snapshotId, message: errText(err, "Request failed") }));
    return () => {
      live = false;
    };
  }, [needsLoad, snapshotId]);

  function analyze(wallets: string[]) {
    const ticket = ++run.current;
    setError(null);
    setPhase("reading");
    researchApi<Snapshot>("POST", "/api/research/analyze", {
      ...targetOf(cohort),
      wallets,
      inactivityDays: Number(cohort.days),
      scanLimit: Number(cohort.scan),
    })
      .then((s) => {
        if (ticket !== run.current) return;
        setSnapshot(s);
        setPhase("read");
        router.push(`/research/new?snapshot=${s.id}`);
      })
      .catch((err: unknown) => {
        if (ticket !== run.current) return;
        setPhase("idle");
        setError(errText(err, "The wallets could not be read"));
      });
  }

  function cancelReading() {
    run.current += 1;
    setPhase("idle");
  }

  function backToCohort() {
    if (snapshot && !cohort.text.trim()) setCohort(cohortFrom(snapshot));
    router.push("/research/new");
  }

  function draft(s: Snapshot) {
    const ticket = ++run.current;
    setError(null);
    setPhase("drafting");
    researchApi<Campaign>("POST", "/api/research/campaigns/generate", { snapshotId: s.id })
      .then((c) => {
        if (ticket === run.current) router.push(`/research/${c.id}`);
      })
      .catch((err: unknown) => {
        if (ticket !== run.current) return;
        setPhase("idle");
        setError(errText(err, "The study could not be drafted"));
      });
  }

  if (snapshotId) {
    if (snapshot?.id === snapshotId) {
      if (phase === "drafting") return <Drafting stopped={snapshot.metrics.inactiveWallets} />;
      return (
        <Signal
          snapshot={snapshot}
          studyId={studyId}
          error={error}
          onBack={backToCohort}
          onDraft={() => draft(snapshot)}
        />
      );
    }
    if (loadError?.id === snapshotId) {
      return (
        <WizardPage
          bar={
            <WizardBar note="Start again from the cohort if this analysis is gone.">
              <Button href="/research/new">Change cohort</Button>
            </WizardBar>
          }
        >
          <PageHead crumb={newStudyCrumb} title="Signal" />
          <Steps current={1} />
          <LoadError what="this analysis" error={loadError.message} onRetry={() => setLoadError(null)} />
        </WizardPage>
      );
    }
    return <SignalSkeleton />;
  }

  if (phase === "reading" || phase === "read") {
    return <Reading count={checkCohortLines(cohort.text).wallets.length} scan={cohort.scan} onCancel={cancelReading} />;
  }
  return <Cohort form={cohort} onChange={setCohort} error={error} onAnalyze={analyze} />;
}

/* ---------------------------------------------------------------- Step 1: Cohort */

function Cohort({
  form,
  onChange,
  error,
  onAnalyze,
}: {
  form: CohortForm;
  onChange: (f: CohortForm) => void;
  error: string | null;
  onAnalyze: (wallets: string[]) => void;
}) {
  const set = <K extends keyof CohortForm>(key: K, value: CohortForm[K]) => onChange({ ...form, [key]: value });
  const check = checkCohortLines(form.text);
  const n = check.wallets.length;
  const tooMany = n > MAX_COHORT;
  const days = Number(form.days);
  const scan = Number(form.scan);
  const daysError = /^\d+$/.test(form.days) && days >= 1 && days <= 365 ? null : "A whole number of days, 1 to 365";
  const scanError =
    /^\d+$/.test(form.scan) && scan >= 5 && scan <= MAX_SCAN_LIMIT ? null : `A whole number, 5 to ${MAX_SCAN_LIMIT}`;
  const other = form.programId === OTHER;
  const otherId = form.otherId.trim();
  const otherName = cleanProgramName(form.otherName);
  // Problems show once something is typed; an empty field only holds the button back.
  const idWhy = other ? whyNotProgramIds(otherId) : null;
  // Presets have their own names, so only ids outside them need one typed.
  const nameOptional = other && !otherName && presetLabel(splitProgramIds(otherId)) !== null;
  const nameWhy = other && !nameOptional ? whyNotProgramName(otherName) : null;

  let status: { text: string; bad: boolean } | null = null;
  if (check.lines > 0) {
    if (tooMany) status = { text: `${n} wallets. One study reads up to ${MAX_COHORT}.`, bad: true };
    else if (check.skipped.length === 0) status = { text: `${n} ${n === 1 ? "wallet" : "wallets"}, all valid`, bad: false };
    else {
      const k = check.skipped.length;
      status = { text: `${check.lines} lines, ${k} ${k === 1 ? "is" : "are"} not usable`, bad: true };
    }
  }

  let why: string | null = null;
  if (idWhy || nameWhy) why = "Enter the program ids and a name to continue.";
  else if (n === 0) why = "Paste at least one wallet to analyze.";
  else if (tooMany) why = `Remove ${n - MAX_COHORT} ${n - MAX_COHORT === 1 ? "wallet" : "wallets"}; one study reads up to ${MAX_COHORT}.`;
  else if (daysError || scanError) why = "Fix the numbers above to continue.";

  let note: string;
  if (why) note = why;
  else if (check.skipped.length > 0) {
    const k = check.skipped.length;
    note = `${n} ${n === 1 ? "wallet" : "wallets"} will be read. The ${k} ${k === 1 ? "line" : "lines"} above ${k === 1 ? "is" : "are"} skipped.`;
  } else note = "Reading takes about a minute.";

  function onDrop(e: DragEvent<HTMLTextAreaElement>) {
    const file = e.dataTransfer.files[0];
    if (!file) return;
    e.preventDefault();
    void file.text().then((t) => set("text", form.text.trim() ? `${form.text.trimEnd()}\n${t}` : t));
  }

  return (
    <WizardPage
      bar={
        <WizardBar note={note} noteId="cohort-why">
          <Link href="/research" className="cv-quiet">
            Cancel
          </Link>
          {why ? (
            <OffButton why="cohort-why">{n > 0 ? `Analyze ${n} wallets` : "Analyze wallets"}</OffButton>
          ) : (
            <Button onClick={() => onAnalyze(check.wallets)}>{`Analyze ${n} ${n === 1 ? "wallet" : "wallets"}`}</Button>
          )}
        </WizardBar>
      }
    >
      <PageHead
        crumb={newStudyCrumb}
        title="Who do you want to hear from?"
        sub="Paste wallets that used your program. Polliny finds who stopped."
      />
      <Steps current={0} />
      <ErrorNote text={error} />
      <div className="cv-split">
        <section className="cv-card" aria-label="Cohort">
          <div className="cv-group">
            <ProgramPicker value={form.programId} onChange={(id) => set("programId", id)} />
            {other ? (
              <div className="cv-grid2">
                <TextField
                  id="cohort-program-id"
                  label="Program ids"
                  value={form.otherId}
                  error={otherId ? idWhy : null}
                  hint={`Up to ${MAX_TARGET_PROGRAMS}, separated by commas.`}
                  mono
                  list
                  onChange={(v) => set("otherId", v)}
                />
                <TextField
                  id="cohort-program-name"
                  label="Name participants see"
                  value={form.otherName}
                  error={otherName ? nameWhy : null}
                  hint={`For example Drift. Up to ${MAX_PROGRAM_NAME} characters.`}
                  onChange={(v) => set("otherName", v)}
                />
              </div>
            ) : null}
          </div>
          <div className="cv-group">
            <div className="cv-field">
              <div className="cv-group__head">
                <label className="cv-label" htmlFor="cohort-wallets">
                  Wallets
                </label>
                <span className={status?.bad ? "cv-hint cv-bad" : "cv-hint"} role="status">
                  {status?.text}
                </span>
              </div>
              <textarea
                id="cohort-wallets"
                className={status?.bad ? "cv-input cv-input--bad" : "cv-input"}
                aria-invalid={status?.bad ? true : undefined}
                aria-describedby="cohort-wallets-h"
                placeholder="Paste wallet addresses, one per line"
                spellCheck={false}
                wrap="off"
                value={form.text}
                onChange={(e) => set("text", e.target.value)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={onDrop}
              />
              {check.skipped.length > 0 ? (
                <div className="cv-stack cv-stack--8" id="cohort-wallets-h">
                  <div className="cv-row cv-row--between">
                    <p className="cv-p">These lines will be skipped</p>
                    <button
                      type="button"
                      className="cv-quiet"
                      onClick={() => set("text", withoutLines(form.text, check.skipped.map((s) => s.line)))}
                    >
                      Remove them from the list
                    </button>
                  </div>
                  <ul className="cv-lines">
                    {check.skipped.map((s) => (
                      <li key={s.line}>
                        <span className="muted">Line {s.line}</span>
                        <span className="mono">{s.text.length > 16 ? `${s.text.slice(0, 6)}…${s.text.slice(-4)}` : s.text}</span>
                        <span className="cv-bad">{s.reason}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <p className="cv-hint" id="cohort-wallets-h">
                  One address per line, or drop a CSV. Up to {MAX_COHORT} wallets.
                </p>
              )}
              {/* Only while the box is empty, so a sample never replaces typed wallets. */}
              {form.text.trim() ? null : (
                <div className="cv-row">
                  <span className="cv-hint">No wallets at hand? Try a sample:</span>
                  {SAMPLE_COHORTS.map((s) => (
                    <button
                      key={s.programId}
                      type="button"
                      className="cv-quiet"
                      title={s.label}
                      onClick={() => onChange(sampleForm(s))}
                    >
                      {s.programName}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
          <div className="cv-group">
            <div className="cv-grid2">
              <UnitField
                id="cohort-days"
                label="Inactive for at least"
                unit="days"
                value={form.days}
                error={daysError}
                onChange={(v) => set("days", v)}
              />
              <UnitField
                id="cohort-scan"
                label="Transactions read per wallet"
                unit="latest"
                value={form.scan}
                error={scanError}
                onChange={(v) => set("scan", v)}
              />
            </div>
          </div>
        </section>
        <aside className="cv-card cv-pad" aria-labelledby="cohort-reads">
          <h2 id="cohort-reads" className="cv-h3">
            What Polliny reads
          </h2>
          <p className="cv-p muted">Public mainnet history, read-only. Nothing is signed; the draft uses totals only.</p>
        </aside>
      </div>
    </WizardPage>
  );
}

const PROGRAM_OPTIONS = [...KNOWN_PROGRAMS, { id: OTHER, label: "Other program" }];

/** One program at a time, as a radio group of pills (arrow keys move the choice). */
function ProgramPicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  function onKey(e: KeyboardEvent, i: number) {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (i + step + PROGRAM_OPTIONS.length) % PROGRAM_OPTIONS.length;
    onChange(PROGRAM_OPTIONS[next].id);
    refs.current[next]?.focus();
  }
  return (
    <div className="cv-field">
      <span className="cv-label" id="cohort-program">
        Program
      </span>
      <div className="cv-pills" role="radiogroup" aria-labelledby="cohort-program" aria-describedby="cohort-program-h">
        {PROGRAM_OPTIONS.map((p, i) => (
          <button
            key={p.id}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            className="cv-pill"
            aria-checked={value === p.id}
            tabIndex={value === p.id ? 0 : -1}
            title={p.id === OTHER ? undefined : p.id}
            onClick={() => onChange(p.id)}
            onKeyDown={(e) => onKey(e, i)}
          >
            {p.label}
          </button>
        ))}
      </div>
      <p className="cv-hint" id="cohort-program-h">
        Only direct calls count: a Jupiter swap counts for Jupiter, not the pool it routes through.
      </p>
    </div>
  );
}

/** A one-line text field; problems replace the hint. */
function TextField({
  id,
  label,
  value,
  onChange,
  hint,
  error,
  mono,
  list,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  error?: string | null;
  mono?: boolean;
  /** Pasted lines become a comma list: a one-line input would otherwise glue them together. */
  list?: boolean;
}) {
  const note = error ?? hint;
  function onPaste(e: ClipboardEvent<HTMLInputElement>) {
    const text = e.clipboardData.getData("text");
    if (!list || !/[\r\n]/.test(text)) return;
    e.preventDefault();
    const el = e.currentTarget;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    onChange(pasteAsList(el.value.slice(0, start), text, el.value.slice(end)));
  }
  return (
    <div className="cv-field">
      <label className="cv-label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className={`cv-input${error ? " cv-input--bad" : ""}${mono ? " mono" : ""}`}
        value={value}
        spellCheck={false}
        autoComplete="off"
        aria-invalid={error ? true : undefined}
        aria-describedby={note ? `${id}-h` : undefined}
        onChange={(e) => onChange(e.target.value)}
        onPaste={onPaste}
      />
      {note ? (
        <p className={error ? "cv-hint cv-bad" : "cv-hint"} id={`${id}-h`}>
          {note}
        </p>
      ) : null}
    </div>
  );
}

/* ---------------------------------------------------------------- Step 2: Signal */

function Reading({ count, scan, onCancel }: { count: number; scan: string; onCancel: () => void }) {
  return (
    <WizardPage
      bar={
        <WizardBar note="Keep this tab open. Nothing is saved until the study is drafted." noteId="reading-why">
          <button type="button" className="cv-quiet" onClick={onCancel}>
            Cancel
          </button>
          <OffButton why="reading-why">Draft the study</OffButton>
        </WizardBar>
      }
    >
      <PageHead
        crumb={newStudyCrumb}
        title={`Reading ${count} ${count === 1 ? "wallet" : "wallets"}`}
        sub="About a minute."
      />
      <Steps current={1} />
      <section className="cv-card cv-pad" aria-label="Progress">
        <div className="cv-row cv-row--between">
          <Working as="h2">Reading wallets</Working>
          <span className="cv-p muted">Last {scan} transactions each, from mainnet</span>
        </div>
      </section>
      <StatsSkeleton />
      <section className="cv-sec" aria-hidden="true">
        <RowsSkeleton />
      </section>
    </WizardPage>
  );
}

function SignalSkeleton() {
  return (
    <WizardPage
      bar={
        <WizardBar note="Loading the analysis." noteId="signal-wait">
          <OffButton why="signal-wait">Draft the study</OffButton>
        </WizardBar>
      }
    >
      <div className="cv-stack cv-stack--8" aria-busy="true">
        <span className="cv-sr">Loading the analysis…</span>
        <Skel size="md" width={160} />
        <Skel size="num" width={420} />
      </div>
      <Steps current={1} />
      <StatsSkeleton />
      <section className="cv-sec" aria-hidden="true">
        <RowsSkeleton />
      </section>
    </WizardPage>
  );
}

function StatsSkeleton() {
  return (
    <div className="cv-stats cv-stats--3" aria-hidden="true">
      {["50%", "60%", "55%"].map((w) => (
        <div key={w}>
          <Skel width={w} />
          <Skel size="num" />
          <Skel width="60%" />
        </div>
      ))}
    </div>
  );
}

function RowsSkeleton() {
  return (
    <>
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className="cv-skelrow">
          <Skel size="md" width="60%" />
          <Skel width="70%" />
          <Skel width="80%" />
          <Skel width="50%" />
          <Skel width="60%" />
        </div>
      ))}
    </>
  );
}

const shortDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }) : "—";

function Signal({
  snapshot,
  studyId,
  error,
  onBack,
  onDraft,
}: {
  snapshot: Snapshot;
  studyId: string | null;
  error: string | null;
  onBack: () => void;
  onDraft: () => void;
}) {
  const m = snapshot.metrics;
  const name = programName(m.programLabel);
  const groups = groupWallets(snapshot);
  const stopped = groups.stopped.length;
  const used = m.walletsWithActivity;
  const weak = stopped < MIN_STOPPED;
  const read = m.walletsWithErrors ? `, ${m.walletsWithErrors} could not be read` : ", all readable";

  let title: string;
  if (used === 0) title = `None of the ${m.cohortSize} wallets used ${name}`;
  else if (stopped === 0) title = `None of the ${used} ${name} users stopped`;
  else title = `${weak ? "Only " : ""}${stopped} of ${used} ${name} users stopped`;

  let sub: string;
  if (used === 0) sub = `No transaction calling ${name} turned up in the latest ${m.scanLimitPerWallet} of each wallet.`;
  else if (weak) sub = "That is too few to learn from. Most of this cohort still uses it.";
  else sub = `They have not used ${name} in ${m.inactivityDays} days or more. Read from ${m.network}, ${shortDate(m.computedAt)}.`;

  const changeCohort = (
    <button type="button" className="cv-quiet" onClick={onBack}>
      Change cohort
    </button>
  );

  return (
    <WizardPage
      bar={
        studyId ? (
          <WizardBar note="This signal already has a draft. Changing the cohort starts a new study.">
            <Button variant="secondary" onClick={onBack}>
              Change cohort
            </Button>
            <Button href={`/research/${studyId}`}>Back to the draft</Button>
          </WizardBar>
        ) : weak ? (
          <WizardBar note={`Drafting needs at least ${MIN_STOPPED} stopped wallets.`} noteId="signal-why">
            <OffButton variant="secondary" why="signal-why">
              Draft the study
            </OffButton>
            <Button onClick={onBack}>Change cohort</Button>
          </WizardBar>
        ) : (
          <WizardBar note="You can edit the draft before any money moves.">
            <Button variant="secondary" onClick={onBack}>
              Back
            </Button>
            <Button onClick={onDraft}>Draft the study</Button>
          </WizardBar>
        )
      }
    >
      <PageHead crumb={newStudyCrumb} title={title} sub={sub} actions={weak || studyId ? undefined : changeCohort} />
      <Steps current={1} links={{ 0: "/research/new" }} />
      <ErrorNote text={error} />
      {weak && !studyId ? (
        <Note tone="quiet">
          <b>Try one of these.</b> Paste other wallets (up to {MAX_COHORT}), shorten the inactive window, or pick another
          program. A study needs at least {MIN_STOPPED} stopped wallets to draft.
        </Note>
      ) : null}
      <div className="cv-stats cv-stats--3">
        <Stat label={`Used ${name}`} value={used} note={`of ${m.cohortSize} wallets pasted${read}`} />
        {weak ? (
          <>
            <Stat label="Stopped" value={stopped} note={`inactive ${m.inactivityDays}+ days`} />
            <Stat label="Still using it" value={groups.active.length} note={`used it in the last ${m.inactivityDays} days`} />
          </>
        ) : (
          <>
            <Stat
              label="Median days since last use"
              value={wholeMedian(groups.stopped.map((w) => w.daysSinceLast ?? 0)) ?? "—"}
              note={`among the ${stopped} who stopped`}
            />
            <Stat
              label="Median transactions before stopping"
              value={wholeMedian(groups.stopped.map((w) => w.interactionCount)) ?? "—"}
              note={`within the latest ${m.scanLimitPerWallet} read per wallet`}
            />
          </>
        )}
      </div>
      <Evidence groups={groups} scan={m.scanLimitPerWallet} />
    </WizardPage>
  );
}

type GroupKey = keyof WalletGroups;
const GROUP_LABELS: Record<GroupKey, string> = {
  stopped: "Stopped",
  active: "Active",
  none: "No use found",
  unreadable: "Could not read",
};
const PREVIEW = 5;

function Evidence({ groups, scan }: { groups: WalletGroups; scan: number }) {
  const keys = (Object.keys(GROUP_LABELS) as GroupKey[]).filter((k) => k === "stopped" || groups[k].length > 0);
  const [key, setKey] = useState<GroupKey>(groups.stopped.length > 0 || groups.active.length === 0 ? "stopped" : "active");
  const [all, setAll] = useState(false);
  const rows = groups[key];
  const shown = all ? rows : rows.slice(0, PREVIEW);

  return (
    <section className="cv-sec" aria-labelledby="signal-evidence">
      <div className="cv-sec__head">
        <h2 id="signal-evidence" className="cv-h2">
          Evidence per wallet
        </h2>
        <div className="cv-seg" role="group" aria-label="Filter wallets">
          {keys.map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={key === k}
              onClick={() => {
                setKey(k);
                setAll(false);
              }}
            >
              {GROUP_LABELS[k]} <span className="cv-n">{groups[k].length}</span>
            </button>
          ))}
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="cv-emptyline">No {GROUP_LABELS[key].toLowerCase()} wallets.</p>
      ) : (
        <table className="cv-table cv-table--fixed">
          <caption className="cv-sr">{GROUP_LABELS[key]} wallets</caption>
          <colgroup>
            <col className="cv-col-wallet" />
            <col className="cv-col-date" />
            <col className="cv-col-num" />
            <col className="cv-col-num" />
            <col />
          </colgroup>
          <thead>
            <tr>
              <th>Wallet</th>
              <th className="cv-col-opt">Last used</th>
              <th className="cv-r">Days since</th>
              <th className="cv-r">Transactions</th>
              <th className="cv-col-opt" />
            </tr>
          </thead>
          <tbody>
            {shown.map((w) => (
              <WalletRow key={w.wallet} w={w} />
            ))}
          </tbody>
        </table>
      )}
      <div className="cv-row cv-row--between">
        <p className="cv-tablenote">
          {rows.length > PREVIEW && !all ? `${PREVIEW} of ${rows.length} shown. ` : ""}Up to {scan} latest transactions per
          wallet.
        </p>
        {rows.length > PREVIEW ? (
          <button type="button" className="cv-a" onClick={() => setAll((a) => !a)}>
            {all ? `Show the first ${PREVIEW}` : `Show all ${rows.length}`}
          </button>
        ) : null}
      </div>
    </section>
  );
}

function WalletRow({ w }: { w: WalletActivity }) {
  return (
    <tr>
      <td className="mono" title={w.wallet}>
        {shortAddr(w.wallet)}
      </td>
      {w.error ? (
        <td colSpan={3} className="muted">
          {w.error}
        </td>
      ) : (
        <>
          <td className="cv-col-opt">{shortDate(w.lastInteractionAt)}</td>
          <td className="cv-r">{w.daysSinceLast ?? "—"}</td>
          <td className="cv-r">{w.interactionCount}</td>
        </>
      )}
      <td className="cv-col-opt" />
    </tr>
  );
}

/* ---------------------------------------------------------------- Step 3, while drafting */

function Drafting({ stopped }: { stopped: number }) {
  const group = (w: string) => (
    <div className="cv-group" aria-hidden="true">
      <Skel size="md" width={w} />
      <div className="cv-grid2">
        <div className="cv-stack cv-stack--8">
          <Skel width="50%" />
          <Skel size="lg" />
        </div>
        <div className="cv-stack cv-stack--8">
          <Skel width="40%" />
          <Skel size="lg" />
        </div>
      </div>
    </div>
  );
  return (
    <WizardPage
      bar={
        <WizardBar note="You can edit everything once the draft appears." noteId="drafting-why">
          <OffButton why="drafting-why">Continue to funding</OffButton>
        </WizardBar>
      }
    >
      <PageHead
        crumb={newStudyCrumb}
        title="Drafting your study"
        sub={`From ${stopped} stopped wallets. Usually under a minute.`}
      />
      <Steps current={2} />
      <div className="cv-split">
        <section className="cv-card" aria-label="Study draft">
          <div className="cv-group">
            <Working as="h2">Writing questions, who can join and the reward</Working>
          </div>
          {group("30%")}
          {group("24%")}
          {group("36%")}
          {group("28%")}
        </section>
        <aside className="cv-card cv-pad cv-rail" aria-hidden="true">
          <Skel width="60%" />
          <Skel size="num" width={140} />
          <div className="cv-well">
            <Rows
              items={[
                { label: <Skel width={120} />, value: <Skel width={48} /> },
                { label: <Skel width={140} />, value: <Skel width={40} /> },
                { label: <Skel width={60} />, value: <Skel width={56} /> },
              ]}
            />
          </div>
          <Skel size="lg" />
        </aside>
      </div>
    </WizardPage>
  );
}
