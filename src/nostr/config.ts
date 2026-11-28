/**
 * Relays every new lab user starts with. For the workshop these are the temporary Cyberswaraj relays;
 * anyone can change their own list in any client (it is shared by all clients of that user).
 * TODO: replace the placeholders once the subdomains are decided.
 */
export const DEFAULT_RELAYS: string[] = [
  "wss://abc.relay.cyberswaraj.org",
  "wss://xyz.relay.cyberswaraj.org",
];

/** Suggested when adding a relay (not used unless the user adds them). */
export const SUGGESTED_RELAYS: string[] = [
  "wss://relay.damus.io",
  "wss://nos.lol",
  "wss://relay.primal.net",
  "wss://relay.nostr.band",
];
