/** Genesis hash of Solana devnet. */
export const DEVNET_GENESIS_HASH = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";

/** Throws a clear error when the URL is not a parseable http(s) URL. Returns the parsed URL. */
export function parseRpcUrl(url: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("SOLANA_RPC_URL is not a valid URL");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("SOLANA_RPC_URL must be an http(s) URL");
  }
  return parsed;
}

/** Throws unless the connected cluster's genesis hash is devnet's. Call before signing anything. */
export async function assertDevnet(connection: { getGenesisHash(): Promise<string> }): Promise<void> {
  const hash = await connection.getGenesisHash();
  if (hash !== DEVNET_GENESIS_HASH) {
    throw new Error(
      `Refusing to run: RPC is not devnet (genesis hash ${hash}, expected ${DEVNET_GENESIS_HASH})`,
    );
  }
}
