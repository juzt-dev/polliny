import { PublicKey } from "@solana/web3.js";
import { BPF_UPGRADEABLE_LOADER_ID, PROGRAM_ID } from "./constants";

const utf8 = (s: string) => new TextEncoder().encode(s);

function find(seeds: (Uint8Array | Buffer)[]): PublicKey {
  return PublicKey.findProgramAddressSync(seeds, PROGRAM_ID)[0];
}

export function configPda(): PublicKey {
  return find([utf8("config")]);
}

// Keep the deployed seed bytes so the account addresses do not change.
export function rewardVaultPda(authority: PublicKey): PublicKey {
  return find([utf8("shop"), authority.toBytes()]);
}

export function vaultTokenPda(rewardVault: PublicKey): PublicKey {
  return find([utf8("vault"), rewardVault.toBytes()]);
}

export function participantPda(wallet: PublicKey): PublicKey {
  return find([utf8("agent"), wallet.toBytes()]);
}

export function rewardPda(rewardVault: PublicKey, reference: Uint8Array): PublicKey {
  if (reference.length !== 32) throw new Error("reference must be 32 bytes");
  return find([utf8("commission"), rewardVault.toBytes(), reference]);
}

export function studyPda(rewardVault: PublicKey, studyId: Uint8Array): PublicKey {
  if (studyId.length !== 16) throw new Error("studyId must be 16 bytes");
  return find([utf8("study"), rewardVault.toBytes(), studyId]);
}

/** The program's ProgramData account (holds the upgrade authority); needed by init_config. */
export function programDataPda(): PublicKey {
  return PublicKey.findProgramAddressSync([PROGRAM_ID.toBytes()], BPF_UPGRADEABLE_LOADER_ID)[0];
}
