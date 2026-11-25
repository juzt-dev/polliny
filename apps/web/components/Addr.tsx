import { explorerAddress, explorerTx, shortAddr } from "@/lib/format";

/** A devnet address, shortened, linking to Solana Explorer. */
export function Addr({ address, label }: { address: string; label?: string }) {
  return (
    <a href={explorerAddress(address)} target="_blank" rel="noreferrer" title={address}>
      {label ? `${label} ` : ""}
      <span className="mono">{shortAddr(address)}</span>
    </a>
  );
}

/** A transaction signature linking to Solana Explorer. */
export function TxLink({ signature, children }: { signature: string; children: React.ReactNode }) {
  return (
    <a href={explorerTx(signature)} target="_blank" rel="noreferrer" title={signature}>
      {children}
    </a>
  );
}
