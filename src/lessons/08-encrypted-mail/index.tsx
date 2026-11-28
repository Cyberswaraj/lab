import { sameAddress } from "../../apps/mail/store";
import { os } from "../../os/api";
import type { Lesson, OsEvent } from "../../os/types";
import { OpenApp } from "../../os/ui/kit";
import { useKeyring } from "../../crypto/pgp";

/** How many local users have their own key pair (a key with a private part) in their keyring. */
const usersWithKeys = () =>
  os.profiles().filter((p) => (useKeyring.getState().rings[p.id] ?? []).some((k) => !!k.privateArmored)).length;

const custom = (e: OsEvent, name: string) => (e.type === "custom" && e.name === name ? (e.data as Record<string, unknown> | undefined) ?? {} : undefined);
const deliveredToAnotherUser = (e: OsEvent): e is Extract<OsEvent, { type: "mail:sent" }> =>
  e.type === "mail:sent" && !sameAddress(e.from, e.to);

const lesson: Lesson = {
  id: "08-encrypted-mail",
  order: 8,
  title: "Encrypted mail",
  summary: "Mail a second user, see what the server sees, then encrypt so only they can read it.",
  steps: [
    {
      title: "You need two people",
      body: () => (
        <>
          <p>
            Mail needs a sender and a receiver. In this lab both can be you: one laptop, <strong>two users</strong>, like
            two accounts on a real computer.
          </p>
          <p>
            If you only have one user, open the user menu in the top bar and pick <strong>Create user</strong>. Call the
            second one something like “Bob”. Then log back in as yourself.
          </p>
          <p>
            Every user gets an address: <code>username@swaraj.lab</code>. All of them share one mail server, run by the lab.
          </p>
        </>
      ),
      tasks: [
        {
          id: "second-user",
          text: "Have at least two users in the lab",
          hint: "Top bar → your name → Create user.",
          done: (e) => e.type === "user:created" || ((e.type === "app:opened" || e.type === "user:login") && os.profiles().length >= 2),
        },
      ],
    },
    {
      title: "A normal mail",
      body: () => (
        <>
          <p>
            Open <OpenApp app="mail">Mail</OpenApp> and press <strong>New mail</strong>. Send a short message to your second
            user. Leave <strong>Encrypt</strong> and <strong>Sign</strong> off.
          </p>
          <p>
            Now click <strong>mail.swaraj.lab</strong> in the left column (or <strong>What the server sees</strong> on any
            message). That is the server's copy: it can read every word.
          </p>
          <p>
            Real mail works the same way. Your provider, and often servers in between, store your mail as plain text.
          </p>
        </>
      ),
      tasks: [
        { id: "plain", text: "Send a plain mail to your second user", done: (e) => deliveredToAnotherUser(e) && !e.encrypted && !e.signed },
        { id: "server", text: "Look at what the server sees", done: (e) => !!custom(e, "mail:server-view") },
      ],
      quiz: {
        question: "Who can read a plain mail?",
        options: ["Sender, receiver and every server on the way", "Only the receiver, once the mail is delivered", "Nobody, since mail always travels over HTTPS"],
        answer: 0,
        explain: "Plain mail is like a postcard: everyone who handles it can read it.",
      },
    },
    {
      title: "The receiver makes a key pair",
      body: () => (
        <>
          <p>
            To get encrypted mail you need a <strong>key pair</strong> (lesson 7): a public key you hand out, and a private
            key that never leaves your computer.
          </p>
          <ol>
            <li>Switch to your second user (top bar → your name).</li>
            <li>
              Open <OpenApp app="mail">Mail</OpenApp> and press <strong>Create my key pair</strong> at the bottom left.
            </li>
          </ol>
          <p>
            The public key goes to the key server <code>keys.lab</code>, so anyone can find it. Make a key pair for your first
            user too, then switch back to them.
          </p>
        </>
      ),
      tasks: [
        { id: "key", text: "Create a key pair in Mail", done: (e) => !!custom(e, "mail:key-created") || e.type === "gpg:keygen" },
        {
          id: "both",
          text: "Both users have a key pair",
          hint: "Each user makes their own: switch user, open Mail, Create my key pair.",
          done: (e) =>
            (!!custom(e, "mail:key-created") || e.type === "gpg:keygen" || e.type === "profile:switched" || e.type === "app:opened") &&
            usersWithKeys() >= 2,
        },
      ],
    },
    {
      title: "Send an encrypted mail",
      body: () => (
        <>
          <p>
            As your first user, write a new mail to the second user and turn <strong>Encrypt</strong> on.
          </p>
          <p>
            Mail encrypts with the <em>receiver's public key</em>. You don't have it yet, so Mail offers to fetch it from{" "}
            <code>keys.lab</code>. Accept, then send.
          </p>
          <p>
            Open <strong>mail.swaraj.lab</strong> again. The server now stores a block of <code>-----BEGIN PGP MESSAGE-----</code>{" "}
            gibberish. It still sees who wrote to whom and when, but not what.
          </p>
        </>
      ),
      tasks: [
        { id: "fetch", text: "Fetch the receiver's public key from keys.lab", done: (e) => !!custom(e, "mail:key-fetched") },
        { id: "enc", text: "Send an encrypted mail", done: (e) => deliveredToAnotherUser(e) && e.encrypted },
        { id: "seen", text: "See the encrypted mail on the server", done: (e) => custom(e, "mail:server-view")?.kind === "encrypted" },
      ],
      quiz: {
        question: "You encrypted to the second user's public key. Who can decrypt it?",
        options: ["You, because you are the one who encrypted it", "Only whoever has their private key", "The mail server, so it can scan for spam"],
        answer: 1,
        explain: "Anything locked with a public key opens only with the matching private key. Even the sender can't open it again.",
      },
    },
    {
      title: "Decrypt it",
      body: () => (
        <>
          <p>
            Switch to the second user, open <OpenApp app="mail">Mail</OpenApp> and open the new message. You see the armored
            ciphertext. Press <strong>Decrypt</strong>.
          </p>
          <p>Mail uses the private key in this user's keyring. Nobody else has it, so nobody else can do this step.</p>
        </>
      ),
      tasks: [
        { id: "switch", text: "Switch to the second user", done: (e) => e.type === "profile:switched" },
        { id: "dec", text: "Decrypt the mail", done: (e) => e.type === "mail:opened" && e.encrypted && e.decrypted },
      ],
    },
    {
      title: "Sign: prove who sent it",
      body: () => (
        <>
          <p>
            Encryption hides the message. A <strong>signature</strong> proves who wrote it and that nobody changed it.
          </p>
          <p>
            Reply with <strong>Sign</strong> on (encrypt too, if you like). The other user's Mail checks the signature with
            the sender's public key and shows a badge.
          </p>
          <p>
            Anyone can type any “From” address on a mail. Only the owner of a private key can make a signature that checks
            out against its public key.
          </p>
        </>
      ),
      tasks: [
        { id: "signed", text: "Send a signed mail", done: (e) => deliveredToAnotherUser(e) && e.signed },
        { id: "verify", text: "Open it as the receiver and see a good signature", done: (e) => custom(e, "mail:verified")?.ok === true },
      ],
      quiz: {
        question: "Which key does the receiver use to check your signature?",
        options: ["Your public key", "Your private key", "Their own private key"],
        answer: 0,
        explain: "You sign with your private key; everyone checks with your public key. Encryption is the other way round.",
      },
    },
  ],
};

export default lesson;
