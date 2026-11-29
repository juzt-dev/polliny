"use client";

import {
  SolanaSignAndSendTransaction,
  type SolanaSignAndSendTransactionFeature,
  SolanaSignMessage,
  type SolanaSignMessageFeature,
} from "@solana/wallet-standard-features";
import { getWallets } from "@wallet-standard/app";
import type { Wallet, WalletAccount } from "@wallet-standard/base";
import {
  StandardConnect,
  type StandardConnectFeature,
  StandardDisconnect,
  type StandardDisconnectFeature,
  StandardEvents,
  type StandardEventsFeature,
} from "@wallet-standard/features";
import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

/**
 * Minimal Wallet Standard client (Phantom and any other Solana wallet that
 * supports connect + signMessage + signAndSendTransaction). Transactions are
 * always sent on `solana:devnet`.
 */

const DEVNET_CHAIN = "solana:devnet" as const;
const REMEMBER_KEY = "polliny.wallet";

type UsableWallet = Wallet & {
  features: StandardConnectFeature &
    SolanaSignMessageFeature &
    SolanaSignAndSendTransactionFeature &
    Partial<StandardDisconnectFeature & StandardEventsFeature>;
};

function isUsable(wallet: Wallet): wallet is UsableWallet {
  return (
    StandardConnect in wallet.features &&
    SolanaSignMessage in wallet.features &&
    SolanaSignAndSendTransaction in wallet.features
  );
}

/** Phantom first, then any other compatible wallet. */
function pickWallet(wallets: readonly Wallet[]): UsableWallet | null {
  const usable = wallets.filter(isUsable);
  return usable.find((w) => w.name === "Phantom") ?? usable[0] ?? null;
}

export type WalletState = {
  /** Null while no compatible wallet extension is installed. */
  walletName: string | null;
  /** The connected account's base58 address. */
  address: string | null;
  connecting: boolean;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  signMessage(message: Uint8Array): Promise<Uint8Array>;
  /** Signs and sends a serialized transaction on devnet; returns the raw signature. */
  signAndSend(serializedTx: Uint8Array): Promise<Uint8Array>;
};

const WalletContext = createContext<WalletState | null>(null);

function remember(on: boolean) {
  try {
    if (on) localStorage.setItem(REMEMBER_KEY, "1");
    else localStorage.removeItem(REMEMBER_KEY);
  } catch {
    // Storage blocked: the user just reconnects on the next visit.
  }
}

function remembered(): boolean {
  try {
    return localStorage.getItem(REMEMBER_KEY) === "1";
  } catch {
    return false;
  }
}

export function WalletProvider({ children }: { children: ReactNode }) {
  const [wallet, setWallet] = useState<UsableWallet | null>(null);
  const [account, setAccount] = useState<WalletAccount | null>(null);
  const [connecting, setConnecting] = useState(false);

  // Discover wallets as they register (extensions can load after the page).
  useEffect(() => {
    const api = getWallets();
    const update = () => setWallet((current) => current ?? pickWallet(api.get()));
    update();
    const offRegister = api.on("register", update);
    return () => offRegister();
  }, []);

  // Follow account switches / disconnects made inside the wallet.
  useEffect(() => {
    const events = wallet?.features[StandardEvents];
    if (!events) return;
    return events.on("change", ({ accounts }) => {
      if (accounts) setAccount(accounts[0] ?? null);
    });
  }, [wallet]);

  const connect = useCallback(
    async () => {
      if (!wallet) throw new Error("Install Phantom to continue");
      setConnecting(true);
      try {
        const { accounts } = await wallet.features[StandardConnect].connect();
        const next = accounts[0] ?? null;
        setAccount(next);
        if (next) remember(true);
      } finally {
        setConnecting(false);
      }
    },
    [wallet],
  );

  // Reconnect silently when the user connected on an earlier visit.
  useEffect(() => {
    if (!wallet || !remembered()) return;
    let cancelled = false;
    wallet.features[StandardConnect]
      .connect({ silent: true })
      .then(({ accounts }) => {
        if (!cancelled) setAccount(accounts[0] ?? null);
      })
      .catch(() => remember(false));
    return () => {
      cancelled = true;
    };
  }, [wallet]);

  const value = useMemo<WalletState>(
    () => ({
      walletName: wallet?.name ?? null,
      address: account?.address ?? null,
      connecting,
      connect,
      async disconnect() {
        remember(false);
        setAccount(null);
        await wallet?.features[StandardDisconnect]?.disconnect();
      },
      async signMessage(message) {
        if (!wallet || !account) throw new Error("Connect your wallet first");
        const [out] = await wallet.features[SolanaSignMessage].signMessage({ account, message });
        return out.signature;
      },
      async signAndSend(transaction) {
        if (!wallet || !account) throw new Error("Connect your wallet first");
        // No send options: Phantom rejects the standard `commitment` key ("Unrecognized key"),
        // and sendInstructions confirms the signature itself.
        const [out] = await wallet.features[SolanaSignAndSendTransaction].signAndSendTransaction({
          account,
          chain: DEVNET_CHAIN,
          transaction,
        });
        return out.signature;
      },
    }),
    [wallet, account, connecting, connect],
  );

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}

/**
 * A fixed wallet for the development preview: connected as `address`; connecting and
 * disconnecting do nothing, signing returns empty bytes.
 */
export function WalletFixtureProvider({ address, children }: { address: string; children: ReactNode }) {
  const value = useMemo<WalletState>(
    () => ({
      walletName: "Phantom",
      address,
      connecting: false,
      async connect() {},
      async disconnect() {},
      async signMessage() {
        return new Uint8Array();
      },
      async signAndSend() {
        return new Uint8Array();
      },
    }),
    [address],
  );
  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}

export function useWallet(): WalletState {
  const ctx = useContext(WalletContext);
  if (!ctx) throw new Error("useWallet must be used inside <WalletProvider>");
  return ctx;
}
