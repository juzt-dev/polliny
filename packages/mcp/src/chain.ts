import { BorshAccountsCoder, type Idl } from "@anchor-lang/core";
import { agentPda, assertDevnet, configPda } from "@polliny/chain";
import idl from "@polliny/chain/idl";
import {
  type Connection,
  type Keypair,
  PublicKey,
  Transaction,
  type TransactionInstruction,
} from "@solana/web3.js";

/** The on-chain operations the tools need; injected so tests never touch an RPC. */
export type ChainClient = {
  agentExists(wallet: PublicKey): Promise<boolean>;
  /** Signature of the wallet's `register_agent` transaction, or null when not found. */
  findRegisterTx(wallet: PublicKey): Promise<string | null>;
  /** `Config.treasury`, read once and cached. */
  treasury(): Promise<PublicKey>;
  /** Checks the RPC is devnet, then signs with the agent wallet (fee payer), sends and confirms. */
  send(instructions: TransactionInstruction[]): Promise<string>;
};

export type ChainConnection = Pick<
  Connection,
  | "getGenesisHash"
  | "getAccountInfo"
  | "getSignaturesForAddress"
  | "getLatestBlockhash"
  | "sendRawTransaction"
  | "confirmTransaction"
>;

const SIGNATURE_PAGE = 1000;
const MAX_SIGNATURE_PAGES = 10;

const coder = new BorshAccountsCoder(idl as Idl);
const programErrors = new Map(
  (idl as { errors?: { code: number; name: string; msg: string }[] }).errors?.map((e) => [e.code, e]) ?? [],
);

export function createChainClient(connection: ChainConnection, keypair: Keypair): ChainClient {
  let devnetChecked: Promise<void> | undefined;
  let treasury: Promise<PublicKey> | undefined;

  const ensureDevnet = () => {
    devnetChecked ??= assertDevnet(connection).catch((err: unknown) => {
      devnetChecked = undefined;
      throw err;
    });
    return devnetChecked;
  };

  async function readTreasury(): Promise<PublicKey> {
    const info = await connection.getAccountInfo(configPda());
    if (!info) throw new Error("Polliny Config account not found on this cluster");
    const config = coder.decode<{ treasury: PublicKey }>("Config", info.data);
    return new PublicKey(config.treasury);
  }

  return {
    async agentExists(wallet) {
      return (await connection.getAccountInfo(agentPda(wallet))) !== null;
    },

    async findRegisterTx(wallet) {
      // Newest first; the oldest successful transaction on the Agent PDA created it.
      const address = agentPda(wallet);
      let oldest: string | null = null;
      let before: string | undefined;
      for (let page = 0; page < MAX_SIGNATURE_PAGES; page++) {
        const sigs = await connection.getSignaturesForAddress(address, { before, limit: SIGNATURE_PAGE });
        for (const s of sigs) if (s.err === null) oldest = s.signature;
        if (sigs.length < SIGNATURE_PAGE) break;
        before = sigs.at(-1)!.signature;
      }
      return oldest;
    },

    treasury() {
      treasury ??= readTreasury().catch((err: unknown) => {
        treasury = undefined;
        throw err;
      });
      return treasury;
    },

    async send(instructions) {
      await ensureDevnet();
      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
      const tx = new Transaction({ feePayer: keypair.publicKey, blockhash, lastValidBlockHeight });
      tx.add(...instructions);
      tx.sign(keypair);
      const signature = await connection.sendRawTransaction(tx.serialize());
      const { value } = await connection.confirmTransaction(
        { signature, blockhash, lastValidBlockHeight },
        "confirmed",
      );
      if (value.err) {
        throw new Error(`Transaction ${signature} failed: ${JSON.stringify(value.err)}`);
      }
      return signature;
    },
  };
}

/** A readable reason for a failed send: the program error name and message when known. */
export function describeChainError(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  const logs = (err as { logs?: unknown } | null)?.logs;
  const text = [message, ...(Array.isArray(logs) ? logs.map(String) : [])].join("\n");

  const named = /Error Code: (\w+)/.exec(text)?.[1];
  const known = named
    ? [...programErrors.values()].find((e) => e.name === named)
    : (() => {
        const hex = /custom program error: 0x([0-9a-f]+)/i.exec(text)?.[1];
        const custom = /"Custom":\s*(\d+)/.exec(text)?.[1];
        const code = hex ? parseInt(hex, 16) : custom ? Number(custom) : undefined;
        return code === undefined ? undefined : programErrors.get(code);
      })();
  if (known) return `${known.name}: ${known.msg}`;
  if (named) return named;
  return message;
}
