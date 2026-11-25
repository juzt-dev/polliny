/**
 * Creates the demo shop (commission 15%, hold 120 s) if missing and funds its vault.
 *
 * Env:
 *   SOLANA_RPC_URL   devnet RPC URL (verified by genesis hash before anything is signed)
 *   SHOP_KEYPAIR     path to the shop authority keypair (needs devnet SOL and devnet USDC)
 *   DEPOSIT_USDC     USDC to deposit, decimal string (default "20")
 *
 * Run: pnpm seed:demo-shop
 */
import { AnchorProvider, Wallet } from "@anchor-lang/core";
import { getAccount, getAssociatedTokenAddressSync } from "@solana/spl-token";
import {
  USDC_MINT,
  configPda,
  fromUnits,
  getProgram,
  ixCreateShop,
  ixDeposit,
  shopPda,
  toUnits,
} from "@polliny/chain";
import { devnetConnection, loadKeypair, send } from "./common";

const COMMISSION_BPS = 1500;
const HOLD_SECONDS = 120;

async function main() {
  const connection = await devnetConnection();
  const authority = loadKeypair("SHOP_KEYPAIR");
  const deposit = toUnits(process.env.DEPOSIT_USDC?.trim() || "20");

  const provider = new AnchorProvider(connection, new Wallet(authority), { commitment: "confirmed" });
  const program = getProgram(provider);

  if (!(await program.account.config.fetchNullable(configPda()))) {
    throw new Error("Config is not initialized; run `pnpm init:devnet` first");
  }

  const shop = shopPda(authority.publicKey);
  console.log(`shop authority: ${authority.publicKey.toBase58()}`);
  console.log(`shop PDA:       ${shop.toBase58()}`);

  if (await program.account.shop.fetchNullable(shop)) {
    console.log("Shop already exists; skipping create_shop");
  } else {
    await send(connection, "create_shop", [await ixCreateShop(authority.publicKey, COMMISSION_BPS, HOLD_SECONDS)], [authority]);
  }

  if (deposit > 0n) {
    const ata = getAssociatedTokenAddressSync(USDC_MINT, authority.publicKey);
    const balance = await getAccount(connection, ata).then(
      (account) => account.amount,
      () => 0n,
    );
    if (balance < deposit) {
      throw new Error(
        `USDC ATA ${ata.toBase58()} holds ${fromUnits(balance)} USDC, need ${fromUnits(deposit)}. ` +
          "Fund it with devnet USDC (https://faucet.circle.com) and rerun.",
      );
    }
    await send(connection, `deposit ${fromUnits(deposit)} USDC`, [await ixDeposit(authority.publicKey, deposit)], [authority]);
  }

  const state = await program.account.shop.fetch(shop);
  console.log(
    `free_balance=${fromUnits(BigInt(state.freeBalance.toString()))} USDC, ` +
      `commission_bps=${state.commissionBps}, hold_seconds=${state.holdSeconds.toString()}`,
  );
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
