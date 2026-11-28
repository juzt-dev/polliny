/**
 * Research pivot: JSON shapes shared by the API routes and the browser.
 * Safe for client bundles (no server or chain imports).
 *
 * Amounts are USDC base units (6 decimals) as decimal strings.
 */

/** Programs the sponsor can pick as the behavioral target. */
export const KNOWN_PROGRAMS: { id: string; label: string }[] = [
  { id: "JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4", label: "Jupiter Aggregator v6" },
  { id: "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8", label: "Raydium AMM v4" },
  { id: "CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK", label: "Raydium CLMM" },
  { id: "whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc", label: "Orca Whirlpools" },
];

/** One wallet's activity against the target programs, from a bounded history scan. */
export type WalletActivity = {
  wallet: string;
  /** Transactions of the wallet that were fetched and checked. */
  scannedTxs: number;
  lastInteractionAt: string | null;
  daysSinceLast: number | null;
  interactionCount: number;
  /** Block time of the oldest scanned transaction (the window's lower edge). */
  oldestScannedAt: string | null;
  /** True when the wallet has fewer transactions than the scan limit (whole history seen). */
  historyComplete: boolean;
  error?: string;
};

/** Deterministic cohort metrics; Claude interprets these and never invents others. */
export type CohortMetrics = {
  /** Network the behavioral data was read from, e.g. "mainnet-beta". */
  network: string;
  /** RPC host only (no path or key). */
  rpcHost: string;
  programIds: string[];
  programLabel: string;
  inactivityDays: number;
  scanLimitPerWallet: number;
  cohortSize: number;
  walletsWithActivity: number;
  inactiveWallets: number;
  activeWallets: number;
  /** inactiveWallets / walletsWithActivity, null when no wallet has activity. */
  inactiveRate: number | null;
  medianDaysSinceLast: number | null;
  walletsWithErrors: number;
  computedAt: string;
  definition: string;
};

export type Snapshot = {
  id: string;
  metrics: CohortMetrics;
  wallets: WalletActivity[];
};

export type EligibilityRules = {
  programIds: string[];
  programLabel: string;
  network: string;
  /** At least this many interactions with the target programs in the scanned window. */
  minInteractions: number;
  /** The last interaction is at least this many days old. */
  minInactiveDays: number;
  scanLimit: number;
};

export type InterviewGuide = {
  openingQuestion: string;
  questions: string[];
  followUpRules: string[];
  avoid: string[];
};

/** Objective, published before participation; sentiment never affects the reward. */
export type CompletionCriteria = {
  minDurationSecs: number;
  minUserTurns: number;
};

export type CampaignStatus = "draft" | "live" | "closed";

export type Campaign = {
  id: string;
  status: CampaignStatus;
  title: string;
  objective: string;
  rationale: string;
  sponsorWallet: string;
  snapshotId: string | null;
  eligibility: EligibilityRules;
  interviewGuide: InterviewGuide;
  completion: CompletionCriteria;
  /** What each participant receives. */
  rewardUnits: string;
  maxParticipants: number;
  /** Platform fee snapshot (Config.fee_bps), paid by the sponsor on top of the reward. */
  feeBps: number;
  /** Units locked per reward so that payout == rewardUnits after the fee. */
  grossUnitsPerReward: string;
  /** rewardUnits * maxParticipants. */
  budgetUnits: string;
  /** grossUnitsPerReward * maxParticipants: what the vault must hold. */
  grossBudgetUnits: string;
  createdAt: string;
  publishedAt: string | null;
};

/** `GET /api/research/campaigns/:id/funding` (sponsor). */
export type FundingStatus = {
  vaultExists: boolean;
  vaultFreeUnits: string;
  /** What reserving the study takes from the vault: max participants * gross per reward. */
  budgetUnits: string;
  /** What to deposit before the study can be reserved; "0" once it is. */
  depositUnits: string;
  /** The study account on devnet; it exists once `study` is non-null. */
  studyAccount: string;
  study: { reservedUnits: string; rewardsAllocated: number; maxRewards: number; closed: boolean } | null;
  sponsorUsdcUnits: string;
  sponsorLamports: number;
  ready: boolean;
  problems: string[];
};

/** `GET /api/research/public/:id` (anyone with the link). */
export type PublicCampaign = {
  id: string;
  status: CampaignStatus;
  title: string;
  objective: string;
  eligibility: EligibilityRules;
  completion: CompletionCriteria;
  rewardUnits: string;
  slotsLeft: number;
  maxParticipants: number;
  rewardsNetwork: "devnet";
  consentVersion: string;
  consentText: string[];
};

/** `POST /api/research/participants/challenge`. */
export type Challenge = { nonce: string; message: string; expiresAt: string };

/** `POST /api/research/participants/verify`. */
export type VerifyResult = {
  /** Bearer token for the participant endpoints (keep in sessionStorage). */
  token: string;
  participantId: string;
  eligible: boolean;
  reasons: string[];
  activity: WalletActivity;
};

/** `POST /api/research/interviews`. */
export type InterviewStart = {
  sessionId: string;
  signedUrl: string;
  /** Pass unchanged as `dynamicVariables` to the ElevenLabs session. */
  dynamicVariables: Record<string, string | number>;
  reservationExpiresAt: string;
};

export type SessionState = "reserved" | "in_progress" | "completed" | "rejected" | "expired";

export type CompletionCheck = {
  passed: boolean;
  durationSecs: number;
  userTurns: number;
  reasons: string[];
};

/**
 * Relevance review, set when the participant first claims. Claude only judges
 * whether the answers address the study (never their sentiment): `clear` pays,
 * `flagged` waits for a person at the sponsor, who sets `approved` or
 * `rejected`. A failed check is flagged, never refused.
 */
export type ReviewStatus = "clear" | "flagged" | "approved" | "rejected";

export type RelevanceReview = {
  status: ReviewStatus;
  reason: string;
  model: string | null;
  checkedAt: string;
  reviewedAt: string | null;
};

export type RewardStatus = "allocating" | "allocated" | "paid" | "failed";

export type RewardView = {
  status: RewardStatus;
  wallet: string;
  amountUnits: string;
  grossUnits: string;
  lockTx: string | null;
  releaseTx: string | null;
  error: string | null;
};

/** `GET /api/research/interviews/:id` and `POST .../sync`. */
export type SessionView = {
  sessionId: string;
  status: SessionState;
  conversationId: string | null;
  completion: CompletionCheck | null;
  review: RelevanceReview | null;
  reward: RewardView | null;
};

/** 409 bodies of `POST /api/research/rewards/claim` (403 for `review_rejected`). */
export type ClaimConflict =
  | { error: string; code: "needs_registration" }
  | { error: string; code: "under_review"; review: RelevanceReview }
  | { error: string; code: "review_rejected"; review: RelevanceReview }
  | { error: string; code: "already_claimed"; reward: RewardView };

/** A completed interview the relevance check flagged, with the sponsor's decision if any. */
export type ReviewItem = {
  sessionId: string;
  review: RelevanceReview;
  completedAt: string | null;
  /** Participant turns only, for the sponsor's decision. */
  answers: string[];
};

export type Evidence = { sessionId: string; quote: string; verified: boolean };

export type Theme = {
  title: string;
  description: string;
  /** Participants said it (self_reported) or the model infers it (hypothesis). */
  kind: "self_reported" | "hypothesis";
  /** Distinct sessions with at least one verified quote. */
  participantCount: number;
  evidence: Evidence[];
};

export type Insights = {
  summary: string;
  observedFacts: string[];
  themes: Theme[];
  recommendations: { text: string; themeTitles: string[] }[];
  limitations: string[];
  generatedAt: string;
  model: string;
  transcriptCount: number;
};

export type LedgerRow = RewardView & { sessionId: string | null; createdAt: string };

/** `GET|POST /api/research/campaigns/:id/report` (sponsor). */
export type Report = {
  campaign: Campaign;
  snapshot: Snapshot | null;
  ledger: {
    vaultFreeUnits: string | null;
    vaultLockedUnits: string | null;
    reservedSlots: number;
    completedSessions: number;
    /** Completed interviews that can feed findings: not flagged, with a transcript. */
    evidenceSessions: number;
    paidCount: number;
    paidUnits: string;
    feeUnits: string;
    rows: LedgerRow[];
  };
  /** Flagged interviews, pending first; decided ones stay listed. */
  reviews: ReviewItem[];
  insights: Insights | null;
};

/** The consent a participant accepts before signing in (versioned). */
export const CONSENT_VERSION = "2026-11-28.2";
export const CONSENT_TEXT: string[] = [
  "Polliny reads the public on-chain history of the wallet you connect to check eligibility and to give the interviewer context (for example, when you last used the target protocol).",
  "Your interview is a voice conversation processed by ElevenLabs. The transcript is stored by Polliny and analyzed by Anthropic's Claude to produce anonymized research findings for the study sponsor. Audio is not stored by Polliny.",
  "No audio, transcript or personal information is written on-chain. The reward transaction shows only your wallet and the amount.",
  "The reward depends on the published completion criteria and on your answers addressing the study's questions. It never depends on whether your feedback is positive or negative.",
  "Before paying, Claude checks only whether your answers are about the study. If they appear off-topic, a person at the study sponsor reviews the interview and decides; Claude never refuses a reward on its own.",
  "Wallet activity is not proof of identity. One reward per wallet per study.",
];

/** One reward on the public ledger: only what the chain already shows (short wallet, amount, txs). */
export type PublicRewardRow = {
  status: RewardStatus;
  walletShort: string;
  amountUnits: string;
  lockTx: string | null;
  releaseTx: string | null;
  createdAt: string;
};

/**
 * `GET /api/research/ledger` (public, read-only): the featured study's reward
 * vault and payouts. No transcripts, participant ids or full wallets.
 */
export type PublicLedger = {
  network: "devnet";
  programId: string;
  study: {
    id: string;
    title: string;
    objective: string;
    status: CampaignStatus;
    rewardUnits: string;
    maxParticipants: number;
    slotsLeft: number;
    completedInterviews: number;
    /** The reward vault's account and the token account holding its USDC. */
    vaultAccount: string;
    vaultTokens: string;
    /** Allocated, not yet paid, across the sponsor's studies (null when devnet was not read). */
    vaultLockedUnits: string | null;
    /** The study account and its budget not yet allocated (null when devnet was not read). */
    studyAccount: string;
    studyReservedUnits: string | null;
    paidCount: number;
    paidUnits: string;
    rows: PublicRewardRow[];
  } | null;
  totals: { liveStudies: number; paidCount: number; paidUnits: string };
  serverNow: string;
};

export const DEFAULT_REWARD_USD = "5";
export const MAX_REWARD_USD = 50;
export const MAX_PARTICIPANTS = 200;
