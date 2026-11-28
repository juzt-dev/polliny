/**
 * Close studies on devnet and return their unallocated budget to the
 * sponsor's vault (free balance). Rewards allocated before the close still
 * pay out. Already closed or missing studies are skipped.
 *
 * Run from apps/web:
 *   node --import tsx scripts/close-study.ts <campaignId> [<campaignId> ...]
 * Env:
 *   SOLANA_RPC_URL    devnet RPC (default https://api.devnet.solana.com)
 *   SPONSOR_KEYPAIR   keypair file of the sponsor that reserved the studies
 */
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { Program } from "@anchor-lang/core";
import { Connection, Keypair, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { type Polliny, assertDevnet, explorerTx, fromUnits } from "@polliny/chain";
import idl from "@polliny/chain/idl";
import { closeStudyIx, readStudy, readVault, studyAddress } from "../lib/escrow";

async function main() {
  const campaignIds = process.argv.slice(2);
  if (campaignIds.length === 0) throw new Error("usage: close-study.ts <campaignId> [<campaignId> ...]");
  const keypairPath = process.env.SPONSOR_KEYPAIR?.trim().replace(/^~\//, `${homedir()}/`);
  if (!keypairPath) throw new Error("Missing env var SPONSOR_KEYPAIR");
  const sponsor = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(keypairPath, "utf8")) as number[]));

  const connection = new Connection(process.env.SOLANA_RPC_URL?.trim() || "https://api.devnet.solana.com", "confirmed");
  await assertDevnet(connection);
  const program = new Program<Polliny>(idl as Polliny, { connection });
  const vaultFree = async () => (await readVault(program, sponsor.publicKey))?.freeUnits ?? "0";

  console.log(`sponsor ${sponsor.publicKey.toBase58()}, vault free ${fromUnits(BigInt(await vaultFree()))} USDC`);
  for (const campaignId of campaignIds) {
    const study = await readStudy(program, sponsor.publicKey, campaignId);
    const address = studyAddress(sponsor.publicKey, campaignId).toBase58();
    if (!study) {
      console.log(`${campaignId}: no study account (${address}), skipped`);
      continue;
    }
    if (study.closed) {
      console.log(`${campaignId}: already closed, skipped`);
      continue;
    }
    const tx = new Transaction().add(await closeStudyIx(sponsor.publicKey, campaignId));
    const sig = await sendAndConfirmTransaction(connection, tx, [sponsor], { commitment: "confirmed" });
    console.log(
      `${campaignId}: closed ${address}, returned ${fromUnits(BigInt(study.reservedUnits))} USDC ` +
        `(${study.rewardsAllocated}/${study.maxRewards} rewards allocated)\n  ${explorerTx(sig)}`,
    );
  }
  console.log(`vault free ${fromUnits(BigInt(await vaultFree()))} USDC`);
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
