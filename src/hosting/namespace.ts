/** Names reserved for lab-only routing, including a DNS root dot. */
export function isLabHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  return host === "swaraj" || host.endsWith(".swaraj");
}

/** Prevent native navigation and media loads for lab-only URLs. */
export function isLabUrl(value?: string): boolean {
  const url = value?.trim();
  if (!url) return false;
  try {
    return isLabHost(new URL(/^[\\/]{2}/.test(url) ? `https:${url}` : url).hostname);
  } catch {
    return false;
  }
}
