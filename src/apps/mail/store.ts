import { useEffect, useState } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { canonicalMailAddress, MAIL_DOMAIN } from "../../os/mail-address";
import { idbStorage } from "../../os/persist";
import type { Profile } from "../../os/types";

/*
 * The mock mail server "mail.swaraj". One store shared by every local user: like a real server it holds every
 * message exactly as it was sent (plain text, or PGP armor), and delivers by address to whichever local user owns
 * it. Unknown addresses bounce back to the sender.
 */

export { MAIL_DOMAIN };
export const SERVER_HOST = MAIL_DOMAIN;
export const POSTMASTER = `postmaster@${MAIL_DOMAIN}`;
export const MAILER_DAEMON = `mailer-daemon@${MAIL_DOMAIN}`;

export type MailKind = "plain" | "encrypted" | "signed";

export interface StoredMail {
  id: string;
  from: string; // address
  fromName: string;
  to: string; // address
  toName?: string;
  subject: string;
  /** Exactly what the server stores: plain text, a clearsigned block, or an armored PGP message. */
  body: string;
  kind: MailKind;
  signed: boolean;
  date: number;
  /** Server-generated (welcome, bounce). */
  system?: boolean;
}

interface MailState {
  messages: StoredMail[];
  /** username -> message ids they have read */
  read: Record<string, Record<string, true>>;
  /** username -> message ids they deleted from their own view */
  hidden: Record<string, Record<string, true>>;
  deliver(m: Omit<StoredMail, "id" | "date">): StoredMail;
  markRead(user: string, id: string): void;
  hide(user: string, id: string): void;
}

const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export const useMail = create<MailState>()(
  persist(
    (set) => ({
      messages: [],
      read: {},
      hidden: {},
      deliver: (m) => {
        const stored: StoredMail = { ...m, id: newId(), date: Date.now() };
        set((s) => ({ messages: [...s.messages, stored] }));
        return stored;
      },
      markRead: (user, id) => set((s) => ({ read: { ...s.read, [user]: { ...s.read[user], [id]: true } } })),
      hide: (user, id) => set((s) => ({ hidden: { ...s.hidden, [user]: { ...s.hidden[user], [id]: true } } })),
    }),
    {
      name: "lab:mail",
      storage: idbStorage(),
      version: 1,
      partialize: (s) => ({ messages: s.messages, read: s.read, hidden: s.hidden }) as MailState,
    },
  ),
);

/** True once the persisted mail store has loaded from IndexedDB. */
export function useMailHydrated() {
  const [ok, setOk] = useState(() => useMail.persist.hasHydrated());
  useEffect(() => {
    if (ok) return;
    const off = useMail.persist.onFinishHydration(() => setOk(true));
    if (useMail.persist.hasHydrated()) setOk(true);
    return off;
  }, [ok]);
  return ok;
}

export const sameAddress = (a: string, b: string) => canonicalMailAddress(a) === canonicalMailAddress(b);

export const ownerOf = (address: string, users: Profile[]) => users.find((u) => sameAddress(u.email, address));

/** Make sure a new user has a welcome mail, so the inbox is never empty and explains itself. */
export function ensureWelcome(user: Profile) {
  const { messages, deliver } = useMail.getState();
  if (messages.some((m) => m.system && sameAddress(m.to, user.email) && m.subject.startsWith("Welcome"))) return;
  deliver({
    from: POSTMASTER,
    fromName: "Postmaster",
    to: user.email,
    toName: user.name,
    subject: `Welcome to your mailbox, ${user.name}`,
    kind: "plain",
    signed: false,
    system: true,
    body: [
      `Hi ${user.name},`,
      "",
      `Your address is ${user.email}. Anyone in this lab can write to you, and you can write to them.`,
      "",
      `All mail goes through one server, ${SERVER_HOST}. Click "What the server sees" above any message to see`,
      "exactly what is stored on it. For a normal mail like this one, that is everything.",
      "",
      "— the postmaster",
    ].join("\n"),
  });
}

/** Send a message through the server. Returns the stored message (or a bounce if nobody owns the address). */
export function sendMail(
  from: Profile,
  to: string,
  subject: string,
  body: string,
  kind: MailKind,
  signed: boolean,
  users: Profile[],
): { delivered: boolean; mail: StoredMail } {
  const { deliver } = useMail.getState();
  const owner = ownerOf(to, users);
  const mail = deliver({ from: from.email, fromName: from.name, to: owner?.email ?? canonicalMailAddress(to), toName: owner?.name, subject, body, kind, signed });
  if (!owner) {
    deliver({
      from: MAILER_DAEMON,
      fromName: "Mail Delivery System",
      to: from.email,
      toName: from.name,
      subject: `Undelivered mail: ${subject || "(no subject)"}`,
      kind: "plain",
      signed: false,
      system: true,
      body: [
        `This is ${SERVER_HOST}. Your message could not be delivered:`,
        "",
        `    <${to.trim()}>: no such user here`,
        "",
        `Only people who have a user in this lab have an address. Check the spelling: addresses look like name@${MAIL_DOMAIN}.`,
        "(Create another user from the top bar if you want someone to write to.)",
      ].join("\n"),
    });
  }
  return { delivered: !!owner, mail };
}

const pad = (n: number) => String(n).padStart(2, "0");
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function rfcDate(ts: number) {
  const d = new Date(ts);
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? "+" : "-";
  const tz = `${sign}${pad(Math.floor(Math.abs(off) / 60))}${pad(Math.abs(off) % 60)}`;
  return `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())} ${tz}`;
}

export const contentType = (m: StoredMail) =>
  m.kind === "encrypted"
    ? 'multipart/encrypted; protocol="application/pgp-encrypted"'
    : m.kind === "signed"
      ? "text/plain; charset=utf-8 (PGP clearsigned)"
      : "text/plain; charset=utf-8";

/** The message as the server stores it on disk (simplified RFC 5322). */
export function rawHeaders(m: StoredMail): [string, string][] {
  return [
    ["Received", `from ${m.from.split("@")[1] ?? MAIL_DOMAIN} by ${SERVER_HOST}; ${rfcDate(m.date)}`],
    ["Message-ID", `<${m.id}@${SERVER_HOST}>`],
    ["Date", rfcDate(m.date)],
    ["From", `${m.fromName} <${m.from}>`],
    ["To", m.toName ? `${m.toName} <${m.to}>` : `<${m.to}>`],
    ["Subject", m.subject || "(no subject)"],
    ["Content-Type", contentType(m)],
  ];
}
