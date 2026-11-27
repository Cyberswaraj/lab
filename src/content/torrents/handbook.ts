import type { TorrentFileInput } from "../../crypto/torrent";
import { prng } from "./prng";

/*
 * "Freedom Tech Handbook": a small folder of markdown chapters and SVG illustrations, written for the lab and
 * released CC0. Generated in code (no randomness that isn't seeded), so its .torrent is identical everywhere.
 */

const enc = new TextEncoder();

const chapters: [string, string][] = [
  [
    "README.md",
    `# Freedom Tech Handbook

A short field guide to the tools that let people talk, share and pay without asking permission.
Written for the Cyberswaraj Lab. Public domain (CC0): copy it, translate it, seed it.

## Contents

1. Why freedom tech
2. Hashes: fingerprints for data
3. Sharing without a central server
4. Keys and signatures
5. Seed words and money you hold yourself
6. Habits that keep you safe

Each chapter takes about five minutes to read.
`,
  ],
  [
    "01-why-freedom-tech.md",
    `# 1. Why freedom tech

Most of what we do online passes through a few large companies. They can read it, change it, sell it or
switch it off. Usually they don't. Sometimes they do: an account gets locked, a payment gets frozen, a post
quietly disappears.

Freedom tech is the family of tools built so that nobody in the middle has that power. It rests on a few
plain ideas:

- **Check, don't trust.** If you can verify something yourself, you don't need to trust whoever handed it to you.
- **Many small servers beat one big one.** Spread the work across many machines and no single one can stop it.
- **Your keys, your stuff.** Whoever holds the secret key is in control. Make sure that is you.

None of this is magic. It is maths that runs on any laptop, including yours, right now.
`,
  ],
  [
    "02-hashes.md",
    `# 2. Hashes: fingerprints for data

A hash function turns any data, a word or a whole film, into a short fixed-size string of characters.

    sha256("hello") = 2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824

Three properties make it useful:

1. **Same input, same output.** On every computer, every time.
2. **Tiny change, totally different output.** Change one letter and the hash looks unrelated.
3. **One way.** From the hash you cannot work back to the data, and you cannot find other data with the same hash.

So a hash works like a fingerprint. If someone gives you a file and you already know its fingerprint from a
source you trust, you can check the file yourself. If even one byte was changed, the fingerprint won't match.
`,
  ],
  [
    "03-sharing-without-a-server.md",
    `# 3. Sharing without a central server

A popular file on one server needs a very big server. BitTorrent turns that around: everyone who downloads a
file also uploads the parts they already have. The more people want it, the faster it gets.

The file is cut into equal **pieces**. The small \`.torrent\` file lists the hash of every piece. Your client asks
many strangers (peers) for pieces at the same time, then hashes each piece it receives:

- the hash matches the list: keep it, and offer it to others;
- the hash doesn't match: throw it away, ask someone else, and stop trusting that peer.

You never have to trust a single peer. You only trust the list of hashes. And the list itself has a fingerprint
too, the **info hash**: SHA-1 of the part of the \`.torrent\` that describes the files. A **magnet link** carries
only that info hash. Your client fetches the rest from peers and checks it against the info hash before using it.
`,
  ],
  [
    "04-keys-and-signatures.md",
    `# 4. Keys and signatures

Public-key cryptography gives everyone a pair of keys:

- a **private key** that never leaves your device;
- a **public key** you can hand to anyone.

Anything encrypted to your public key can only be opened with your private key. Anything you sign with your
private key can be checked by anyone holding your public key. A valid signature proves two things: the message
came from the key holder, and it wasn't changed afterwards.

This is how software projects prove a download is really theirs, how people email each other privately, and how
social networks like Nostr work without accounts on anyone's server: your key pair *is* your identity.
`,
  ],
  [
    "05-seed-words.md",
    `# 5. Seed words and money you hold yourself

A Bitcoin wallet is, underneath, a private key. Long random numbers are hard for people to write down, so
wallets show them as 12 or 24 ordinary words, the **seed phrase**.

The same words always produce the same keys and addresses, on any wallet app that follows the standard. Lose
your phone, type the words into a new one, and everything is back.

Which also means: anyone who sees your words owns your money. Write them on paper. Never type them into a
website, never send them in a message, never photograph them.
`,
  ],
  [
    "06-habits.md",
    `# 6. Habits that keep you safe

- Download software from the developer, and check the hash or signature they publish.
- Treat mirrors and "fast download" sites as strangers: verify before you run anything.
- A file called \`movie.mp4.exe\` is not a movie.
- Keep private keys and seed words offline and to yourself.
- Prefer tools that let you verify over tools that ask you to trust.
- Teach one friend what you learnt today.
`,
  ],
];

/** Abstract "ember" illustration: deterministic for a seed. */
function emberSvg(seed: number, title: string, rings: number): string {
  const r = prng(seed);
  const parts: string[] = [];
  for (let i = 0; i < rings; i++) {
    const cx = (r() * 800).toFixed(1);
    const cy = (r() * 500).toFixed(1);
    const rad = (6 + r() * 120).toFixed(1);
    const colour = ["#e6391a", "#ffb347", "#c22e12", "#f4e6c8", "#7fc8a9"][Math.floor(r() * 5)];
    const op = (0.08 + r() * 0.5).toFixed(2);
    parts.push(`  <circle cx="${cx}" cy="${cy}" r="${rad}" fill="none" stroke="${colour}" stroke-width="${(1 + r() * 4).toFixed(1)}" opacity="${op}"/>`);
  }
  for (let i = 0; i < rings / 2; i++) {
    const x1 = (r() * 800).toFixed(1);
    const y1 = (r() * 500).toFixed(1);
    const x2 = (r() * 800).toFixed(1);
    const y2 = (r() * 500).toFixed(1);
    parts.push(`  <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#ffb347" stroke-width="0.8" opacity="0.25"/>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500" width="800" height="500">
  <title>${title}</title>
  <rect width="800" height="500" fill="#0f0706"/>
${parts.join("\n")}
  <text x="40" y="460" fill="#f4e6c8" font-family="Space Grotesk, sans-serif" font-size="28" font-weight="700">${title}</text>
</svg>
`;
}

export function handbookFiles(): TorrentFileInput[] {
  return [
    ...chapters.map(([name, body]) => ({ path: [name], data: enc.encode(body) })),
    { path: ["illustrations", "network.svg"], data: enc.encode(emberSvg(11, "Many peers, no centre", 220)) },
    { path: ["illustrations", "fingerprint.svg"], data: enc.encode(emberSvg(23, "A fingerprint for data", 180)) },
    { path: ["illustrations", "keys.svg"], data: enc.encode(emberSvg(37, "Your keys, your stuff", 160)) },
  ];
}
