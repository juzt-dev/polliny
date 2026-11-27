import { Keypair, PublicKey } from "@solana/web3.js";
import { describe, expect, it } from "vitest";
import {
  PROGRAM_ID,
  USDC_MINT,
  agentPda,
  commissionPda,
  configPda,
  explorerTx,
  ixAllocateReward,
  ixCancel,
  ixCloseStudy,
  ixCreateShop,
  ixCreateStudy,
  ixDeposit,
  ixInitConfig,
  ixLock,
  ixRegisterAgent,
  ixRelease,
  ixWithdraw,
  programDataPda,
  shopPda,
  studyPda,
  vaultPda,
} from "../src";

const attestor = Keypair.generate().publicKey;
const shopAuthority = Keypair.generate().publicKey;
const agent = Keypair.generate().publicKey;
const treasury = Keypair.generate().publicKey;
const ref = new Uint8Array(32).fill(7);

describe("instruction builders", () => {
  it("target the polliny program and need no network", async () => {
    const ixs = await Promise.all([
      ixInitConfig(shopAuthority, attestor, 200, treasury),
      ixCreateShop(shopAuthority, 1500, 120),
      ixDeposit(shopAuthority, 1n),
      ixWithdraw(shopAuthority, 1n),
      ixRegisterAgent(agent),
      ixLock(attestor, shopAuthority, agent, ref, 20_000_000n, 3_000_000n),
      ixCancel(attestor, shopAuthority, ref, 20_000_000n),
      ixRelease(attestor, shopAuthority, agent, ref, treasury),
    ]);
    for (const ix of ixs) expect(ix.programId.equals(PROGRAM_ID)).toBe(true);
  });

  it("lock passes the agent wallet and derived PDAs in IDL order", async () => {
    const ix = await ixLock(attestor, shopAuthority, agent, ref, 20_000_000n, 3_000_000n);
    const shop = shopPda(shopAuthority);
    expect(ix.keys.map((k) => k.pubkey.toBase58())).toEqual(
      [attestor, configPda(), shop, agent, agentPda(agent), commissionPda(shop, ref), new PublicKey("11111111111111111111111111111111")].map((k) =>
        k.toBase58(),
      ),
    );
    expect(ix.keys[0]).toMatchObject({ isSigner: true, isWritable: true });
  });

  it("study builders target the study PDA of the sponsor's shop", async () => {
    const studyId = new Uint8Array(16).fill(3);
    const shop = shopPda(shopAuthority);
    const study = studyPda(shop, studyId);
    const [create, allocate, close] = await Promise.all([
      ixCreateStudy(shopAuthority, studyId, 5_000_000n, 3),
      ixAllocateReward(attestor, shopAuthority, studyId, agent, ref),
      ixCloseStudy(shopAuthority, studyId),
    ]);
    expect(create.keys[3]?.pubkey.equals(study)).toBe(true);
    expect(create.data).toHaveLength(8 + 16 + 8 + 4);
    expect(allocate.keys.map((k) => k.pubkey.toBase58())).toEqual(
      [attestor, configPda(), shop, study, agent, agentPda(agent), commissionPda(shop, ref), new PublicKey("11111111111111111111111111111111")].map((k) =>
        k.toBase58(),
      ),
    );
    expect(close.keys.map((k) => k.pubkey.toBase58())).toEqual([shopAuthority, shop, study].map((k) => k.toBase58()));
    expect(() => studyPda(shop, new Uint8Array(15))).toThrow(/16 bytes/);
  });

  it("release has the 13 accounts in program order and no args", async () => {
    const ix = await ixRelease(attestor, shopAuthority, agent, ref, treasury);
    const shop = shopPda(shopAuthority);
    expect(ix.keys).toHaveLength(13);
    expect(ix.keys[0]?.pubkey.equals(attestor)).toBe(true);
    expect(ix.keys[3]?.pubkey.equals(commissionPda(shop, ref))).toBe(true);
    expect(ix.keys[7]?.pubkey.equals(vaultPda(shop))).toBe(true);
    expect(ix.keys[6]?.pubkey.equals(USDC_MINT)).toBe(true);
    expect(ix.keys[9]?.pubkey.equals(treasury)).toBe(true);
    expect(ix.data).toHaveLength(8);
  });

  it("init_config uses the ProgramData PDA of the loader", async () => {
    const ix = await ixInitConfig(shopAuthority, attestor, 200, treasury);
    expect(ix.keys[4]?.pubkey.equals(PROGRAM_ID)).toBe(true);
    expect(ix.keys[5]?.pubkey.equals(programDataPda())).toBe(true);
  });
});

describe("explorerTx", () => {
  it("links to the devnet explorer", () => {
    expect(explorerTx("abc")).toBe("https://explorer.solana.com/tx/abc?cluster=devnet");
  });
});
