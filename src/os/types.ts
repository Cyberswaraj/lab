import type { ComponentType, ReactNode } from "react";

/* ------------------------------------------------------------------ */
/* Profiles                                                            */
/* ------------------------------------------------------------------ */

/** Username of a local user: lowercase [a-z0-9-], e.g. "alice". Users are created in the lab, never hardcoded. */
export type ProfileId = string;

export interface Profile {
  id: ProfileId;
  name: string; // display name, "Alice"
  email: string; // `${id}@mail.swaraj`
  colour: string; // avatar colour
}

/* ------------------------------------------------------------------ */
/* Virtual file system                                                 */
/* ------------------------------------------------------------------ */

/** Absolute POSIX-style path, e.g. "/home/alice/Downloads/file.txt". "~" is expanded by callers via fs.resolve. */
export type Path = string;

export interface FileEntry {
  kind: "file";
  path: Path;
  name: string;
  data: Uint8Array;
  mtime: number;
}

export interface DirEntry {
  kind: "dir";
  path: Path;
  name: string;
  mtime: number;
}

export type Entry = FileEntry | DirEntry;

export interface Vfs {
  /** Resolve "~", ".", ".." and relative paths against cwd (default: the current profile's home). */
  resolve(path: string, cwd?: Path): Path;
  home(profile?: ProfileId): Path;
  exists(path: Path): boolean;
  stat(path: Path): Entry | undefined;
  list(dir: Path): Entry[];
  read(path: Path): Uint8Array; // throws if missing or a dir
  readText(path: Path): string;
  write(path: Path, data: Uint8Array | string): void; // creates parent dirs; emits fs:written
  mkdir(path: Path): void; // recursive
  remove(path: Path): void; // recursive for dirs; emits fs:removed
  rename(from: Path, to: Path): void;
  /** Pick a free name in dir: "file.txt", "file (1).txt", ... */
  uniqueName(dir: Path, name: string): Path;
}

/* ------------------------------------------------------------------ */
/* Events: everything interesting the user does goes through the bus. */
/* Lessons tick tasks off by watching these.                           */
/* ------------------------------------------------------------------ */

export type OsEvent =
  | { type: "app:opened"; app: string; args?: AppArgs }
  | { type: "profile:switched"; profile: ProfileId } // emitted on every login
  | { type: "user:created"; profile: string }
  | { type: "user:login"; profile: string }
  | { type: "fs:written"; path: Path; profile: ProfileId }
  | { type: "fs:removed"; path: Path; profile: ProfileId }
  | { type: "file:opened"; path: Path; app: string }
  | { type: "browser:navigated"; url: string }
  | { type: "download:completed"; url: string; path: Path }
  | { type: "torrent:added"; infoHash: string; source: "file" | "magnet" }
  | { type: "torrent:metadata"; infoHash: string; verified: boolean }
  | { type: "torrent:piece"; infoHash: string; index: number; peer: string; ok: boolean }
  | { type: "torrent:completed"; infoHash: string; path: Path }
  | { type: "terminal:command"; line: string; cmd: string; args: string[]; exitCode: number; output: string }
  | { type: "hash:computed"; algorithm: "toy" | "sha256" | "sha1"; input: string; digest: string; via: string }
  | { type: "gpg:keygen"; fingerprint: string; userId: string }
  | { type: "gpg:imported"; fingerprint: string; userId: string }
  | { type: "gpg:exported"; fingerprint: string; secret: boolean }
  | { type: "gpg:encrypted"; mode: "symmetric" | "public"; path?: Path; recipients?: string[] }
  | { type: "gpg:decrypted"; mode: "symmetric" | "public"; path?: Path; ok: boolean }
  | { type: "gpg:signed"; path?: Path; detached: boolean }
  | {
      type: "gpg:verified";
      path?: Path;
      ok: boolean;
      signer?: string;
      signerFingerprint?: string;
      detached?: { data: Uint8Array; signature: Uint8Array; signaturePath?: Path };
    }
  | { type: "wallet:created"; fingerprint: string }
  | { type: "wallet:restored"; fingerprint: string }
  | { type: "wallet:signed"; address: string }
  | { type: "lesson:step"; lesson: string; step: number }
  /* Nostr (course nostr-101). `client` is who did it: "chirp", "flock.swaraj", "inspector" or "cli". */
  | { type: "nostr:identity"; npub: string; source: "generated" | "imported" | "seed" }
  | { type: "nostr:relays"; relays: string[]; added: string[] } // the user's relay list changed
  | { type: "nostr:published"; client: string; kind: number; id: string; pubkey: string; relays: string[]; accepted: number; acceptedRelays: string[] }
  | { type: "nostr:note-action"; client: string; action: "post" | "reply" | "like"; pubkey: string; targetPubkey?: string } // acknowledged by a relay
  | { type: "nostr:tamper-rejected"; pubkey: string }
  | { type: "nostr:subscribed"; client: string; filters: NostrFilter[]; relays: string[] }
  /** A client showed something: a feed, a profile (`pubkey`), a note, or raw JSON. `mine` = the user's own pubkey. */
  | { type: "nostr:viewed"; client: string; what: "feed" | "profile" | "note" | "json" | "follows"; pubkey?: string; mine: boolean }
  | { type: "nostr:advanced"; client: string; on: boolean } // advanced (under-the-hood) mode toggled
  | { type: "nostr:followed"; client: string; pubkey: string; follow: boolean }
  | { type: "nostr:follow-list-read"; client: string; owner: string; eventId: string; targets: string[] }
  | { type: "nostr:verified"; client: string; id: string; ok: boolean } // event id + signature checked in the UI
  | { type: "custom"; name: string; data?: unknown };

export type OsEventType = OsEvent["type"];

/** NIP-01 subscription filter. */
export interface NostrFilter {
  ids?: string[];
  authors?: string[];
  kinds?: number[];
  since?: number;
  until?: number;
  limit?: number;
  search?: string;
  [tag: `#${string}`]: string[] | undefined;
}

/* ------------------------------------------------------------------ */
/* Apps                                                                */
/* ------------------------------------------------------------------ */

/** Arguments an app is opened with. Apps read only the keys they understand. */
export interface AppArgs {
  path?: Path; // a file to open
  url?: string; // browser URL or magnet link
  [key: string]: unknown;
}

export interface AppProps {
  windowId: string;
  args: AppArgs;
  /** Change this window's title bar text. */
  setTitle(title: string): void;
  /** Register the name of a dirty document, or clear it once saved. */
  setUnsavedDocument(name?: string): void;
  close(): void;
}

export interface AppManifest {
  id: string; // "terminal"
  name: string; // "Terminal"
  icon: ReactNode; // inline SVG, 24x24 viewBox, currentColor
  component: ComponentType<AppProps>;
  defaultSize?: { width: number; height: number };
  /** Initial placement only; the window can still be moved, resized or maximised. */
  defaultPlacement?: "right";
  /** Only one window; opening again focuses it (and passes new args via props). */
  singleInstance?: boolean;
  /** Show in dock and on the desktop (default true). */
  inDock?: boolean;
  /** Dock order, lower first. */
  order?: number;
}

/* ------------------------------------------------------------------ */
/* File types: which viewer/app handles a file                          */
/* ------------------------------------------------------------------ */

export interface FileViewerProps {
  path: Path;
  data: Uint8Array;
}

export interface FileTypeHandler {
  id: string; // "torrent"
  label: string; // "BitTorrent file"
  /** Higher wins when several match. Generic text = 0, hex = -10. */
  priority: number;
  match(path: Path, data: Uint8Array): boolean;
  /** Viewer rendered inside the File Opener app. */
  viewer?: ComponentType<FileViewerProps>;
  /** Apps offered in "Open with". The first is the default for double-click in Files. */
  openWith?: string[]; // app ids
  icon?: ReactNode;
}

/* ------------------------------------------------------------------ */
/* Mock websites                                                       */
/* ------------------------------------------------------------------ */

export interface SiteProps {
  /** Path part of the URL including query, e.g. "/downloads?os=android". */
  path: string;
  navigate(url: string): void; // absolute "http://host.swaraj/x" or relative "/x"
  /** Save bytes into ~/Downloads (unique name), returns the saved path. Emits download:completed. */
  download(name: string, data: Uint8Array | string, url?: string): Path;
}

export interface SiteManifest {
  host: string; // "seedhaven.swaraj"
  title: string;
  favicon?: ReactNode;
  component: ComponentType<SiteProps>;
  bookmark?: { label: string; order: number };
}

/* ------------------------------------------------------------------ */
/* Terminal commands                                                   */
/* ------------------------------------------------------------------ */

export interface CommandIO {
  cwd: Path;
  setCwd(path: Path): void;
  profile: Profile;
  stdin?: string; // piped input
  print(text: string): void; // appends, no newline added
  println(text?: string): void;
  error(text: string): void; // red, to the screen
  /** Ask the user for input inside the terminal. secret = hidden like a passphrase. */
  prompt(question: string, opts?: { secret?: boolean }): Promise<string>;
  clear(): void;
}

export interface CommandManifest {
  name: string; // "sha256sum"
  summary: string; // one line for `help`
  usage?: string;
  run(args: string[], io: CommandIO): Promise<number> | number; // exit code
}

/* ------------------------------------------------------------------ */
/* Lessons                                                             */
/* ------------------------------------------------------------------ */

export interface LessonTask {
  id: string;
  text: ReactNode; // "Download the .torrent file"
  /** Return true when this event completes the task. Omitted for app-backed checks. */
  done?(event: OsEvent): boolean;
  hint?: ReactNode;
}

export interface LessonQuiz {
  question: ReactNode;
  options: ReactNode[];
  answer: number; // index into options
  explain: ReactNode;
}

export interface LessonStep {
  title: string;
  body: ComponentType; // rendered in the Lessons app; may embed widgets
  tasks?: LessonTask[];
  quiz?: LessonQuiz;
}

export interface Lesson {
  id: string; // "04-torrents"
  /** Course id from os/courses.ts; lessons without one belong to the first course. */
  course?: string;
  order: number; // 4, within the course
  title: string; // "Torrents"
  summary: string;
  /** App IDs pinned on the desktop and dock in this lesson (Lessons is always available). */
  apps?: string[];
  steps: LessonStep[];
}

/* ------------------------------------------------------------------ */
/* The OS API that apps, sites, commands and lessons use               */
/* ------------------------------------------------------------------ */

export interface OsApi {
  fs: Vfs;
  profile(): Profile;
  /** All local users, in creation order. */
  profiles(): Profile[];
  /** Log in as another user. Goes through the login screen if that user has a password. */
  switchProfile(id: ProfileId): Promise<void>;
  /** Create a local user (and /home/<username>/{Desktop,Documents,Downloads}). Throws on an invalid or taken username. */
  createUser(input: { name: string; username: string; password?: string; colour?: string }): Profile;
  /** Close all windows and go back to the login screen, unless the user cancels. */
  logout(): Promise<boolean>;
  openApp(appId: string, args?: AppArgs): string; // returns windowId
  /** Open a file with its default app (or File Opener). */
  openFile(path: Path, appId?: string): void;
  emit(event: OsEvent): void;
  on(handler: (event: OsEvent) => void): () => void;
  notify(text: string, opts?: { kind?: "info" | "success" | "error" }): void;
}
