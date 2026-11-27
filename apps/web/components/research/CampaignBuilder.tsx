"use client";

import { type FormEvent, useState } from "react";
import { ErrorNote, Figure, SourceChip, StatusPill } from "@/components/research/bits";
import { researchApi, unitsToUsd, usdToUnits } from "@/lib/client/research";
import { type Campaign, MAX_PARTICIPANTS, MAX_REWARD_USD } from "@/lib/research/contract";
import { pct, usdc } from "@/lib/format";

type Draft = {
  title: string;
  objective: string;
  openingQuestion: string;
  questions: string[];
  followUpRules: string;
  avoid: string;
  minInactiveDays: string;
  minInteractions: string;
  minDurationSecs: string;
  minUserTurns: string;
  rewardUsd: string;
  maxParticipants: string;
};

function toDraft(c: Campaign): Draft {
  return {
    title: c.title,
    objective: c.objective,
    openingQuestion: c.interviewGuide.openingQuestion,
    questions: c.interviewGuide.questions.length ? c.interviewGuide.questions : [""],
    followUpRules: c.interviewGuide.followUpRules.join("\n"),
    avoid: c.interviewGuide.avoid.join("\n"),
    minInactiveDays: String(c.eligibility.minInactiveDays),
    minInteractions: String(c.eligibility.minInteractions),
    minDurationSecs: String(c.completion.minDurationSecs),
    minUserTurns: String(c.completion.minUserTurns),
    rewardUsd: unitsToUsd(c.rewardUnits),
    maxParticipants: String(c.maxParticipants),
  };
}

const lines = (text: string) =>
  text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

function intIn(value: string, min: number, max: number): number | null {
  if (!/^\d+$/.test(value.trim())) return null;
  const n = Number(value);
  return n >= min && n <= max ? n : null;
}

/** Cost lines from the saved campaign (the server computes the gross-up). */
export function CostSummary({ campaign }: { campaign: Campaign }) {
  const feeUnits = BigInt(campaign.grossBudgetUnits) - BigInt(campaign.budgetUnits);
  return (
    <dl className="rs-figures rs-figures-tight">
      <Figure
        label="Participant rewards"
        value={`${usdc(campaign.budgetUnits)} USDC`}
        note={`${usdc(campaign.rewardUnits)} × ${campaign.maxParticipants} participants`}
      />
      <Figure
        label="Platform fee"
        value={`${usdc(feeUnits)} USDC`}
        note={`${pct(campaign.feeBps)} on-chain fee, paid by the sponsor on top — never deducted from rewards`}
      />
      <Figure
        label="Vault must hold"
        value={`${usdc(campaign.grossBudgetUnits)} USDC`}
        note={`${usdc(campaign.grossUnitsPerReward)} locked per completed interview`}
      />
    </dl>
  );
}

/** Editable Claude proposal (draft campaigns only). */
export function CampaignBuilder({
  campaign,
  onSaved,
}: {
  campaign: Campaign;
  onSaved: (c: Campaign) => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => toDraft(campaign));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const editable = campaign.status === "draft";

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));

  async function save(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const reward = usdToUnits(draft.rewardUsd);
    const max = intIn(draft.maxParticipants, 1, MAX_PARTICIPANTS);
    const inactive = intIn(draft.minInactiveDays, 0, 3650);
    const interactions = intIn(draft.minInteractions, 0, 10_000);
    const duration = intIn(draft.minDurationSecs, 0, 3600);
    const turns = intIn(draft.minUserTurns, 0, 100);
    if (reward === null || reward <= 0n || reward > BigInt(MAX_REWARD_USD) * 1_000_000n) {
      return setError(`Reward must be between 0 and ${MAX_REWARD_USD} USDC`);
    }
    if (max === null) return setError(`Participants must be 1–${MAX_PARTICIPANTS}`);
    if (inactive === null || interactions === null) return setError("Eligibility numbers must be whole numbers");
    if (duration === null || turns === null) return setError("Completion criteria must be whole numbers");
    const questions = draft.questions.map((q) => q.trim()).filter(Boolean);
    if (!draft.title.trim() || !draft.objective.trim() || !draft.openingQuestion.trim() || questions.length === 0) {
      return setError("Title, objective, opening question and at least one question are required");
    }

    setSaving(true);
    try {
      const updated = await researchApi<Campaign>("PATCH", `/api/research/campaigns/${campaign.id}`, {
        title: draft.title.trim(),
        objective: draft.objective.trim(),
        interviewGuide: {
          openingQuestion: draft.openingQuestion.trim(),
          questions,
          followUpRules: lines(draft.followUpRules),
          avoid: lines(draft.avoid),
        },
        completion: { minDurationSecs: duration, minUserTurns: turns },
        rewardUsd: draft.rewardUsd.trim(),
        maxParticipants: max,
        eligibility: { minInactiveDays: inactive, minInteractions: interactions },
      });
      onSaved(updated);
      setDraft(toDraft(updated));
      setSavedAt(Date.now());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="rs-card rs-builder" onSubmit={save}>
      <div className="rs-card-head">
        <div>
          <p className="rs-eyebrow">Study proposal · drafted by Claude, edited by you</p>
          <h2>{campaign.title}</h2>
        </div>
        <StatusPill status={campaign.status} />
      </div>

      {campaign.rationale ? (
        <div className="rs-rationale">
          <p className="rs-eyebrow">Why this study (Claude&apos;s reasoning from the signal)</p>
          <p>{campaign.rationale}</p>
        </div>
      ) : null}

      <fieldset disabled={!editable || saving} className="rs-fieldset">
        <div className="field">
          <label htmlFor="rs-title">Title</label>
          <input id="rs-title" value={draft.title} onChange={(e) => set("title", e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="rs-objective">Objective</label>
          <textarea
            id="rs-objective"
            rows={3}
            value={draft.objective}
            onChange={(e) => set("objective", e.target.value)}
          />
        </div>

        <h3 className="rs-subhead">Eligibility (checked on-chain for every participant)</h3>
        <p className="small muted">
          {campaign.eligibility.programLabel} on {campaign.eligibility.network}
          {" · "}
          <SourceChip kind="data" network={campaign.eligibility.network} />
        </p>
        <div className="rs-grid-2">
          <div className="field">
            <label htmlFor="rs-inactive">Inactive for at least (days)</label>
            <input
              id="rs-inactive"
              inputMode="numeric"
              value={draft.minInactiveDays}
              onChange={(e) => set("minInactiveDays", e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="rs-interactions">Past interactions at least</label>
            <input
              id="rs-interactions"
              inputMode="numeric"
              value={draft.minInteractions}
              onChange={(e) => set("minInteractions", e.target.value)}
            />
          </div>
        </div>

        <h3 className="rs-subhead">Interview guide</h3>
        <div className="field">
          <label htmlFor="rs-opening">Opening question</label>
          <textarea
            id="rs-opening"
            rows={2}
            value={draft.openingQuestion}
            onChange={(e) => set("openingQuestion", e.target.value)}
          />
          <span className="hint">
            The interviewer adds the verified wallet context, e.g. how many days since the last interaction.
          </span>
        </div>
        <ol className="rs-question-list">
          {draft.questions.map((q, i) => (
            <li key={i}>
              <textarea
                aria-label={`Question ${i + 1}`}
                rows={2}
                value={q}
                onChange={(e) =>
                  set(
                    "questions",
                    draft.questions.map((x, j) => (j === i ? e.target.value : x)),
                  )
                }
              />
              <button
                type="button"
                className="btn btn-quiet btn-small"
                onClick={() => set("questions", draft.questions.filter((_, j) => j !== i))}
                disabled={draft.questions.length <= 1}
                aria-label={`Remove question ${i + 1}`}
              >
                Remove
              </button>
            </li>
          ))}
        </ol>
        <button
          type="button"
          className="btn btn-quiet btn-small"
          onClick={() => set("questions", [...draft.questions, ""])}
          disabled={draft.questions.length >= 8}
        >
          Add question
        </button>
        <div className="rs-grid-2">
          <div className="field">
            <label htmlFor="rs-followups">Follow-up rules (one per line)</label>
            <textarea
              id="rs-followups"
              rows={4}
              value={draft.followUpRules}
              onChange={(e) => set("followUpRules", e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="rs-avoid">The interviewer must avoid (one per line)</label>
            <textarea id="rs-avoid" rows={4} value={draft.avoid} onChange={(e) => set("avoid", e.target.value)} />
          </div>
        </div>

        <h3 className="rs-subhead">Completion criteria (published to participants)</h3>
        <div className="rs-grid-2">
          <div className="field">
            <label htmlFor="rs-duration">Minimum call length (seconds)</label>
            <input
              id="rs-duration"
              inputMode="numeric"
              value={draft.minDurationSecs}
              onChange={(e) => set("minDurationSecs", e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="rs-turns">Minimum participant answers</label>
            <input
              id="rs-turns"
              inputMode="numeric"
              value={draft.minUserTurns}
              onChange={(e) => set("minUserTurns", e.target.value)}
            />
          </div>
        </div>
        <p className="small muted">
          Rewards never depend on sentiment, criticism or what the participant says.
        </p>

        <h3 className="rs-subhead">Reward and budget</h3>
        <div className="rs-grid-2">
          <div className="field">
            <label htmlFor="rs-reward">Reward per completed interview (USDC)</label>
            <input
              id="rs-reward"
              inputMode="decimal"
              value={draft.rewardUsd}
              onChange={(e) => set("rewardUsd", e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="rs-max">Participants</label>
            <input
              id="rs-max"
              inputMode="numeric"
              value={draft.maxParticipants}
              onChange={(e) => set("maxParticipants", e.target.value)}
            />
          </div>
        </div>
      </fieldset>

      <CostSummary campaign={campaign} />
      <p className="small muted">Cost lines reflect the last saved version.</p>

      <ErrorNote text={error} />
      {editable ? (
        <div className="rs-actions">
          <button type="submit" className="btn" disabled={saving}>
            {saving ? "Saving…" : "Save changes"}
          </button>
          {savedAt ? <span className="small muted">Saved</span> : null}
        </div>
      ) : (
        <p className="small muted">Published studies are read-only.</p>
      )}
    </form>
  );
}
