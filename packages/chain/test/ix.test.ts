import { Program } from "@anchor-lang/core";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import { describe, expect, it } from "vitest";
import {
  PROGRAM_ID,
  USDC_MINT,
  participantPda,
  rewardPda,
  configPda,
  explorerTx,
  ixAllocateReward,
  ixCloseStudy,
  ixOpenRewardVault,
  ixCreateStudy,
  ixDeposit,
  ixInitConfig,
  ixRegisterParticipant,
  ixPayReward,
  ixWithdraw,
  programDataPda,
  rewardVaultPda,
  studyPda,
  vaultTokenPda,
} from "../src";
import idl from "../src/idl/polliny.json";
import type { Polliny } from "../src";

const attestor = Keypair.generate().publicKey;
const sponsor = Keypair.generate().publicKey;
const participant = Keypair.generate().publicKey;
const treasury = Keypair.generate().publicKey;
const ref = new Uint8Array(32).fill(7);

describe("instruction builders", () => {
  it("target the polliny program and need no network", async () => {
    const ixs = await Promise.all([
      ixInitConfig(sponsor, attestor, 200, treasury),
      ixOpenRewardVault(sponsor),
      ixDeposit(sponsor, 1n),
      ixWithdraw(sponsor, 1n),
      ixRegisterParticipant(participant),
      ixPayReward(attestor, sponsor, participant, ref, treasury),
    ]);
    for (const ix of ixs) expect(ix.programId.equals(PROGRAM_ID)).toBe(true);
  });

  it("keeps the wire data for opening vaults and registering wallets", async () => {
    const open = await ixOpenRewardVault(sponsor);
    const register = await ixRegisterParticipant(participant);
    expect([...open.data]).toEqual([83, 215, 157, 151, 185, 162, 84, 154, ...Array<number>(10).fill(0)]);
    expect([...register.data]).toEqual([135, 157, 66, 195, 2, 113, 175, 30]);
  });

  it("study builders target the study PDA of the sponsor's vault", async () => {
    const studyId = new Uint8Array(16).fill(3);
    const rewardVault = rewardVaultPda(sponsor);
    const study = studyPda(rewardVault, studyId);
    const [create, allocate, close] = await Promise.all([
      ixCreateStudy(sponsor, studyId, 5_000_000n, 3),
      ixAllocateReward(attestor, sponsor, studyId, participant, ref),
      ixCloseStudy(sponsor, studyId),
    ]);
    expect(create.keys[3]?.pubkey.equals(study)).toBe(true);
    expect(create.data).toHaveLength(8 + 16 + 8 + 4);
    expect(allocate.keys.map((k) => k.pubkey.toBase58())).toEqual(
      [attestor, configPda(), rewardVault, study, participant, participantPda(participant), rewardPda(rewardVault, ref), new PublicKey("11111111111111111111111111111111")].map((k) =>
        k.toBase58(),
      ),
    );
    expect(close.keys.map((k) => k.pubkey.toBase58())).toEqual([sponsor, rewardVault, study].map((k) => k.toBase58()));
    expect(() => studyPda(rewardVault, new Uint8Array(15))).toThrow(/16 bytes/);
  });

  it("payout has the 13 accounts in program order and no args", async () => {
    const ix = await ixPayReward(attestor, sponsor, participant, ref, treasury);
    const rewardVault = rewardVaultPda(sponsor);
    expect(ix.keys).toHaveLength(13);
    expect(ix.keys[0]?.pubkey.equals(attestor)).toBe(true);
    expect(ix.keys[3]?.pubkey.equals(rewardPda(rewardVault, ref))).toBe(true);
    expect(ix.keys[7]?.pubkey.equals(vaultTokenPda(rewardVault))).toBe(true);
    expect(ix.keys[6]?.pubkey.equals(USDC_MINT)).toBe(true);
    expect(ix.keys[9]?.pubkey.equals(treasury)).toBe(true);
    expect([...ix.data]).toEqual([253, 249, 15, 206, 28, 127, 193, 241]);
  });

  it("init_config uses the ProgramData PDA of the loader", async () => {
    const ix = await ixInitConfig(sponsor, attestor, 200, treasury);
    expect(ix.keys[4]?.pubkey.equals(PROGRAM_ID)).toBe(true);
    expect(ix.keys[5]?.pubkey.equals(programDataPda())).toBe(true);
  });
});

describe("explorerTx", () => {
  it("links to the devnet explorer", () => {
    expect(explorerTx("abc")).toBe("https://explorer.solana.com/tx/abc?cluster=devnet");
  });
});

describe("deployed account compatibility", () => {
  const program = new Program(idl as Polliny, { connection: new Connection("http://127.0.0.1:8899") });
  const u64 = (value: bigint) => {
    const bytes = Buffer.alloc(8);
    bytes.writeBigUInt64LE(value);
    return bytes;
  };

  it("decodes a vault with previously populated settings and counters", () => {
    const bytes = Buffer.concat([
      Buffer.from([57, 31, 123, 216, 254, 72, 11, 77]),
      sponsor.toBuffer(),
      Buffer.alloc(10, 1),
      u64(12n), u64(5n), u64(2n), Buffer.alloc(16, 1), u64(3n),
      Buffer.from([255, 254]),
    ]);
    const vault = program.coder.accounts.decode("rewardVault", bytes);
    expect(vault.freeBalance.toString()).toBe("12");
    expect(vault.lockedBalance.toString()).toBe("5");
    expect(vault.amountReleased.toString()).toBe("3");
    expect(vault.vaultBump).toBe(254);
  });

  it("keeps the wire values of allocated and paid rewards", () => {
    const vault = rewardVaultPda(sponsor);
    for (const [statusByte, status] of [[0, "allocated"], [2, "paid"]] as const) {
      const bytes = Buffer.concat([
        Buffer.from([152, 254, 124, 223, 255, 105, 124, 133]),
        vault.toBuffer(),
        participant.toBuffer(),
        ref,
        u64(5n), u64(6n), Buffer.from([200, 0, statusByte]),
        u64(7n), u64(7n), Buffer.from([255]),
      ]);
      const reward = program.coder.accounts.decode("reward", bytes);
      expect(reward.status).toEqual({ [status]: {} });
      expect(reward.amount.toString()).toBe("6");
      expect(reward.participant.equals(participant)).toBe(true);
    }
  });
});
