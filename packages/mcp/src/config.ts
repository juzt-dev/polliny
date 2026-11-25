import { parseArgs } from "node:util";
import { parseRpcUrl } from "@polliny/chain";

export const DEFAULT_API_URL = "https://polliny.xyz";
export const DEFAULT_RPC_URL = "https://api.devnet.solana.com";

export type Config = {
  keypairPath: string;
  apiUrl: string;
  rpcUrl: string;
};

export const USAGE = `Usage: polliny-mcp --keypair <path> [--api <url>] [--rpc <devnet rpc url>]

  --keypair  Solana keypair JSON file for the agent wallet (env POLLINY_KEYPAIR)
  --api      Polliny API base URL (env POLLINY_API_URL, default ${DEFAULT_API_URL})
  --rpc      Solana devnet RPC URL (env SOLANA_RPC_URL, default ${DEFAULT_RPC_URL})

Devnet only: the server refuses to send transactions to any other cluster.`;

function parseApiUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Polliny API URL is not a valid URL");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Polliny API URL must be an http(s) URL");
  }
  return url.toString().replace(/\/+$/, "");
}

/**
 * The RPC URL's host only, for logs: keyed RPC URLs carry the key in the
 * query (`?api-key=`) or the path, and the MCP log may be shown on screen.
 */
export function rpcHost(rpcUrl: string): string {
  return new URL(rpcUrl).host;
}

/** Flags win over env vars, which win over the defaults. */
export function parseConfig(argv: string[], env: Record<string, string | undefined>): Config {
  const { values } = parseArgs({
    args: argv,
    options: {
      keypair: { type: "string" },
      api: { type: "string" },
      rpc: { type: "string" },
    },
    strict: true,
  });

  const keypairPath = values.keypair ?? env.POLLINY_KEYPAIR;
  if (!keypairPath) throw new Error("Missing --keypair <path> (or env POLLINY_KEYPAIR)");

  const rpcUrl = values.rpc ?? env.SOLANA_RPC_URL ?? DEFAULT_RPC_URL;
  parseRpcUrl(rpcUrl);

  return {
    keypairPath,
    apiUrl: parseApiUrl(values.api ?? env.POLLINY_API_URL ?? DEFAULT_API_URL),
    rpcUrl,
  };
}
