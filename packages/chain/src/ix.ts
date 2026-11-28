import { AnchorProvider, BN, Program } from "@anchor-lang/core";
import { ASSOCIATED_TOKEN_PROGRAM_ID, TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { Connection, PublicKey, SystemProgram, TransactionInstruction } from "@solana/web3.js";
import { PROGRAM_ID, USDC_MINT } from "./constants";
import idl from "./idl/polliny.json";
import type { Polliny } from "./idl/polliny";
import { configPda, participantPda, programDataPda, rewardPda, rewardVaultPda, studyPda, vaultTokenPda } from "./pda";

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

export function ixOpenRewardVault(authority: PublicKey): Promise<TransactionInstruction> {
  const rewardVault = rewardVaultPda(authority);
  return builder()
    .methods.openRewardVault(Array<number>(10).fill(0))
    .accountsStrict({
      authority,
      config: configPda(),
      rewardVault,
      usdcMint: USDC_MINT,
      vault: vaultTokenPda(rewardVault),
      tokenProgram: TOKEN_PROGRAM_ID,
      systemProgram: SystemProgram.programId,
    })
    .instruction();
}

/** Moves `amount` USDC units from the authority's USDC ATA into the sponsor's vault. */
export function ixDeposit(authority: PublicKey, amount: bigint): Promise<TransactionInstruction> {
  const rewardVault = rewardVaultPda(authority);
  return builder()
    .methods.deposit(bn(amount))
    .accountsStrict({
      authority,
      config: configPda(),
      rewardVault,
      usdcMint: USDC_MINT,
      from: usdcAta(authority),
      vault: vaultTokenPda(rewardVault),
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .instruction();
}

/** Moves `amount` free USDC units from the sponsor's vault to the authority's USDC ATA. */
export function ixWithdraw(authority: PublicKey, amount: bigint): Promise<TransactionInstruction> {
  const rewardVault = rewardVaultPda(authority);
  return builder()
    .methods.withdraw(bn(amount))
    .accountsStrict({
      authority,
      config: configPda(),
      rewardVault,
      usdcMint: USDC_MINT,
      vault: vaultTokenPda(rewardVault),
      to: usdcAta(authority),
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .instruction();
}

export function ixRegisterParticipant(wallet: PublicKey): Promise<TransactionInstruction> {
  return builder()
    .methods.registerParticipant()
    .accountsStrict({
      wallet,
      participant: participantPda(wallet),
      systemProgram: SystemProgram.programId,
    })
    .instruction();
}

/**
 * Permissionless payout. `treasury` is `Config.treasury` (fetch
 * it once with `program.account.config.fetch(configPda())`); it cannot be derived.
 */
export function ixPayReward(
  payer: PublicKey,
  sponsor: PublicKey,
  participantWallet: PublicKey,
  reference: Uint8Array,
  treasury: PublicKey,
): Promise<TransactionInstruction> {
  const rewardVault = rewardVaultPda(sponsor);
  return builder()
    .methods.payReward()
    .accountsStrict({
      payer,
      config: configPda(),
      rewardVault,
      reward: rewardPda(rewardVault, reference),
      participantWallet,
      participant: participantPda(participantWallet),
      usdcMint: USDC_MINT,
      vault: vaultTokenPda(rewardVault),
      participantToken: usdcAta(participantWallet),
      treasury,
      tokenProgram: TOKEN_PROGRAM_ID,
      associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
      systemProgram: SystemProgram.programId,
    })
    .instruction();
}

/** Sponsor-signed: reserves `maxRewards` grossed-up rewards of `rewardUnits` for a study. */
export function ixCreateStudy(
  authority: PublicKey,
  studyId: Uint8Array,
  rewardUnits: bigint,
  maxRewards: number,
): Promise<TransactionInstruction> {
  const rewardVault = rewardVaultPda(authority);
  return builder()
    .methods.createStudy(Array.from(studyId), bn(rewardUnits), maxRewards)
    .accountsStrict({
      authority,
      config: configPda(),
      rewardVault,
      study: studyPda(rewardVault, studyId),
      systemProgram: SystemProgram.programId,
    })
    .instruction();
}

/**
 * Attestor-signed: allocates the study's fixed reward to `participantWallet`.
 * `rewardRef` must be sha256("research" || study address || wallet).
 */
export function ixAllocateReward(
  attestor: PublicKey,
  sponsor: PublicKey,
  studyId: Uint8Array,
  participantWallet: PublicKey,
  rewardRef: Uint8Array,
): Promise<TransactionInstruction> {
  const rewardVault = rewardVaultPda(sponsor);
  return builder()
    .methods.allocateReward(Array.from(rewardRef))
    .accountsStrict({
      attestor,
      config: configPda(),
      rewardVault,
      study: studyPda(rewardVault, studyId),
      participantWallet,
      participant: participantPda(participantWallet),
      reward: rewardPda(rewardVault, rewardRef),
      systemProgram: SystemProgram.programId,
    })
    .instruction();
}

/** Sponsor-signed: closes the study and returns its unallocated budget to the free balance. */
export function ixCloseStudy(authority: PublicKey, studyId: Uint8Array): Promise<TransactionInstruction> {
  const rewardVault = rewardVaultPda(authority);
  return builder()
    .methods.closeStudy()
    .accountsStrict({ authority, rewardVault, study: studyPda(rewardVault, studyId) })
    .instruction();
}
