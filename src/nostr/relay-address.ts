export const RELAY_ADDRESS_HELP = "Enter a valid WebSocket relay URL (wss:// or ws:// for a local relay).";

/** Bare public hosts default to wss; keep loopback relay shorthand usable. */
export function parseRelayAddress(input: string): string | undefined {
  const value = input.trim();
  if (!value || /[\s\x00-\x1f\x7f\\#]/u.test(value)) return;
  const explicit = /^[a-z][a-z\d+.-]*:\/\//i.test(value);
  if (explicit && !/^wss?:\/\/[^/]/i.test(value)) return;
  if (!explicit && value.startsWith("/")) return;
  try {
    const url = new URL(explicit ? value : `wss://${value}`);
    const authority = (explicit ? value.slice(value.indexOf("://") + 3) : value).split(/[/?]/, 1)[0];
    if (!url.hostname || authority.includes("@")) return;
    const host = url.hostname;
    if (!host.startsWith("[") && !host.replace(/\.$/, "").split(".").every((label) => /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(label))) return;
    if (!explicit && (host === "localhost" || host === "localhost." || host.startsWith("127.") || host === "[::1]")) url.protocol = "ws:";
    return url.pathname === "/" && !url.search ? url.origin : url.href;
  } catch {
    return undefined;
  }
}

export function normaliseRelay(input: string): string {
  const url = parseRelayAddress(input);
  if (!url) throw new Error(RELAY_ADDRESS_HELP);
  return url;
}
