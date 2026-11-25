import { BorshAccountsCoder } from "@anchor-lang/core";
import { DEVNET_GENESIS_HASH, agentPda, configPda, ixRegisterAgent } from "@polliny/chain";
import idl from "@polliny/chain/idl";
import { Keypair, Transaction } from "@solana/web3.js";
import { describe, expect, it, vi } from "vitest";
import { type ChainConnection, createChainClient, describeChainError } from "../src/chain";

const MAINNET_GENESIS = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d";
const BLOCKHASH = Keypair.generate().publicKey.toBase58();

function fakeConnection(overrides: Partial<Record<keyof ChainConnection, unknown>> = {}) {
  return {
    getGenesisHash: vi.fn(async () => DEVNET_GENESIS_HASH),
    getAccountInfo: vi.fn(async () => null),
    getSignaturesForAddress: vi.fn(async () => []),
    getLatestBlockhash: vi.fn(async () => ({ blockhash: BLOCKHASH, lastValidBlockHeight: 100 })),
    sendRawTransaction: vi.fn(async () => "sentSig"),
    confirmTransaction: vi.fn(async () => ({ context: { slot: 1 }, value: { err: null } })),
    ...overrides,
  } as unknown as ChainConnection & Record<keyof ChainConnection, ReturnType<typeof vi.fn>>;
}

describe("send", () => {
  it("refuses to sign or send when the RPC is not devnet", async () => {
    const keypair = Keypair.generate();
    const connection = fakeConnection({ getGenesisHash: vi.fn(async () => MAINNET_GENESIS) });
    const chain = createChainClient(connection, keypair);

    await expect(chain.send([await ixRegisterAgent(keypair.publicKey)])).rejects.toThrow(/not devnet/);
    expect(connection.getLatestBlockhash).not.toHaveBeenCalled();
    expect(connection.sendRawTransaction).not.toHaveBeenCalled();
  });

  it("signs with the wallet as fee payer, sends, confirms, and checks devnet once", async () => {
    const keypair = Keypair.generate();
    const connection = fakeConnection();
    const chain = createChainClient(connection, keypair);
    const ix = await ixRegisterAgent(keypair.publicKey);

    expect(await chain.send([ix])).toBe("sentSig");
    expect(await chain.send([ix])).toBe("sentSig");

    expect(connection.getGenesisHash).toHaveBeenCalledTimes(1);
    const raw = connection.sendRawTransaction.mock.calls[0]![0] as Buffer;
    const tx = Transaction.from(raw);
    expect(tx.feePayer!.equals(keypair.publicKey)).toBe(true);
    expect(tx.verifySignatures()).toBe(true);
    expect(connection.confirmTransaction).toHaveBeenCalledWith(
      { signature: "sentSig", blockhash: BLOCKHASH, lastValidBlockHeight: 100 },
      "confirmed",
    );
  });

  it("throws when the confirmed transaction failed", async () => {
    const connection = fakeConnection({
      confirmTransaction: vi.fn(async () => ({ context: { slot: 1 }, value: { err: { InstructionError: [0, { Custom: 6005 }] } } })),
    });
    const keypair = Keypair.generate();
    const chain = createChainClient(connection, keypair);
    await expect(chain.send([await ixRegisterAgent(keypair.publicKey)])).rejects.toThrow(/sentSig/);
  });
});

describe("reads", () => {
  it("agentExists checks the Agent PDA", async () => {
    const keypair = Keypair.generate();
    const connection = fakeConnection({
      getAccountInfo: vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce({ data: Buffer.alloc(8) }),
    });
    const chain = createChainClient(connection, keypair);
    expect(await chain.agentExists(keypair.publicKey)).toBe(false);
    expect(await chain.agentExists(keypair.publicKey)).toBe(true);
    expect(connection.getAccountInfo.mock.calls[0]![0].equals(agentPda(keypair.publicKey))).toBe(true);
  });

  it("treasury decodes Config.treasury once", async () => {
    const treasury = Keypair.generate().publicKey;
    const any = Keypair.generate().publicKey;
    const data = await new BorshAccountsCoder(idl as never).encode("Config", {
      admin: any,
      attestor: any,
      fee_bps: 250,
      treasury,
      usdc_mint: any,
      bump: 255,
    });
    const connection = fakeConnection({ getAccountInfo: vi.fn(async () => ({ data })) });
    const chain = createChainClient(connection, Keypair.generate());

    expect((await chain.treasury()).equals(treasury)).toBe(true);
    expect((await chain.treasury()).equals(treasury)).toBe(true);
    expect(connection.getAccountInfo).toHaveBeenCalledTimes(1);
    expect(connection.getAccountInfo.mock.calls[0]![0].equals(configPda())).toBe(true);
  });

  it("treasury fails clearly when Config is missing", async () => {
    const chain = createChainClient(fakeConnection(), Keypair.generate());
    await expect(chain.treasury()).rejects.toThrow(/Config/);
  });

  it("findRegisterTx returns the oldest successful signature on the Agent PDA", async () => {
    const page1 = Array.from({ length: 1000 }, (_, i) => ({ signature: `new${i}`, err: null }));
    const page2 = [
      { signature: "older", err: null },
      { signature: "register", err: null },
      { signature: "failedFirst", err: { InstructionError: [0, "x"] } },
    ];
    const getSignaturesForAddress = vi.fn().mockResolvedValueOnce(page1).mockResolvedValueOnce(page2);
    const chain = createChainClient(fakeConnection({ getSignaturesForAddress }), Keypair.generate());

    expect(await chain.findRegisterTx(Keypair.generate().publicKey)).toBe("register");
    expect(getSignaturesForAddress.mock.calls[1]![1]).toMatchObject({ before: "new999" });
  });

  it("findRegisterTx returns null when nothing is found", async () => {
    const chain = createChainClient(fakeConnection(), Keypair.generate());
    expect(await chain.findRegisterTx(Keypair.generate().publicKey)).toBeNull();
  });
});

describe("describeChainError", () => {
  it("names the program error from Anchor logs", () => {
    const err = Object.assign(new Error("Simulation failed"), {
      logs: ["Program log: AnchorError occurred. Error Code: StillHeld. Error Number: 6005. Error Message: Commission is still in its hold period."],
    });
    expect(describeChainError(err)).toBe("StillHeld: Commission is still in its hold period");
  });

  it("names the program error from a custom error code", () => {
    expect(describeChainError(new Error("failed: custom program error: 0x1774"))).toBe(
      "NotLocked: Commission is not locked",
    );
  });

  it("falls back to the message", () => {
    expect(describeChainError(new Error("blockhash not found"))).toBe("blockhash not found");
    expect(describeChainError("weird")).toBe("weird");
  });
});
