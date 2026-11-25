/**
 * stdout carries the MCP JSON-RPC stream, so a stray `console.log` from a
 * dependency (web3.js logs socket-close errors with it) would corrupt it.
 * Route every console method that writes to stdout to stderr instead.
 */
export function routeConsoleToStderr(target: Console = console): void {
  const toStderr = (...args: unknown[]) => target.error(...args);
  target.log = toStderr;
  target.info = toStderr;
  target.debug = toStderr;
  target.dir = (item?: unknown) => target.error(item);
}
