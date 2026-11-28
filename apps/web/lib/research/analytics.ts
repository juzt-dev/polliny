import type { CohortMetrics, WalletActivity } from "@/lib/research/contract";

/**
 * Deterministic behavioral analytics from public Solana history. Everything
 * here is computed from RPC data; Claude only reads the results.
 *
 * A wallet "interacted" with a target program when a successful transaction
 * of the wallet lists the program among its account keys (static keys or
 * address-lookup-table keys). Only the newest `scanLimit` transactions of each
 * wallet are checked, so a last interaction older than that window is
 * reported as "not found in the scanned window", never guessed.
 */

const DAY_MS = 86_400_000;

/** Minimal RPC surface (a web3.js Connection satisfies it); lets tests inject fixtures. */
export type ActivityRpc = {
  getSignaturesForAddress(
    address: import("@solana/web3.js").PublicKey,
    options?: { limit?: number; before?: string },
  ): Promise<{ signature: string; blockTime?: number | null; err: unknown }[]>;
  getTransaction(
    signature: string,
    options: { maxSupportedTransactionVersion: number },
  ): Promise<TxLike | null>;
};

/** The parts of a confirmed transaction the scan reads. */
export type TxLike = {
  blockTime?: number | null;
  meta: {
    err: unknown;
    loadedAddresses?: { writable: { toBase58(): string }[]; readonly: { toBase58(): string }[] } | null;
  } | null;
  transaction: {
    message: {
      staticAccountKeys?: { toBase58(): string }[];
      accountKeys?: { toBase58(): string }[];
    };
  };
};

/** Program ids a transaction touches (static + lookup-table keys). */
export function txAccountKeys(tx: TxLike): Set<string> {
  const keys = new Set<string>();
  const message = tx.transaction.message;
  for (const key of message.staticAccountKeys ?? message.accountKeys ?? []) keys.add(key.toBase58());
  const loaded = tx.meta?.loadedAddresses;
  if (loaded) {
    for (const key of [...loaded.writable, ...loaded.readonly]) keys.add(key.toBase58());
  }
  return keys;
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return out;
}

export type ScanOptions = {
  programIds: string[];
  scanLimit: number;
  now?: number;
  concurrency?: number;
};

/** One signature of the page, newest first: its block time and whether the transaction failed. */
export type ScannedSig = { ts: number | null; failed: boolean };

/** One wallet's scanned window: every signature, and each successful transaction's position, keys and time. */
type ScanWindow = {
  sigs: ScannedSig[];
  hits: { idx: number; keys: Set<string>; ts: number | null }[];
};

/** The fetch step shared by the scans: one signature page, then the successful transactions. Throws on RPC errors. */
async function readWindow(
  rpc: ActivityRpc,
  wallet: import("@solana/web3.js").PublicKey,
  opts: ScanOptions,
): Promise<ScanWindow> {
  const page = await rpc.getSignaturesForAddress(wallet, { limit: opts.scanLimit });
  const sigs: ScannedSig[] = page.map((s) => ({
    ts: typeof s.blockTime === "number" ? s.blockTime : null,
    failed: s.err !== null && s.err !== undefined,
  }));
  const ok = page.flatMap((s, idx) => (sigs[idx].failed ? [] : [{ signature: s.signature, idx }]));
  const txs = await mapLimit(ok, opts.concurrency ?? 4, (s) =>
    rpc.getTransaction(s.signature, { maxSupportedTransactionVersion: 0 }),
  );
  const hits: ScanWindow["hits"] = [];
  txs.forEach((tx, i) => {
    if (!tx || tx.meta?.err) return;
    const { idx } = ok[i];
    hits.push({ idx, keys: txAccountKeys(tx), ts: tx.blockTime ?? sigs[idx].ts });
  });
  return { sigs, hits };
}

/** The window facts a scan with this `limit` reports, read from the newest `limit` signatures. */
function windowFacts(
  sigs: ScannedSig[],
  limit: number,
): { scannedTxs: number; oldestScannedAt: string | null; historyComplete: boolean } {
  const first = sigs.slice(0, limit);
  const times = first.map((s) => s.ts).filter((t): t is number => t !== null);
  const oldest = times.length ? Math.min(...times) : null;
  return {
    scannedTxs: first.filter((s) => !s.failed).length,
    oldestScannedAt: oldest === null ? null : new Date(oldest * 1000).toISOString(),
    historyComplete: sigs.length < limit,
  };
}

function scanError(err: unknown): string {
  return err instanceof Error ? err.message.slice(0, 200) : "scan failed";
}

/** Scan one wallet's newest transactions for interactions with the target programs. */
export async function scanWallet(
  rpc: ActivityRpc,
  wallet: import("@solana/web3.js").PublicKey,
  opts: ScanOptions,
): Promise<WalletActivity> {
  const now = opts.now ?? Date.now();
  const address = wallet.toBase58();
  const targets = new Set(opts.programIds);
  try {
    const window = await readWindow(rpc, wallet, opts);
    const facts = windowFacts(window.sigs, opts.scanLimit);

    let count = 0;
    let lastTs: number | null = null;
    for (const { keys, ts } of window.hits) {
      if (![...targets].some((t) => keys.has(t))) continue;
      count++;
      if (ts !== null && (lastTs === null || ts > lastTs)) lastTs = ts;
    }

    return {
      wallet: address,
      scannedTxs: facts.scannedTxs,
      interactionCount: count,
      lastInteractionAt: lastTs === null ? null : new Date(lastTs * 1000).toISOString(),
      daysSinceLast: lastTs === null ? null : Math.floor((now - lastTs * 1000) / DAY_MS),
      oldestScannedAt: facts.oldestScannedAt,
      historyComplete: facts.historyComplete,
    };
  } catch (err) {
    return {
      wallet: address,
      scannedTxs: 0,
      interactionCount: 0,
      lastInteractionAt: null,
      daysSinceLast: null,
      oldestScannedAt: null,
      historyComplete: false,
      error: scanError(err),
    };
  }
}

/**
 * One wallet's window, kept per target program, so many studies can be scored
 * from one scan: each study reads only the newest signatures its own limit covers.
 */
export type ProgramScan = {
  wallet: string;
  /** Facts for the whole window (the largest limit scanned). */
  scannedTxs: number;
  oldestScannedAt: string | null;
  historyComplete: boolean;
  /** Every signature read, newest first, in the order getSignaturesForAddress returned them. */
  sigs: ScannedSig[];
  /** Keyed by program id: each successful transaction listing it, by its position in `sigs`. */
  perProgram: Record<string, { idx: number; ts: number | null }[]>;
  error?: string;
};

/** Like `scanWallet`, but keeps every signature and, per target program, the transactions that list it. */
export async function scanWalletPrograms(
  rpc: ActivityRpc,
  wallet: import("@solana/web3.js").PublicKey,
  opts: ScanOptions,
): Promise<ProgramScan> {
  const targets = [...new Set(opts.programIds)];
  const perProgram: ProgramScan["perProgram"] = {};
  for (const id of targets) perProgram[id] = [];
  try {
    const window = await readWindow(rpc, wallet, opts);
    for (const { idx, keys, ts } of window.hits) {
      for (const id of targets) if (keys.has(id)) perProgram[id].push({ idx, ts });
    }
    return {
      wallet: wallet.toBase58(),
      ...windowFacts(window.sigs, opts.scanLimit),
      sigs: window.sigs,
      perProgram,
    };
  } catch (err) {
    return {
      wallet: wallet.toBase58(),
      scannedTxs: 0,
      oldestScannedAt: null,
      historyComplete: false,
      sigs: [],
      perProgram,
      error: scanError(err),
    };
  }
}

/**
 * One study's view of a program scan, as `scanWallet` with the study's own
 * `scanLimit` would report it: only the newest `scanLimit` signatures count,
 * and a transaction touching several of the study's programs counts once.
 * `scanLimit` must not exceed the limit the scan ran with.
 */
export function activityFor(scan: ProgramScan, programIds: string[], now: number, scanLimit: number): WalletActivity {
  if (scan.error !== undefined) {
    return {
      wallet: scan.wallet,
      scannedTxs: 0,
      interactionCount: 0,
      lastInteractionAt: null,
      daysSinceLast: null,
      oldestScannedAt: null,
      historyComplete: false,
      error: scan.error,
    };
  }
  const hits = new Map<number, number | null>();
  for (const id of new Set(programIds)) {
    for (const hit of scan.perProgram[id] ?? []) if (hit.idx < scanLimit) hits.set(hit.idx, hit.ts);
  }
  let lastTs: number | null = null;
  for (const ts of hits.values()) if (ts !== null && (lastTs === null || ts > lastTs)) lastTs = ts;
  const facts = windowFacts(scan.sigs, scanLimit);
  return {
    wallet: scan.wallet,
    scannedTxs: facts.scannedTxs,
    interactionCount: hits.size,
    lastInteractionAt: lastTs === null ? null : new Date(lastTs * 1000).toISOString(),
    daysSinceLast: lastTs === null ? null : Math.floor((now - lastTs * 1000) / DAY_MS),
    oldestScannedAt: facts.oldestScannedAt,
    historyComplete: facts.historyComplete,
  };
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Cohort metrics over scanned wallets. Pure: same inputs, same numbers. */
export function computeCohortMetrics(
  activities: WalletActivity[],
  ctx: {
    network: string;
    rpcHost: string;
    programIds: string[];
    programLabel: string;
    inactivityDays: number;
    scanLimit: number;
    computedAt: string;
  },
): CohortMetrics {
  const scanned = activities.filter((a) => !a.error);
  const withActivity = scanned.filter((a) => a.interactionCount > 0 && a.daysSinceLast !== null);
  const inactive = withActivity.filter((a) => (a.daysSinceLast ?? 0) >= ctx.inactivityDays);
  return {
    network: ctx.network,
    rpcHost: ctx.rpcHost,
    programIds: ctx.programIds,
    programLabel: ctx.programLabel,
    inactivityDays: ctx.inactivityDays,
    scanLimitPerWallet: ctx.scanLimit,
    cohortSize: activities.length,
    walletsWithActivity: withActivity.length,
    inactiveWallets: inactive.length,
    activeWallets: withActivity.length - inactive.length,
    inactiveRate: withActivity.length ? inactive.length / withActivity.length : null,
    medianDaysSinceLast: median(withActivity.map((a) => a.daysSinceLast as number)),
    walletsWithErrors: activities.length - scanned.length,
    computedAt: ctx.computedAt,
    definition:
      `A wallet is active with ${ctx.programLabel} when one of its newest ${ctx.scanLimit} successful ` +
      `transactions (read from ${ctx.network}) lists one of the target program ids among its account keys. ` +
      `It is inactive when its latest such transaction is at least ${ctx.inactivityDays} days old. ` +
      `Inactive rate = inactive wallets / wallets with any target activity in the scanned window. ` +
      `Wallets without target activity in the window are counted in the cohort but excluded from the rate.`,
  };
}

export type EligibilityInput = { minInteractions: number; minInactiveDays: number };

/** Objective eligibility check; reasons are shown to the participant. */
export function checkEligibility(
  activity: WalletActivity,
  rules: EligibilityInput,
): { eligible: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (activity.error) {
    reasons.push("We could not read this wallet's on-chain history right now. Please try again later.");
    return { eligible: false, reasons };
  }
  if (activity.interactionCount < rules.minInteractions) {
    reasons.push(
      `This study needs at least ${rules.minInteractions} past interaction(s) with the target protocol; ` +
        `we found ${activity.interactionCount} in the ${activity.scannedTxs} most recent transactions of this wallet.`,
    );
  }
  if (activity.daysSinceLast !== null && activity.daysSinceLast < rules.minInactiveDays) {
    reasons.push(
      `This study is for wallets inactive for at least ${rules.minInactiveDays} days; ` +
        `this wallet last interacted ${activity.daysSinceLast} day(s) ago.`,
    );
  }
  return { eligible: reasons.length === 0, reasons };
}

/** Host of an RPC URL without path, query or credentials (keys often live there). */
export function rpcHostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return "invalid-url";
  }
}
