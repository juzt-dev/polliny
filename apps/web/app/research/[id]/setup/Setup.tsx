"use client";

import { useState } from "react";
import { IconSpinner } from "@/components/console/icons";
import { ErrorNote, loadHint } from "@/components/console/parts";
import { Rows } from "@/components/console/wizard";
import { stamp } from "@/components/console/study";
import { researchApi } from "@/lib/client/research";
import { pct, usdc2 } from "@/lib/format";
import type { Campaign, StudyVisibility } from "@/lib/research/contract";
import { callLength } from "@/lib/research/interviews";
import { programName } from "@/lib/research/wizard";
import { useStudy } from "../StudyFrame";

const VISIBILITY: Record<StudyVisibility, { value: string; name: string }> = {
  public: { value: "Public, listed on the study market", name: "Public" },
  invite: { value: "Invite-only, link only", name: "Invite-only" },
};

/** What was published: fixed on chain and in the interview guide. */
export function Setup() {
  const { report } = useStudy();
  const c = report.campaign;
  const e = c.eligibility;
  const g = c.interviewGuide;
  const answers = c.completion.minUserTurns;
  return (
    <div className="cv-split">
      <div className="cv-stack cv-stack--24">
        <VisibilityCard />
        <section className="cv-card cv-pad" aria-labelledby="s1-t">
          <div className="cv-row cv-row--between">
            <h2 id="s1-t" className="cv-h2">
              Reward and who can join
            </h2>
            <span className="cv-p muted">Fixed at publish</span>
          </div>
          <div className="cv-well">
            <Rows
              items={[
                { label: "Reward per completed interview", value: `${usdc2(c.rewardUnits)} USDC` },
                { label: "Platform fee", value: pct(c.feeBps) },
                { label: "Places", value: c.maxParticipants },
                { label: `Inactive on ${programName(e.programLabel)} for at least`, value: `${e.minInactiveDays} days` },
                { label: "Minimum past transactions", value: e.minInteractions },
                {
                  label: "Counts after",
                  value: `${callLength(c.completion.minDurationSecs)} and ${answers} ${answers === 1 ? "answer" : "answers"}`,
                },
              ]}
            />
          </div>
        </section>
        <section className="cv-card cv-pad" aria-labelledby="s2-t">
          <h2 id="s2-t" className="cv-h2">
            Interview guide
          </h2>
          <ul className="cv-plain">
            <li>
              <span className="muted">Opening line.</span> {g.openingQuestion}
            </li>
            {g.questions.map((q, n) => (
              <li key={n}>{q}</li>
            ))}
          </ul>
        </section>
      </div>
      <aside className="cv-card cv-pad" aria-labelledby="s3-t">
        <h2 id="s3-t" className="cv-h2">
          Study
        </h2>
        <Rows
          items={[
            { label: "Program", value: e.programLabel },
            { label: "Network", value: e.network },
            { label: "Published", value: c.publishedAt ? stamp(c.publishedAt) : "—" },
            { label: "Reserved at publish", value: `${usdc2(c.grossBudgetUnits)} USDC` },
          ]}
        />
        <div className="cv-stack cv-stack--4">
          <h3 className="cv-p muted">Objective</h3>
          <p className="cv-p">{c.objective}</p>
        </div>
      </aside>
    </div>
  );
}

/** Who can find the study: the one setting that stays open while the study is live. */
function VisibilityCard() {
  const { report, setReport, reload } = useStudy();
  const c = report.campaign;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const next: StudyVisibility = c.visibility === "public" ? "invite" : "public";

  async function change() {
    setError(null);
    setSaving(true);
    try {
      const updated = await researchApi<Campaign>("PATCH", `/api/research/campaigns/${c.id}/visibility`, {
        visibility: next,
      });
      setReport({ ...report, campaign: updated });
    } catch (err) {
      setError(`Couldn’t change who can find this study. ${loadHint(err instanceof Error ? err.message : "")}`);
      // The study may have closed meanwhile: show what is true now.
      reload();
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="cv-card cv-pad" aria-labelledby="s0-t">
      <div className="cv-row cv-row--between">
        <div className="cv-stack cv-stack--4">
          <h2 id="s0-t" className="cv-h2">
            Visibility
          </h2>
          <p className="cv-p" aria-live="polite">
            {VISIBILITY[c.visibility].value}
          </p>
        </div>
        {c.status === "live" ? (
          // aria-disabled, not disabled, so keyboard focus stays on the button while it saves.
          <button
            type="button"
            className="cv-quiet"
            aria-disabled={saving}
            onClick={() => {
              if (!saving) void change();
            }}
          >
            {saving ? (
              <>
                <IconSpinner />
                Saving…
              </>
            ) : (
              <>
                Change
                <span className="cv-sr"> to {VISIBILITY[next].name}</span>
              </>
            )}
          </button>
        ) : null}
      </div>
      <ErrorNote text={error} />
    </section>
  );
}
