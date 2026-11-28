"use client";

import { useRouter } from "next/navigation";
import { type DragEvent, type KeyboardEvent, type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { IconClose, IconGrip, IconPlus } from "@/components/console/icons";
import { ErrorNote, PageHead } from "@/components/console/parts";
import {
  OffButton,
  Rows,
  Steps,
  UnitField,
  WizardBar,
  WizardPage,
  Working,
  newStudyCrumb,
} from "@/components/console/wizard";
import { Button } from "@/components/ui";
import { researchApi } from "@/lib/client/research";
import type { Campaign } from "@/lib/research/contract";
import { grossForPayout } from "@/lib/research/fees";
import { ago, pct, usdc2 } from "@/lib/format";
import {
  type DraftForm,
  MAX_QUESTIONS,
  checkDraft,
  draftForm,
  draftPatch,
  programName,
  usdUnits,
} from "@/lib/research/wizard";

type Save = { kind: "idle" } | { kind: "saving" } | { kind: "saved"; at: number } | { kind: "error"; message: string };

const SAVE_DELAY_MS = 800;
const errText = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);

/** The signal step of this study's analysis, opened from the draft (it offers a way back, not a second draft). */
const signalHref = (c: Campaign) =>
  c.snapshotId ? `/research/new?snapshot=${c.snapshotId}&study=${c.id}` : undefined;

/**
 * Step 3: the drafted study, edited in place. Every valid change saves on its own after a
 * short pause; reward and places are sent only when they change.
 */
export function DraftReview({ campaign, onChange }: { campaign: Campaign; onChange: (c: Campaign) => void }) {
  const router = useRouter();
  const [form, setForm] = useState<DraftForm>(() => draftForm(campaign));
  const [saved, setSaved] = useState(campaign);
  const [save, setSave] = useState<Save>({ kind: "idle" });
  const [redrafting, setRedrafting] = useState(false);
  const [redraftError, setRedraftError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const seq = useRef(0);
  // The last save in the queue. Saves go out one at a time so the server applies them in order.
  const queue = useRef<Promise<boolean>>(Promise.resolve(true));
  // What the server holds after the last answered save (stale tickets included: saves run in order),
  // and the form as last rendered. toFunding reads both after waiting for the queue.
  const serverCopy = useRef(campaign);
  const formNow = useRef(form);
  useEffect(() => {
    formNow.current = form;
  }, [form]);

  const errors = checkDraft(form, saved.eligibility.scanLimit);
  const valid = Object.keys(errors).length === 0;
  const patch = valid ? draftPatch(form, saved) : null;
  const patchKey = patch ? JSON.stringify(patch) : null;

  const persist = useCallback(
    (body: Record<string, unknown>): Promise<boolean> => {
      const ticket = ++seq.current;
      setSave({ kind: "saving" });
      const run = queue.current.then(async () => {
        try {
          const c = await researchApi<Campaign>("PATCH", `/api/research/campaigns/${campaign.id}`, body);
          serverCopy.current = c;
          if (ticket === seq.current) {
            setSaved(c);
            onChange(c);
            setSave({ kind: "saved", at: Date.now() });
          }
          return true;
        } catch (err) {
          if (ticket === seq.current) setSave({ kind: "error", message: errText(err, "Request failed") });
          return false;
        }
      });
      queue.current = run;
      return run;
    },
    [campaign.id, onChange],
  );

  useEffect(() => {
    if (!patchKey || redrafting) return;
    const timer = setTimeout(() => void persist(JSON.parse(patchKey) as Record<string, unknown>), SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [patchKey, persist, redrafting]);

  // Keeps "Saved 2 min ago" current.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const set = <K extends keyof DraftForm>(key: K, value: DraftForm[K]) => setForm((f) => ({ ...f, [key]: value }));

  async function toFunding() {
    if (!valid) return;
    // Wait for every save in flight, then send what the form still differs by from what the server
    // now holds: an edit reverted while its save was in flight would otherwise stay in the database.
    await queue.current;
    const f = formNow.current;
    const server = serverCopy.current;
    if (Object.keys(checkDraft(f, server.eligibility.scanLimit)).length > 0) return;
    const rest = draftPatch(f, server);
    if (rest && !(await persist(rest))) return;
    router.push(`/research/${campaign.id}/fund`);
  }

  async function redraft() {
    if (!window.confirm("Redraft the study? Polliny replaces the study content but keeps the saved reward and participant count.")) return;
    seq.current += 1;
    setRedraftError(null);
    setRedrafting(true);
    try {
      // A save still in flight could land after the redraft and overwrite part of it.
      await queue.current;
      const c = await researchApi<Campaign>("POST", `/api/research/campaigns/${campaign.id}/redraft`);
      serverCopy.current = c;
      setSaved(c);
      setForm(draftForm(c));
      onChange(c);
      setSave({ kind: "saved", at: Date.now() });
    } catch (err) {
      setRedraftError(errText(err, "The study could not be redrafted"));
    } finally {
      setRedrafting(false);
    }
  }

  let status: { text: string; bad?: boolean };
  if (redrafting) status = { text: "Redrafting study content. Funding terms stay the same." };
  else if (!valid) status = { text: "Not saved. Fix the marked fields to save and continue.", bad: true };
  else if (save.kind === "error") status = { text: `Not saved. ${save.message}`, bad: true };
  else if (save.kind === "saving" || patch) status = { text: "Saving…" };
  else if (save.kind === "saved") status = { text: `Saved as a draft ${ago(new Date(save.at).toISOString(), now)}.` };
  else status = { text: "Saved as a draft in Studies." };

  // Cost from what is typed when it is valid, otherwise from the last save.
  const typedReward = errors.rewardUsd ? null : usdUnits(form.rewardUsd);
  const reward = typedReward ?? BigInt(saved.rewardUnits);
  const places = errors.places ? saved.maxParticipants : Number(form.places);
  const total = grossForPayout(reward, saved.feeBps) * BigInt(places);
  const rewards = reward * BigInt(places);
  const name = programName(saved.eligibility.programLabel);

  const next = valid && !redrafting ? (
    <Button onClick={() => void toFunding()}>Continue to funding</Button>
  ) : (
    <OffButton why="draft-why">Continue to funding</OffButton>
  );

  return (
    <WizardPage
      bar={
        <WizardBar note={<span className={status.bad ? "cv-bad" : undefined}>{status.text}</span>} noteId="draft-why">
          {signalHref(saved) ? (
            <Button variant="secondary" href={signalHref(saved)!}>
              Back
            </Button>
          ) : null}
          {next}
        </WizardBar>
      }
    >
      <PageHead
        crumb={newStudyCrumb}
        title="Review the draft"
        sub="Polliny wrote this from the signal. Edit anything before money moves."
        actions={
          saved.snapshotId ? (
            redrafting ? (
              <Working>Redrafting…</Working>
            ) : (
              <Button variant="secondary" size="sm" onClick={() => void redraft()}>
                Redraft
              </Button>
            )
          ) : undefined
        }
      />
      <Steps current={2} links={{ 1: signalHref(saved) }} />
      <ErrorNote text={redraftError} />
      <div className="cv-split">
        <section className="cv-card" aria-label="Study draft">
          <fieldset className="cv-fieldset" disabled={redrafting}>
            <Group title="Reward and places" hint="Fixed on chain once you publish">
              <div className="cv-grid2">
                <UnitField
                  id="d-reward"
                  label="Reward per completed interview"
                  unit="USDC"
                  inputMode="decimal"
                  value={form.rewardUsd}
                  error={errors.rewardUsd}
                  onChange={(v) => set("rewardUsd", v)}
                />
                <UnitField
                  id="d-places"
                  label="Places"
                  value={form.places}
                  error={errors.places}
                  hint="Anyone who meets the rule below can join, not only your cohort."
                  onChange={(v) => set("places", v)}
                />
              </div>
            </Group>
            <Group title="Who can join" hint="Checked on chain when a participant signs in">
              <div className="cv-grid2">
                <UnitField
                  id="d-inactive"
                  label={`Inactive on ${name} for at least`}
                  unit="days"
                  value={form.inactiveDays}
                  error={errors.inactiveDays}
                  onChange={(v) => set("inactiveDays", v)}
                />
                <UnitField
                  id="d-mintx"
                  label="Minimum past transactions"
                  value={form.minTx}
                  error={errors.minTx}
                  hint={`Counted in the wallet’s latest ${saved.eligibility.scanLimit} transactions`}
                  onChange={(v) => set("minTx", v)}
                />
              </div>
            </Group>
            <Group title="Interview guide" hint="The interviewer asks each one, in this order">
              <ProseField
                id="d-opening"
                label="Opening line"
                grow
                value={form.opening}
                error={errors.opening}
                onChange={(v) => set("opening", v)}
              />
              <Questions
                questions={form.questions}
                error={errors.questions}
                onChange={(q) => set("questions", q)}
              />
            </Group>
            <Group title="When an interview counts" hint="Shown to participants. The reward never depends on the answers.">
              <div className="cv-grid2">
                <UnitField
                  id="d-minutes"
                  label="Minimum interview length"
                  unit="min"
                  inputMode="decimal"
                  value={form.minutes}
                  error={errors.minutes}
                  onChange={(v) => set("minutes", v)}
                />
                <UnitField
                  id="d-answers"
                  label="Minimum answers"
                  value={form.answers}
                  error={errors.answers}
                  onChange={(v) => set("answers", v)}
                />
              </div>
            </Group>
            <Group title="Title and objective">
              <UnitField
                id="d-title"
                label="Title"
                inputMode="text"
                value={form.title}
                error={errors.title}
                onChange={(v) => set("title", v)}
              />
              <ProseField
                id="d-objective"
                label="Objective"
                value={form.objective}
                error={errors.objective}
                onChange={(v) => set("objective", v)}
              />
              {saved.rationale ? (
                <div className="cv-well">
                  <h3 className="cv-h4">Why this draft</h3>
                  <p className="cv-p muted">{saved.rationale}</p>
                </div>
              ) : null}
            </Group>
          </fieldset>
        </section>
        <aside className="cv-card cv-pad cv-rail" aria-labelledby="d-budget">
          <div className="cv-stack cv-stack--4">
            <h2 id="d-budget" className="cv-p muted">
              Reserved from your vault
            </h2>
            <p className="cv-big">
              {usdc2(total)}
              <small>USDC</small>
            </p>
          </div>
          <div className="cv-well">
            <Rows
              items={[
                { label: `Rewards, ${places} × ${usdc2(reward)}`, value: usdc2(rewards) },
                { label: `Platform fee, ${pct(saved.feeBps)} of total`, value: usdc2(total - rewards) },
                { label: "Total", value: usdc2(total), total: true },
              ]}
            />
          </div>
          <p className="cv-p muted">Unused budget comes back to your vault when you close the study.</p>
        </aside>
      </div>
    </WizardPage>
  );
}

/** A text area for sentences; `grow` starts at one line and grows with the text. */
function ProseField({
  id,
  label,
  value,
  error,
  grow = false,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  error?: string;
  grow?: boolean;
  onChange: (value: string) => void;
}) {
  const cls = ["cv-input", "cv-input--prose", grow && "cv-input--grow", error && "cv-input--bad"].filter(Boolean).join(" ");
  return (
    <div className="cv-field">
      <label className="cv-label" htmlFor={id}>
        {label}
      </label>
      <textarea
        id={id}
        className={cls}
        rows={grow ? 1 : 3}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-h` : undefined}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {error ? (
        <p className="cv-hint cv-bad" id={`${id}-h`}>
          {error}
        </p>
      ) : null}
    </div>
  );
}

function Group({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <div className="cv-group">
      <div className="cv-group__head">
        <h2 className="cv-h3">{title}</h2>
        {hint ? <span className="cv-hint">{hint}</span> : null}
      </div>
      {children}
    </div>
  );
}

type Question = DraftForm["questions"][number];

/** The question list: edit in place, drag the grip or use the arrow keys on it to reorder. */
function Questions({
  questions,
  error,
  onChange,
}: {
  questions: Question[];
  error?: string;
  onChange: (q: Question[]) => void;
}) {
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const grips = useRef(new Map<number, HTMLButtonElement>());
  const texts = useRef(new Map<number, HTMLTextAreaElement>());

  function move(from: number, to: number) {
    if (to < 0 || to >= questions.length || from === to) return;
    const next = [...questions];
    const [q] = next.splice(from, 1);
    next.splice(to, 0, q);
    onChange(next);
    return q.id;
  }

  function onGripKey(e: KeyboardEvent, i: number) {
    const to = e.key === "ArrowUp" ? i - 1 : e.key === "ArrowDown" ? i + 1 : null;
    if (to === null) return;
    e.preventDefault();
    const id = move(i, to);
    if (id !== undefined) requestAnimationFrame(() => grips.current.get(id)?.focus());
  }

  function onDrop(e: DragEvent, i: number) {
    e.preventDefault();
    if (drag !== null) move(drag, i);
    setDrag(null);
    setOver(null);
  }

  function add() {
    const id = Math.max(-1, ...questions.map((q) => q.id)) + 1;
    onChange([...questions, { id, text: "" }]);
    requestAnimationFrame(() => texts.current.get(id)?.focus());
  }

  return (
    <>
      <ol className="cv-qs" aria-label="Questions">
        {questions.map((q, i) => (
          <li
            key={q.id}
            data-drop={over === i && drag !== i ? "true" : undefined}
            onDragOver={(e) => {
              if (drag === null) return;
              e.preventDefault();
              setOver(i);
            }}
            onDrop={(e) => onDrop(e, i)}
          >
            <button
              type="button"
              className="cv-move"
              draggable
              ref={(el) => {
                if (el) grips.current.set(q.id, el);
                else grips.current.delete(q.id);
              }}
              aria-label={`Move question ${i + 1} of ${questions.length}, with the up and down arrow keys`}
              onKeyDown={(e) => onGripKey(e, i)}
              onDragStart={(e) => {
                e.dataTransfer.effectAllowed = "move";
                setDrag(i);
              }}
              onDragEnd={() => {
                setDrag(null);
                setOver(null);
              }}
            >
              <IconGrip />
            </button>
            <textarea
              ref={(el) => {
                if (el) texts.current.set(q.id, el);
                else texts.current.delete(q.id);
              }}
              rows={1}
              aria-label={`Question ${i + 1}`}
              placeholder="Write a question"
              value={q.text}
              onChange={(e) => onChange(questions.map((x) => (x.id === q.id ? { ...x, text: e.target.value } : x)))}
            />
            <button
              type="button"
              className="cv-x"
              aria-label={`Remove question ${i + 1}`}
              disabled={questions.length <= 1}
              onClick={() => onChange(questions.filter((x) => x.id !== q.id))}
            >
              <IconClose />
            </button>
          </li>
        ))}
      </ol>
      {error ? <p className="cv-hint cv-bad">{error}</p> : null}
      {questions.length < MAX_QUESTIONS ? (
        <button type="button" className="cv-add" onClick={add}>
          <IconPlus />
          Add question
        </button>
      ) : (
        <p className="cv-hint">{MAX_QUESTIONS} questions is the most an interview takes.</p>
      )}
    </>
  );
}
