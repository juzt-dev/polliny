/**
 * One-time devnet setup after `anchor deploy`: creates the program Config.
 *
 * Env:
 *   SOLANA_RPC_URL     devnet RPC URL (verified by genesis hash before anything is signed)
 *   DEPLOYER_KEYPAIR   path to the keypair that deployed the program (upgrade authority = admin)
 *   ATTESTOR_PUBKEY    public key of the backend verifier that allocates research rewards
 *
 * Fee is 200 bps; the treasury is the deployer's USDC ATA (created if missing).
 * Run: pnpm init:devnet
 */
import { createAssociatedTokenAccountIdempotentInstruction, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { PROGRAM_ID, USDC_MINT, configPda, getProgram, ixInitConfig } from "@polliny/chain";
import { AnchorProvider, Wallet } from "@anchor-lang/core";
import { devnetConnection, loadKeypair, parsePubkey, send } from "./common";

const FEE_BPS = 200;

async function main() {
  const connection = await devnetConnection();
  const deployer = loadKeypair("DEPLOYER_KEYPAIR");
  const attestor = parsePubkey("ATTESTOR_PUBKEY");

  const programInfo = await connection.getAccountInfo(PROGRAM_ID);
  if (!programInfo?.executable) {
    throw new Error(`Program ${PROGRAM_ID.toBase58()} is not deployed on this cluster; run anchor deploy first`);
  }

  const provider = new AnchorProvider(connection, new Wallet(deployer), { commitment: "confirmed" });
  const program = getProgram(provider);
  const existing = await program.account.config.fetchNullable(configPda());
  if (existing) {
    console.log("Config already initialized:");
    console.log(`  admin     ${existing.admin.toBase58()}`);
    console.log(`  attestor  ${existing.attestor.toBase58()}`);
    console.log(`  fee_bps   ${existing.feeBps}`);
    console.log(`  treasury  ${existing.treasury.toBase58()}`);
    return;
  }

  const treasury = getAssociatedTokenAddressSync(USDC_MINT, deployer.publicKey);
  console.log(`admin/treasury owner: ${deployer.publicKey.toBase58()}`);
  console.log(`treasury (USDC ATA):  ${treasury.toBase58()}`);
  console.log(`attestor:             ${attestor.toBase58()}`);

  // The idempotent create is a no-op when the ATA already exists.
  await send(
    connection,
    "init_config",
    [
      createAssociatedTokenAccountIdempotentInstruction(deployer.publicKey, treasury, deployer.publicKey, USDC_MINT),
      await ixInitConfig(deployer.publicKey, attestor, FEE_BPS, treasury),
    ],
    [deployer],
  );

  const config = await program.account.config.fetch(configPda());
  console.log(`Config ${configPda().toBase58()} initialized (fee_bps=${config.feeBps})`);
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
