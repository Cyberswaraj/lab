# Cyberswaraj Lab: plan

A hands-on crypto lab that runs entirely in the browser at lab.cyberswaraj.org. It looks and works like a small
operating system: desktop, windows, apps, a browser with mock websites, profiles, and a lessons sidebar that walks
people through the workshop. First used at the Cyberswaraj workshop "Nostr, Cryptography Basics & How It Actually
Works" (Sunday 29 Nov 2026, 12:00-15:30 IST, luma.com/42jg53zj).

Everything is a mock except the cryptography: hashes, PGP keys, encryption, signatures and seed phrases are real
(computed in the browser), so what people see matches what `sha256sum` and `gpg` would give on their own machine.
No server, no network calls: a static site.

## The OS

- Desktop with app icons, a dock/taskbar and a top bar (current profile, clock, reset).
- Windows: open, focus, drag, resize, minimise, maximise, close. Several windows of one app where it makes sense.
- Lessons sidebar: docked on the right, collapsible to a thin tab, never a floating window. Lesson list, step
  content, tasks that tick themselves off when the user does the thing in the OS, quizzes, previous/next.
- Users, like a real OS: no built-in profiles. First start shows "Create your user" (name, username, optional
  password); after that a login screen lists the local users, with "Create another user". Each user has their own
  home folder, GPG keyring, mailbox and wallet. Switch user / log out from the top bar. Lessons that need two
  people (mail, restoring a wallet) ask the attendee to create a second user.
- Everything persists in the browser (IndexedDB); "Reset lab" in the top bar wipes it.

## Apps

| App | What it does |
|---|---|
| Files | File manager for the home folder: Downloads, Documents, Desktop. Open, rename, delete, new folder. |
| Text Editor | Create, edit and save `.txt` files. Opens any file as text (so `.gpg` files show as gibberish). |
| File Opener | Opens many formats with the right viewer: text, hex, images, `.torrent` (decoded, piece hashes, info hash), `.asc`/`.gpg`/`.sig` (armored text, packet summary), `.apk`/`.exe` (binary + mock installer), `SHA256SUMS`. |
| Terminal | Shell with `ls cd pwd cat echo > mkdir rm cp mv clear help whoami`, `sha256sum` (incl. `-c`), and `gpg` (generate, list, import/export, symmetric and public-key encrypt/decrypt, sign/verify, clearsign). |
| Browser | Address bar, back/forward, bookmarks, downloads list. Only opens the mock sites. |
| Torrents | Opens `.torrent` files and magnet links, downloads pieces from several peers, checks each piece's SHA-1 against the torrent, rejects bad pieces from malicious peers and re-downloads them. |
| Mail | Inbox/sent/compose per profile, delivered between profiles through a local mock server. "What the server sees" view. Encrypt to the recipient's key, sign, decrypt, verify. |
| Wallet | Bitcoin wallet (testnet-style, no network): create a 12-word seed, show the keys and addresses derived from it, restore the same seed on another profile and get the same addresses, sign a message. |
| Hash Lab | Toy hash visualiser (step by step) and SHA-256 visualiser (message schedule and 64 rounds). Also embedded in lessons. |

## Mock websites (only inside the lab browser)

| Host | Site |
|---|---|
| `start.lab` | Start page with the bookmarks. |
| `seedhaven.lab` | Torrent listing site: `.torrent` files and magnet links for free/public files. |
| `pigeon.lab` | "Pigeon Messenger" release page: `.apk` and `.exe`, `SHA256SUMS`, `SHA256SUMS.asc`, developer's public key. |
| `fastmirror.lab` | Third-party mirror of Pigeon whose files were tampered with (hash and signature checks fail). |
| `keys.lab` | Key server: look up and download public keys of the lab profiles and the Pigeon developer. |

## Lessons (the workshop flow)

1. **Welcome**: how the lab works, profiles, the sidebar.
2. **Hashing, a toy**: a tiny hash step by step. Same input, same output. Change one letter, different output.
   Collisions are easy with a toy.
3. **SHA-256**: the same idea with far more steps (message schedule, 64 rounds). Same input, same output, every
   time, on every computer. Avalanche effect.
4. **Torrents**: download a `.torrent` from SeedHaven, open it in File Opener to see the piece hashes, open it in
   Torrents, watch pieces arrive from many peers and bad pieces get thrown away. Then the same with a magnet link
   (only the info hash, the metadata itself is checked against it).
5. **Checking a download**: download from Pigeon's page, compare `sha256sum` with the published hash in the
   terminal. Then the tampered mirror: the hash doesn't match.
6. **Symmetric encryption**: write a `.txt` in the Text Editor, `gpg -c` it with a passphrase, open the `.gpg` in
   the editor (gibberish), decrypt it. Why one shared secret isn't enough to talk to strangers.
7. **Key pairs**: generate a GPG key pair, look at your own public and private key (the presenter shows theirs on the projector), export
   and publish the public key, import someone else's.
8. **Encrypted mail**: create a second user if you have only one. Mail the second user in plain text, see what the
   server sees. Then encrypt to the second user's public key, switch user, decrypt.
9. **Signatures**: sign a file, verify it, change one byte, verification fails. Then Pigeon again: verify
   `SHA256SUMS.asc` with the developer's key, then the hash of the `.apk`. The mirror's files fail.
10. **Seed words**: create a wallet, 12 words, the keys and addresses they produce. Restore on your second user: same keys. Sign
    a message with the wallet key. The 12 words are the private key in a human form.
11. **Towards Nostr**: your key pair is your identity; npub/nsec are just encodings of the same kind of keys. The
    rest of the workshop uses real Nostr clients.

## Out of scope for the first version

Real network access, real Nostr inside the lab (done live with real clients), mobile layout (laptops only;
small screens get a notice), translations.
