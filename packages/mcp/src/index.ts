#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { Connection } from "@solana/web3.js";
import { createApi } from "./api";
import { createChainClient } from "./chain";
import { USAGE, parseConfig, rpcHost } from "./config";
import { routeConsoleToStderr } from "./stdio";
import { createServer, createTools } from "./tools";
import { createWallet, loadKeypair } from "./wallet";

async function main(): Promise<void> {
  // stdout carries the MCP protocol; every log goes to stderr.
  routeConsoleToStderr();

  const argv = process.argv.slice(2);
  if (argv.includes("--help") || argv.includes("-h")) {
    console.error(USAGE);
    return;
  }

  let config;
  try {
    config = parseConfig(argv, process.env);
  } catch (err) {
    console.error(`polliny-mcp: ${(err as Error).message}\n\n${USAGE}`);
    process.exit(2);
  }

  const keypair = loadKeypair(config.keypairPath);
  const connection = new Connection(config.rpcUrl, "confirmed");
  const tools = createTools({
    api: createApi(config.apiUrl),
    chain: createChainClient(connection, keypair),
    wallet: createWallet(keypair),
  });

  await createServer(tools).connect(new StdioServerTransport());
  // Host only: a keyed RPC URL must not reach the MCP log.
  console.error(
    `polliny-mcp: wallet ${keypair.publicKey.toBase58()} | api ${config.apiUrl} | rpc ${rpcHost(config.rpcUrl)} (devnet only)`,
  );
}

main().catch((err: unknown) => {
  console.error(`polliny-mcp: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
