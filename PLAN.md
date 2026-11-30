# Cyberswaraj Lab: plan

A hands-on crypto lab that runs entirely in the browser at lab.cyberswaraj.org. It looks and works like a small
operating system: desktop, windows, apps, a browser with mock websites, profiles, and a Lessons app that walks
people through the workshop. First used at the Cyberswaraj workshop "Nostr, Cryptography Basics & How It Actually
Works" (Sunday 29 Nov 2026, 12:00-15:30 IST, luma.com/42jg53zj).

Everything is a mock except the cryptography: hashes, PGP keys, encryption, signatures and seed phrases are real
(computed in the browser), so what people see matches what `sha256sum` and `gpg` would give on their own machine.
No server: a static site. Cryptography 101 stays offline. Nostr 101 can use simulated relays; connecting to a real
relay is opt-in (see "Nostr 101" below).

## The OS

- Desktop with app icons, a dock/taskbar and a top bar (current profile, clock, reset).
- Windows: open, focus, drag, resize, minimise, maximise, close. Several windows of one app where it makes sense.
- Lessons is a normal window that opens on the right. Choose a course, then follow the steps, tasks, and quizzes.
  The desktop and dock show the tools the current lesson needs. Free Play brings back the full desktop; neither
  switching lessons nor closing the Lessons window clears drafts or lesson progress.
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
| `start.swaraj` | Start page with the bookmarks. |
| `seedhaven.swaraj` | Torrent listing site: `.torrent` files and magnet links for free/public files. |
| `pigeon.swaraj` | "Pigeon Messenger" release page: `.apk` and `.exe`, `SHA256SUMS`, `SHA256SUMS.asc`, developer's public key. |
| `fastmirror.swaraj` | Third-party mirror of Pigeon whose files were tampered with (hash and signature checks fail). |
| `keys.swaraj` | Key server: look up and download public keys of the lab profiles and the Pigeon developer. |
| `flock.swaraj` | Web Nostr client; uses the same identity and relay list as the desktop and CLI clients. |
| `askdoc.swaraj`, `gamezone.swaraj` | Ad-funded health Q&A and game news; every article loads the AdNet tracker (Privacy 101). |
| `bazaar.swaraj` | Shop that prices a game from the visitor's AdNet profile, with a "Lab X-ray" of the rule. |
| `adnet.swaraj` | The ad network's "your ad profile" page: interests, pain points, habits, and profiles kept after cookies are cleared. |

Local mail uses `username@mail.swaraj`. The `.swaraj` sites, mail and tracker are simulated, not public services.

## Courses

The Lessons app groups lessons into courses (`src/os/courses.ts`), in this order: **Privacy 101** (the first course),
**Cryptography 101** (lessons 1-11 below), Nostr 101, FOSS 101, Bitcoin 101, Tor & Web Privacy, and Mesh &
Off-grid Messaging. Lessons without a `course` belong to Cryptography 101. The same OS, apps and users serve all of them.

## Lessons: Cryptography 101

1. **Welcome**: how the lab works, profiles, the Lessons app.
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

## Nostr 101

Real Nostr signing and protocol inside the OS. Use a lab-hosted `.swaraj` relay for the exercises, or opt in to a
real relay by adding its WebSocket URL. There are no public defaults. The point: one identity (key pair) and one set
of data, shown differently by different apps (native app, web app, command line), with the protocol visible underneath.

Every lab user has one Nostr identity and one relay list, shared by all clients (`src/nostr/identity.ts`):
created fresh, imported from an nsec, or derived from the wallet's 12 words (NIP-06, links back to lesson 10).

| Client | Kind | What it shows |
|---|---|---|
| Chirp | native app | Twitter-like: home feed of people you follow, global feed of your relays, profiles, post, reply, like, repost, follow. Advanced mode: the filters it sends, each note's raw JSON with id/signature check, live relay messages. |
| flock.swaraj | web app (in the lab browser) | The same people and notes laid out differently (profile pages and threads, its own look). Advanced mode like Chirp. |
| Relay Inspector | developer app | Pick relays, build a filter (kinds, authors, tags, since/until, limit) or write it as JSON, watch REQ/EVENT/EOSE/CLOSE/OK frames, check any event's id and signature, sign and send a raw event. |
| `nostr` | terminal command | nak-style: `nostr whoami`, `nostr req -k 1 -a <npub> -l 5`, `nostr post "hi"`, `nostr profile <npub>`, `nostr relays`, prints JSON. |

Lessons (course `nostr-101`):

1. **Your Nostr identity**: create or import a key pair (or derive it from your seed words); npub vs nsec.
2. **Relays**: what a relay is; your relay list; connect to a lab-hosted relay (or a real relay you choose).
3. **Profile and first note in Chirp**: set a name and bio (kind 0), post a note (kind 1); it is on the relays.
4. **Same data, another client**: open flock.swaraj in the browser; your profile and notes are already there.
5. **Under the hood**: advanced mode; the event JSON; recompute the id (SHA-256), verify the signature.
6. **Filters**: what clients ask relays for; build filters in the Relay Inspector; REQ, EVENT, EOSE.
7. **From the command line**: the same data with `nostr req`, posting with `nostr post`.
8. **Follows and many relays**: follow people (kind 3) in one client and see it in the others; people on other
   relays; why the follow list lives with you, not with an app.

## Privacy 101

Course `privacy-101`, the first course in the Lessons app, adapted from the Cyberswaraj Privacy 101 talk (content only; the lab keeps its own design).
Tracking and phones are simulated; photo metadata is real EXIF in a real JPEG.

1. **Why privacy matters**: money, ownership, your mind, power; sourced news examples; quiz.
2. **What a tracker learns**: read askdoc/gamezone articles, then see the AdNet profile (interests, pain points, habits).
3. **Same game, different price**: bazaar.swaraj marks the price up from the profile; the browser's shield blocks
   the tracker and clears cookies; AdNet still keeps the old profile.
4. **Harden and switch** (Phone app): WhatsApp encrypted backup, Lockdown mode, Instagram app -> website, install
   Signal/Proton Mail/Brave/FUTO Keyboard, Private DNS -> NextDNS; expert setups and resources.
5. **Protest-ready phone and photos**: biometrics off, 2G off, airplane mode; send a photo from the phone's Gallery
   to ~/Pictures, read its GPS/camera/owner in File Opener, save and verify a copy without metadata.
6. **Your threat model**: privacy fatigue; tick what to protect and from whom, save ~/Documents/threat-model.txt.

The Phone app emits `phone:state` (full state) on open and on every change, so tasks check the result, including
settings changed before the step opened.

## Out of scope for the first version

Mobile layout (laptops only; small screens get a notice), translations, encrypted DMs, zaps.
