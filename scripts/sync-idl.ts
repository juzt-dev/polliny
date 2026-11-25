/**
 * Copies the generated IDL and types from `anchor build` into @polliny/chain,
 * unmodified. Run after any program change: pnpm build:program && pnpm sync:idl
 */
import { copyFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const files: [string, string][] = [
  ["target/idl/polliny.json", "packages/chain/src/idl/polliny.json"],
  ["target/types/polliny.ts", "packages/chain/src/idl/polliny.ts"],
];

for (const [from, to] of files) {
  const src = resolve(root, from);
  if (!existsSync(src)) throw new Error(`${from} not found; run \`pnpm build:program\` first`);
  copyFileSync(src, resolve(root, to));
  console.log(`${from} -> ${to}`);
}
