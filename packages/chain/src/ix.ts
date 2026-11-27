import { AnchorProvider, BN, Program } from "@anchor-lang/core";
import { ASSOCIATED_TOKEN_PROGRAM_ID, TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { Connection, PublicKey, SystemProgram, TransactionInstruction } from "@solana/web3.js";
import { PROGRAM_ID, USDC_MINT } from "./constants";
import idl from "./idl/polliny.json";
import type { Polliny } from "./idl/polliny";
import { agentPda, commissionPda, configPda, programDataPda, shopPda, studyPda, vaultPda } from "./pda";

// The runtime JSON is snake_case; `Polliny` is the generated camelCase type of
// the same IDL (Anchor's documented pattern). programId.test.ts guards the address.
const POLLINY_IDL = idl as Polliny;

export function getProgram(provider: AnchorProvider): Program<Polliny> {
  return new Program<Polliny>(POLLINY_IDL, provider);
}

/**
 * Instruction builders never touch the network: every account is passed
 * explicitly, so a Program bound to an unused Connection is enough.
 */
let offlineProgram: Program<Polliny> | undefined;
function builder(): Program<Polliny> {
  offlineProgram ??= new Program<Polliny>(POLLINY_IDL, {
    connection: new Connection("http://127.0.0.1:8899"),
  });
  return offlineProgram;
}

const bn = (value: bigint) => new BN(value.toString());
const usdcAta = (owner: PublicKey) => getAssociatedTokenAddressSync(USDC_MINT, owner, true);

export function ixInitConfig(
  admin: PublicKey,
  attestor: PublicKey,
  feeBps: number,
  treasury: PublicKey,
): Promise<TransactionInstruction> {
  return builder()
    .methods.initConfig(attestor, feeBps)
    .accountsStrict({
      admin,
      config: configPda(),
      usdcMint: USDC_MINT,
      treasury,
      program: PROGRAM_ID,
      programData: programDataPda(),
      systemProgram: SystemProgram.programId,
    })
    .instruction();
}

export function ixCreateShop(authority: PublicKey, commissionBps: number, holdSeconds: number): Promise<TransactionInstruction> {
  const shop = shopPda(authority);
  return builder()
    .methods.createShop(commissionBps, new BN(holdSeconds))
    .accountsStrict({
      authority,
      config: configPda(),
      shop,
      usdcMint: USDC_MINT,
      vault: vaultPda(shop),
      tokenProgram: TOKEN_PROGRAM_ID,
      systemProgram: SystemProgram.programId,
    })
    .instruction();
}

/** Moves `amount` USDC units from the authority's USDC ATA into the shop vault. */
export function ixDeposit(authority: PublicKey, amount: bigint): Promise<TransactionInstruction> {
  const shop = shopPda(authority);
  return builder()
    .methods.deposit(bn(amount))
    .accountsStrict({
      authority,
      config: configPda(),
      shop,
      usdcMint: USDC_MINT,
      from: usdcAta(authority),
      vault: vaultPda(shop),
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .instruction();
}

/** Moves `amount` free USDC units from the shop vault to the authority's USDC ATA. */
export function ixWithdraw(authority: PublicKey, amount: bigint): Promise<TransactionInstruction> {
  const shop = shopPda(authority);
  return builder()
    .methods.withdraw(bn(amount))
    .accountsStrict({
      authority,
      config: configPda(),
      shop,
      usdcMint: USDC_MINT,
      vault: vaultPda(shop),
      to: usdcAta(authority),
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .instruction();
}

export function ixRegisterAgent(wallet: PublicKey): Promise<TransactionInstruction> {
  return builder()
    .methods.registerAgent()
    .accountsStrict({
      wallet,
      agent: agentPda(wallet),
      systemProgram: SystemProgram.programId,
    })
    .instruction();
}

/** Attestor-signed: reserves `amount` of the shop's free balance for an order. */
export function ixLock(
  attestor: PublicKey,
  shopAuthority: PublicKey,
  agentWallet: PublicKey,
  orderRef: Uint8Array,
  subtotal: bigint,
  amount: bigint,
): Promise<TransactionInstruction> {
  const shop = shopPda(shopAuthority);
  return builder()
    .methods.lockCommission(Array.from(orderRef), bn(subtotal), bn(amount))
    .accountsStrict({
      attestor,
      config: configPda(),
      shop,
      agentWallet,
      agent: agentPda(agentWallet),
      commission: commissionPda(shop, orderRef),
      systemProgram: SystemProgram.programId,
    })
    .instruction();
}

/** Attestor-signed: a refund >= the order subtotal cancels; a smaller one scales the commission down. */
export function ixCancel(
  attestor: PublicKey,
  shopAuthority: PublicKey,
  orderRef: Uint8Array,
  refund: bigint,
): Promise<TransactionInstruction> {
  const shop = shopPda(shopAuthority);
  return builder()
    .methods.cancelCommission(bn(refund))
    .accountsStrict({
      attestor,
      config: configPda(),
      shop,
      commission: commissionPda(shop, orderRef),
    })
    .instruction();
}

/**
 * Permissionless payout after the hold. `treasury` is `Config.treasury` (fetch
 * it once with `program.account.config.fetch(configPda())`); it cannot be derived.
 */
export function ixRelease(
  payer: PublicKey,
  shopAuthority: PublicKey,
  agentWallet: PublicKey,
  orderRef: Uint8Array,
  treasury: PublicKey,
): Promise<TransactionInstruction> {
  const shop = shopPda(shopAuthority);
  return builder()
    .methods.release()
    .accountsStrict({
      payer,
      config: configPda(),
      shop,
      commission: commissionPda(shop, orderRef),
      agentWallet,
      agent: agentPda(agentWallet),
      usdcMint: USDC_MINT,
      vault: vaultPda(shop),
      agentToken: usdcAta(agentWallet),
      treasury,
      tokenProgram: TOKEN_PROGRAM_ID,
      associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
      systemProgram: SystemProgram.programId,
    })
    .instruction();
}

/** Shop-authority-signed: reserves `maxRewards` grossed-up rewards of `rewardUnits` for a study. */
export function ixCreateStudy(
  authority: PublicKey,
  studyId: Uint8Array,
  rewardUnits: bigint,
  maxRewards: number,
): Promise<TransactionInstruction> {
  const shop = shopPda(authority);
  return builder()
    .methods.createStudy(Array.from(studyId), bn(rewardUnits), maxRewards)
    .accountsStrict({
      authority,
      config: configPda(),
      shop,
      study: studyPda(shop, studyId),
      systemProgram: SystemProgram.programId,
    })
    .instruction();
}

/**
 * Attestor-signed: allocates the study's fixed reward to `agentWallet`.
 * `rewardRef` must be sha256("research" || study address || wallet).
 */
export function ixAllocateReward(
  attestor: PublicKey,
  shopAuthority: PublicKey,
  studyId: Uint8Array,
  agentWallet: PublicKey,
  rewardRef: Uint8Array,
): Promise<TransactionInstruction> {
  const shop = shopPda(shopAuthority);
  return builder()
    .methods.allocateReward(Array.from(rewardRef))
    .accountsStrict({
      attestor,
      config: configPda(),
      shop,
      study: studyPda(shop, studyId),
      agentWallet,
      agent: agentPda(agentWallet),
      commission: commissionPda(shop, rewardRef),
      systemProgram: SystemProgram.programId,
    })
    .instruction();
}

/** Shop-authority-signed: closes the study and returns its unallocated budget to the free balance. */
export function ixCloseStudy(authority: PublicKey, studyId: Uint8Array): Promise<TransactionInstruction> {
  const shop = shopPda(authority);
  return builder()
    .methods.closeStudy()
    .accountsStrict({ authority, shop, study: studyPda(shop, studyId) })
    .instruction();
}
