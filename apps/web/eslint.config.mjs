import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Use the escrow adapter for reads and transactions in the app.
const ESCROW_NAMES = [
  "participantPda",
  "rewardPda",
  "rewardVaultPda",
  "studyPda",
  "vaultTokenPda",
  "ixAllocateReward",
  "ixCloseStudy",
  "ixCreateStudy",
  "ixDeposit",
  "ixRegisterParticipant",
  "ixPayReward",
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
              message: "Use lib/escrow.ts.",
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
