import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// The escrow program's affiliate-named accounts and instructions are reached
// only through lib/escrow.ts, which maps them to research names.
const ESCROW_NAMES = [
  "agentPda",
  "commissionPda",
  "shopPda",
  "vaultPda",
  "ixCancel",
  "ixCreateShop",
  "ixDeposit",
  "ixLock",
  "ixRegisterAgent",
  "ixRelease",
  "ixWithdraw",
];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    ignores: ["lib/escrow.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@polliny/chain",
              importNames: ESCROW_NAMES,
              message: "Use the research names in lib/escrow.ts.",
            },
          ],
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
