import { useSyncExternalStore } from "react";

/**
 * Whether the connected wallet looks set to a network other than devnet.
 * Wallets do not report their network, so this is inferred from the last
 * transaction: one built on a devnet blockhash that a wallet sends to another
 * network is refused ("blockhash not found") or never confirms on devnet.
 */

const OFF_NETWORK = /blockhash not found|block ?height exceeded|has expired|TransactionExpired/i;

/** True when a failed send most likely went to another network. */
export function looksOffNetwork(err: unknown): boolean {
  const text = err instanceof Error ? `${err.name} ${err.message}` : String(err);
  return OFF_NETWORK.test(text);
}

let offNetwork = false;
const listeners = new Set<() => void>();

export function setOffNetwork(value: boolean): void {
  if (offNetwork === value) return;
  offNetwork = value;
  for (const l of listeners) l();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** True after a transaction failed in a way that points at the wallet's network, until one succeeds or it is dismissed. */
export function useOffNetwork(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => offNetwork,
    () => false,
  );
}
