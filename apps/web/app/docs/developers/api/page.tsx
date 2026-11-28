import type { Metadata } from "next";
import { KNOWN_PROGRAMS } from "@/lib/research/contract";
import { MAX_PROGRAM_NAME } from "@/lib/research/programs";
import { C, Code, DocPage, Note, Section, Table } from "../../parts";

export const metadata: Metadata = {
  title: "API reference",
  description: "The JSON API under /api/research: sponsor session, studies, participants, rewards and the public ledger.",
};

const SIGN_IN = `POST /api/research/session
{
  "sponsor": "<base58 wallet>",
  "message": "Polliny sponsor sign-in: <base58 wallet>:<issuedAtUnix>",
  "signature": "<base58 ed25519 signature of message>"
}
→ 200, sets the sponsor session cookie (12 h)`;

const ANALYZE = JSON.stringify(
  {
    programIds: [KNOWN_PROGRAMS[0].id],
    wallets: ["<base58 wallet>", "<base58 wallet>", "…up to 25"],
    inactivityDays: 30,
    scanLimit: 50,
  },
  null,
  2,
);

const PARTICIPANT = `POST /api/research/participants/challenge  { "campaignId", "wallet" }
→ { "nonce", "message" }            # sign message with the wallet, no transaction

POST /api/research/participants/verify
{ "campaignId", "wallet", "nonce", "signature", "consent": true }
→ { "token", "eligible", … }        # token = Bearer for the calls below

POST /api/research/interviews        Authorization: Bearer <token>
→ { "sessionId", "signedUrl", … }   # slot reserved, voice session opened`;

export default function ApiReference() {
  return (
    <DocPage
      href="/docs/developers/api"
      title="API reference"
      lead="Everything the sponsor console and the participant portal do is a JSON API under /api/research. Sponsors sign in with a wallet signature; participants get a Bearer token after verifying."
      summary={[
        <>Base URL: your Polliny deployment, for example https://polliny.xyz. All bodies are JSON.</>,
        <>Sponsor calls use a session cookie from a signed message. Participant calls use a Bearer token.</>,
        <>Errors answer with an HTTP status and {"{ \"error\": \"…\" }"}.</>,
        <>Amounts the server pays come from its own records, never from the request.</>,
      ]}
      toc={[
        { id: "auth", label: "Authentication" },
        { id: "sponsor", label: "Sponsor endpoints" },
        { id: "analyze", label: "Example: analyze" },
        { id: "participant", label: "Participant endpoints" },
        { id: "public", label: "Public endpoints" },
        { id: "errors", label: "Status codes" },
      ]}
    >
      <Section id="auth" title="Authentication">
        <p>
          <strong>Sponsors</strong> sign a sign-in message with their wallet (ed25519, base58 signature). The message
          must be at most 5 minutes old. The server sets an HMAC session cookie valid for 12 hours.
        </p>
        <Code title="sponsor sign-in" code={SIGN_IN} />
        <p>
          <strong>Participants</strong> sign a single-use challenge for one study. <C>verify</C> returns a token; send it
          as <C>Authorization: Bearer &lt;token&gt;</C> on the interview and reward calls.
        </p>
      </Section>

      <Section id="sponsor" title="Sponsor endpoints">
        <Table
          head={["Method and path", "Does"]}
          rows={[
            [<C key="a">GET /api/research/session</C>, "Current sponsor, or { sponsor: null }."],
            [<C key="b">DELETE /api/research/session</C>, "Signs out."],
            [<C key="c">POST /api/research/analyze</C>, "Scans a cohort (1 to 4 programs, 1 to 25 wallets) into a snapshot."],
            [<C key="d">POST /api/research/campaigns/generate</C>, "Drafts a study from { snapshotId }. Numbers are clamped server-side."],
            [<C key="e">GET /api/research/campaigns</C>, "Your studies."],
            [<C key="f">GET /api/research/campaigns/:id</C>, "One study."],
            [<C key="g">PATCH /api/research/campaigns/:id</C>, "Edits a draft: title, objective, guide, completion, reward, participants, eligibility."],
            [<C key="h">GET /api/research/campaigns/:id/funding</C>, "Vault and study-account status on devnet."],
            [<C key="i">POST /api/research/campaigns/:id/publish</C>, "Goes live once the exact budget is reserved on chain (402 before)."],
            [<C key="j">GET /api/research/campaigns/:id/report</C>, "Report: study, snapshot, ledger, interviews, findings."],
            [<C key="k">POST /api/research/campaigns/:id/report</C>, "Regenerates the findings from completed transcripts."],
            [
              <C key="l">POST /api/research/campaigns/:id/sessions/:sessionId/review</C>,
              "{ decision: \"approve\" | \"reject\" } for a flagged interview.",
            ],
          ]}
        />
        <p>
          Funding transactions (open vault, deposit, reserve budget) are built and signed in the sponsor&apos;s wallet in
          the browser, not through this API.
        </p>
      </Section>

      <Section id="analyze" title="Example: analyze">
        <p>
          <C>programIds</C> takes 1 to 4 program ids. Presets carry their own name:{" "}
          {KNOWN_PROGRAMS.map((p, i) => (
            <span key={p.id}>
              {i > 0 && ", "}
              {p.label} <C>{p.id.slice(0, 4)}…</C>
            </span>
          ))}
          . Any other program needs <C>programLabel</C>, the name participants see (up to {MAX_PROGRAM_NAME}{" "}
          characters). A wallet counts as a user only when its transaction calls the program directly, so a swap routed
          through Jupiter counts for Jupiter, not the pool underneath. <C>inactivityDays</C> is 1 to 365,{" "}
          <C>scanLimit</C> 5 to 100.
        </p>
        <Code title="POST /api/research/analyze" code={ANALYZE} />
      </Section>

      <Section id="participant" title="Participant endpoints">
        <Code title="participant flow" code={PARTICIPANT} />
        <Table
          head={["Method and path", "Does"]}
          rows={[
            [<C key="a">POST /api/research/participants/challenge</C>, "Single-use message for one study and wallet, 5-minute expiry."],
            [<C key="b">POST /api/research/participants/verify</C>, "Checks the signature and consent, runs eligibility, returns the token."],
            [<C key="c">POST /api/research/interviews</C>, "Reserves a reward slot (15 min) and returns a signed voice session URL."],
            [<C key="d">GET /api/research/interviews/:sessionId</C>, "Your session."],
            [<C key="e">POST /api/research/interviews/:sessionId/bind</C>, "Ties the voice conversation id to the session, once."],
            [<C key="f">POST /api/research/interviews/:sessionId/sync</C>, "Pulls the finished conversation server-side and applies the completion check."],
            [<C key="g">POST /api/research/rewards/prepare-registration</C>, "Devnet: one capped SOL top-up so the wallet can register."],
            [<C key="h">POST /api/research/rewards/claim</C>, "{ sessionId } → allocates and pays the reward."],
          ]}
        />
        <Note title="Claim conflicts">
          <C>409</C> means registration is needed, the interview is under review, or the reward was already claimed (the
          body has a <C>code</C>). <C>403</C> means the interview failed the criteria or the sponsor rejected it.{" "}
          <C>402</C> means the study budget is short.
        </Note>
      </Section>

      <Section id="public" title="Public endpoints">
        <Table
          head={["Method and path", "Does"]}
          rows={[
            [<C key="a">GET /api/research/public/:id</C>, "A live or closed study for the participant page (drafts are hidden)."],
            [<C key="b">GET /api/research/ledger</C>, "The featured study's vault and recent payouts. Short wallets only."],
          ]}
        />
        <p>
          Interview completion also arrives through a signed, deduplicated webhook from the voice provider. It is not
          for clients; <C>sync</C> covers deployments without it.
        </p>
      </Section>

      <Section id="errors" title="Status codes">
        <Table
          head={["Status", "Meaning"]}
          rows={[
            ["400", "Invalid body or parameter. The error names the field."],
            ["401", "Missing or expired session, invalid signature, used or expired challenge."],
            ["402", "Not enough budget on chain (publish, claim)."],
            ["403", "Not allowed: not eligible, criteria not met, rejected."],
            ["404", "Unknown study or session, or not yours."],
            ["409", "State conflict: already published, slot taken, already claimed, under review."],
          ]}
        />
      </Section>
    </DocPage>
  );
}
