/* URL handling for the lab browser. Pure functions (unit tested). */

export type Parsed =
  | { kind: "lab"; host: string; path: string; href: string }
  | { kind: "magnet"; href: string }
  | { kind: "outside"; input: string; host: string }
  | { kind: "empty" };

const LAB_HOST = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*\.swaraj$/;
const LEGACY_SITES = new Set(["start.lab", "pigeon.lab", "keys.lab", "fastmirror.lab", "seedhaven.lab", "flock.lab"]);
const canonicalHost = (host: string) => LEGACY_SITES.has(host) ? `${host.slice(0, -4)}.swaraj` : host;

/**
 * Accepts what people type or what sites link to: "pigeon.swaraj", "pigeon.swaraj/download",
 * "http(s)://pigeon.swaraj/x?y", "/relative" (needs base), "magnet:?xt=...".
 */
export function parseUrl(input: string, base?: { host: string; path: string }): Parsed {
  const raw = input.trim();
  if (!raw) return { kind: "empty" };
  if (/^magnet:/i.test(raw)) return { kind: "magnet", href: raw };

  if (base && (raw.startsWith("/") || raw.startsWith("?") || raw.startsWith("#")) && !raw.startsWith("//")) {
    let path = raw;
    if (raw.startsWith("?")) path = base.path.split("?")[0] + raw;
    if (raw.startsWith("#")) path = base.path.split("#")[0] + raw;
    return lab(canonicalHost(base.host), path);
  }

  const noScheme = raw.replace(/^[a-z][a-z0-9+.-]*:\/\//i, "").replace(/^\/\//, "");
  const cut = noScheme.search(/[/?#]/);
  const hostPart = canonicalHost((cut === -1 ? noScheme : noScheme.slice(0, cut)).toLowerCase().replace(/:\d+$/, "").replace(/\.$/, ""));
  const rest = cut === -1 ? "/" : noScheme.slice(cut);
  if (LAB_HOST.test(hostPart)) return lab(hostPart, rest.startsWith("/") ? rest : "/" + rest);
  return { kind: "outside", input: raw, host: hostPart };
}

function lab(host: string, path: string): Parsed {
  const p = path || "/";
  return { kind: "lab", host, path: p, href: `http://${host}${p}` };
}

/** What the address bar shows: "pigeon.swaraj/download" (no scheme, no trailing slash on the root). */
export function displayUrl(href: string): string {
  const p = parseUrl(href);
  if (p.kind !== "lab") return href;
  return p.path === "/" ? p.host : p.host + p.path;
}

export const HOME = "http://start.swaraj/";
