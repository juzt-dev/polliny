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
    const sigs = await rpc.getSignaturesForAddress(wallet, { limit: opts.scanLimit });
    const ok = sigs.filter((s) => s.err === null || s.err === undefined);
    const txs = await mapLimit(ok, opts.concurrency ?? 4, (s) =>
      rpc.getTransaction(s.signature, { maxSupportedTransactionVersion: 0 }),
    );

    let count = 0;
    let lastTs: number | null = null;
    txs.forEach((tx, i) => {
      if (!tx || tx.meta?.err) return;
      const keys = txAccountKeys(tx);
      if (![...targets].some((t) => keys.has(t))) return;
      count++;
      const ts = tx.blockTime ?? ok[i].blockTime ?? null;
      if (ts !== null && (lastTs === null || ts > lastTs)) lastTs = ts;
    });

    const times = sigs.map((s) => s.blockTime).filter((t): t is number => typeof t === "number");
    const oldest = times.length ? Math.min(...times) : null;
    return {
      wallet: address,
      scannedTxs: ok.length,
      interactionCount: count,
      lastInteractionAt: lastTs === null ? null : new Date(lastTs * 1000).toISOString(),
      daysSinceLast: lastTs === null ? null : Math.floor((now - lastTs * 1000) / DAY_MS),
      oldestScannedAt: oldest === null ? null : new Date(oldest * 1000).toISOString(),
      historyComplete: sigs.length < opts.scanLimit,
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
      error: err instanceof Error ? err.message.slice(0, 200) : "scan failed",
    };
  }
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
