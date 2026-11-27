"use client";

import { useCallback, useState } from "react";
import { TxLink } from "@/components/Addr";
import { describeTxError } from "@/lib/client/chain";

export type TxStatus =
  | { kind: "idle" }
  | { kind: "pending"; text: string }
  | { kind: "ok"; text: string; signature?: string }
  | { kind: "error"; text: string };

/**
 * Runs one wallet action at a time and reports it: pending while the wallet
 * and devnet work, then the confirmed signature or a readable error.
 */
export function useTxRunner(onDone?: () => Promise<void> | void) {
  const [status, setStatus] = useState<TxStatus>({ kind: "idle" });
  const exec = useCallback(
    async (pendingText: string, action: () => Promise<{ text: string; signature?: string }>) => {
      setStatus({ kind: "pending", text: pendingText });
      try {
        const result = await action();
        setStatus({ kind: "ok", ...result });
        await onDone?.();
        return true;
      } catch (err) {
        setStatus({ kind: "error", text: describeTxError(err) });
        return false;
      }
    },
    [onDone],
  );
  /** A wallet transaction: `action` resolves to its confirmed signature. */
  const run = useCallback(
    (pendingText: string, doneText: string, action: () => Promise<string>) =>
      exec(pendingText, async () => ({ text: doneText, signature: await action() })),
    [exec],
  );
  /** A plain API call: `action` resolves to the success message. */
  const runCall = useCallback(
    (pendingText: string, action: () => Promise<string>) =>
      exec(pendingText, async () => ({ text: await action() })),
    [exec],
  );
  return { status, run, runCall, busy: status.kind === "pending" };
}

export function TxNotice({ status }: { status: TxStatus }) {
  if (status.kind === "idle") return null;
  return (
    <p className={`pl-notice pl-notice--${status.kind}`} role={status.kind === "error" ? "alert" : "status"}>
      {status.text}
      {status.kind === "ok" && status.signature && (
        <>
          {" "}
          <TxLink signature={status.signature}>View on Solana Explorer</TxLink>
        </>
      )}
    </p>
  );
}
