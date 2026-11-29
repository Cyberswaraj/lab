export const MAIL_DOMAIN = "mail.swaraj";
export const labMailAddress = (username: string) => `${username}@${MAIL_DOMAIN}`;

/** Keep the old exact domain as an alias, not a rewrite of mail bodies or signed key IDs. */
export function canonicalMailAddress(address: string): string {
  return address.trim().toLowerCase().replace(/^([^@\s<>]+)@swaraj\.lab$/, (_, local: string) => labMailAddress(local));
}

/** Allow a full lab address to find an old signed OpenPGP user ID (and vice versa). */
export function matchesLabMailUserId(uid: string, query: string): boolean {
  const address = canonicalMailAddress(query);
  return /^[^@\s<>]+@mail\.swaraj$/.test(address)
    && address === canonicalMailAddress(/<([^>]+)>/.exec(uid)?.[1] ?? uid);
}
