import { myKey } from "../../apps/mail/keys";
import { useMail } from "../../apps/mail/store";
import { os, useProfiles } from "../../os/api";
import { useLessons } from "../../os/lessons";
import type { Lesson, OsEvent } from "../../os/types";
import { OpenApp } from "../../os/ui/kit";

const checkKeys = (e: OsEvent) => e.type === "lesson:step" || e.type === "profile:switched" ||
  e.type === "app:opened" || e.type === "gpg:keygen" || (e.type === "custom" && e.name === "mail:key-created");

function MailPartner({ payload }: { payload?: "encrypted" | "signed" }) {
  const exercise = useLessons((s) => s.mailExercise);
  const users = useProfiles();
  const message = useMail((s) => payload && exercise ? s.messages.find((m) => m.id === exercise[payload]) : undefined);
  const partner = users.find((u) => u.id === exercise?.partner);
  if (!partner) return null;
  return <p>Exercise partner: <strong>{partner.name}</strong> ({partner.email}).{message && <> Look for <strong>{message.subject || "(no subject)"}</strong>.</>}</p>;
}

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
            Every user gets an address: <code>username@mail.swaraj</code>. All of them share one mail server, run by the lab.
          </p>
        </>
      ),
      tasks: [
        {
          id: "second-user",
          text: "Have at least two users in the lab",
          hint: "Top bar → your name → Create user.",
          done: (e) => (e.type === "user:created" || e.type === "lesson:step" || e.type === "app:opened" || e.type === "user:login") && os.profiles().length >= 2,
        },
      ],
    },
    {
      title: "A normal mail",
      body: () => (
        <>
          <MailPartner />
          <p>
            Open <OpenApp app="mail">Mail</OpenApp> and press <strong>New mail</strong>. Send a short message to your second
            user. Leave <strong>Encrypt</strong> and <strong>Sign</strong> off. The recipient becomes your partner for the rest of the lesson.
          </p>
          <p>
            Open your message under <strong>mail.swaraj</strong>, or click <strong>What the server sees</strong> on your sent copy.
            That is the server's copy: it can read every word.
          </p>
          <p>
            Real mail works the same way. Your provider, and often servers in between, store your mail as plain text.
          </p>
        </>
      ),
      tasks: [
        { id: "plain", text: "Send a plain mail to your second user" },
        { id: "server", text: "Look at what the server sees" },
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
          <MailPartner />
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
            The public key goes to the key server <code>keys.swaraj</code>, so anyone can find it. Switch back to your first
            user and make a key pair there too. Existing keys count; if Mail offers <strong>Publish to keys.swaraj</strong>, use it.
          </p>
        </>
      ),
      tasks: [
        { id: "key", text: "Have your own key pair", done: (e) => checkKeys(e) && !!myKey(os.profile()) },
        {
          id: "both",
          text: "Both users have a key pair",
          hint: "Each user makes their own: switch user, open Mail, Create my key pair.",
          done: (e) => {
            if (!checkKeys(e) || !myKey(os.profile())) return false;
            const partner = os.profiles().find((u) => u.id === useLessons.getState().mailExercise?.partner);
            return !!partner && !!myKey(partner);
          },
        },
      ],
    },
    {
      title: "Send an encrypted mail",
      body: () => (
        <>
          <MailPartner />
          <p>
            As your first user, write a new mail to the second user and turn <strong>Encrypt</strong> on.
          </p>
          <p>
            Mail encrypts with the <em>receiver's public key</em>. If you don't have it yet, choose <strong>Get it from keys.swaraj</strong>.
            Then send.
          </p>
          <p>
            Open your new message under <strong>mail.swaraj</strong>. The server now stores a block of <code>-----BEGIN PGP MESSAGE-----</code>{" "}
            gibberish. It still sees who wrote to whom and when, but not what.
          </p>
        </>
      ),
      tasks: [
        { id: "fetch", text: "Use the receiver's public key" },
        { id: "enc", text: "Send an encrypted mail" },
        { id: "seen", text: "See the encrypted mail on the server" },
      ],
      quiz: {
        question: "Which key can open the copy encrypted to the second user's public key?",
        options: ["Your private key, because you encrypted it", "The second user's private key", "The mail server's private key"],
        answer: 1,
        explain: "Only the matching private key opens that copy. Mail also encrypts to your own public key so you can read your Sent copy.",
      },
    },
    {
      title: "Decrypt it",
      body: () => (
        <>
          <MailPartner payload="encrypted" />
          <p>
            Switch to the second user, open <OpenApp app="mail">Mail</OpenApp> and open the new message. You see the armored
            ciphertext. Press <strong>Decrypt</strong>.
          </p>
          <p>Mail uses the receiver's private key. Switch back to your first user after reading it; the task is credited there.</p>
        </>
      ),
      tasks: [
        { id: "dec", text: "Decrypt the mail" },
      ],
    },
    {
      title: "Sign: prove who sent it",
      body: () => (
        <>
          <MailPartner payload="signed" />
          <p>
            Encryption hides the message. A <strong>signature</strong> proves who wrote it and that nobody changed it.
          </p>
          <p>
            From your first user, send your partner a new mail with <strong>Sign</strong> on (encrypt too, if you like).
            Switch to your partner and open it. If the signature is unknown, choose <strong>Get key &amp; check</strong>.
            When you see a good signature, switch back to your first user to finish the quick check.
          </p>
          <p>
            Anyone can type any “From” address on a mail. Only the owner of a private key can make a signature that checks
            out against its public key.
          </p>
        </>
      ),
      tasks: [
        { id: "signed", text: "Send a signed mail" },
        { id: "verify", text: "Open it as the receiver and see a good signature" },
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
