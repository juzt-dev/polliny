#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { Connection } from "@solana/web3.js";
import { createApi } from "./api";
import { createChainClient } from "./chain";
import { USAGE, parseConfig } from "./config";
import { createServer, createTools } from "./tools";
import { createWallet, loadKeypair } from "./wallet";

async function main(): Promise<void> {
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

  // stdout carries the MCP protocol; logs go to stderr.
  await createServer(tools).connect(new StdioServerTransport());
  console.error(
    `polliny-mcp: wallet ${keypair.publicKey.toBase58()} | api ${config.apiUrl} | rpc ${config.rpcUrl} (devnet only)`,
  );
}

main().catch((err: unknown) => {
  console.error(`polliny-mcp: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
