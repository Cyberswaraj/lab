import { expect, it, vi } from "vitest";
import { pgp, useKeyring } from "../../crypto/pgp";
import { checkPassword, hashPassword, profileById, useUsers } from "../../os/profiles";
import { keyInRing, keyOnServer, openMail } from "./keys";
import { ensureWelcome, ownerOf, sameAddress, sendMail, useMail } from "./store";

const { disk } = vi.hoisted(() => ({ disk: new Map<string, unknown>() }));
vi.mock("../../os/persist", () => ({
  idbStorage: () => ({ getItem: async (name: string) => disk.get(name) ?? null, setItem: async (name: string, value: unknown) => { disk.set(name, value); }, removeItem: async (name: string) => { disk.delete(name); } }),
}));

it("upgrades a restored profile address without changing its login", async () => {
  const alice = { id: "alice", name: "Alice", email: "alice@swaraj.lab", colour: "", passwordHash: hashPassword("pass"), created: 1 };
  disk.set("lab:users", { version: 1, state: { users: [alice] } });
  await useUsers.persist.rehydrate();
  expect(profileById("alice")).toMatchObject({ id: "alice", email: "alice@mail.swaraj" });
  expect(checkPassword("alice", "pass")).toBe(true);
  expect(disk.get("lab:users")).toMatchObject({ version: 2, state: { users: [{ ...alice, email: "alice@mail.swaraj" }] } });
});

it("delivers old address aliases while leaving stored signed mail and keys intact", async () => {
  const alice = { id: "alice", name: "Alice", email: "alice@mail.swaraj", colour: "" };
  const bob = { id: "bob", name: "Bob", email: "bob@mail.swaraj", colour: "" };
  const oldAlice = "alice@swaraj.lab";
  const key = await pgp.generate(alice.name, oldAlice, alice.id);
  useKeyring.getState().publish(key);
  const armor = await pgp.clearsign("Original address: alice@swaraj.lab", key);
  const mail = useMail.getState().deliver({ from: oldAlice, fromName: alice.name, to: "bob@swaraj.lab", subject: "Old mail", kind: "signed", signed: true, body: armor });
  useMail.getState().deliver({ from: "postmaster@swaraj.lab", fromName: "Postmaster", to: oldAlice, subject: "Welcome", kind: "plain", signed: false, system: true, body: "Original welcome" });
  const count = useMail.getState().messages.length;
  ensureWelcome(alice);
  expect(useMail.getState().messages).toHaveLength(count);
  expect(sameAddress(mail.to, bob.email)).toBe(true);
  expect(ownerOf(" ALICE@SWARAJ.LAB ", [alice, bob])).toBe(alice);
  expect(ownerOf("alice@swaraj.lab.example", [alice, bob])).toBeUndefined();
  expect(keyInRing(alice, alice.email)?.fingerprint).toBe(key.fingerprint);
  expect(keyOnServer(alice.email)?.userId).toBe("Alice <alice@swaraj.lab>");
  expect(pgp.find(alice.email, alice.id)).toEqual([key]);
  expect(await openMail(mail, alice)).toMatchObject({ text: "Original address: alice@swaraj.lab", sig: { state: "good" } });
  expect(useMail.getState().messages[0]).toEqual(mail);
  expect(sendMail(bob, "ALICE@swaraj.lab", "Reply", "Body", "plain", false, [alice, bob])).toMatchObject({ delivered: true, mail: { from: bob.email, to: alice.email } });
});
