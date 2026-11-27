import { useState } from "react";
import { os } from "../../os/api";
import type { Lesson } from "../../os/types";
import { Callout, CommandBlock, Input, OpenApp } from "../../os/ui/kit";
import "./lesson.css";

/* A letter-shifting lock (Vigenère): one secret word both locks and unlocks. Only for intuition, not real crypto. */
function shift(text: string, key: string, dir: 1 | -1): string {
  const k = key.toLowerCase().replace(/[^a-z]/g, "");
  if (!k) return text;
  let i = 0;
  return text.replace(/[a-z]/gi, (ch) => {
    const base = ch <= "Z" ? 65 : 97;
    const s = k.charCodeAt(i++ % k.length) - 97;
    return String.fromCharCode(((ch.charCodeAt(0) - base + dir * s + 26 * 2) % 26) + base);
  });
}

function LockBox() {
  const [msg, setMsg] = useState("Meet me at the tea stall");
  const [key, setKey] = useState("swaraj");
  const [guess, setGuess] = useState("");
  const locked = shift(msg, key, 1);
  const opened = shift(locked, guess, -1);
  const right = guess.trim() !== "" && opened === msg;
  return (
    <div className="lesson06-box">
      <label>
        Message
        <Input value={msg} onChange={(e) => setMsg(e.target.value)} />
      </label>
      <label>
        Secret word (the key)
        <Input value={key} onChange={(e) => setKey(e.target.value)} mono />
      </label>
      <div className="lesson06-locked">
        <span>Locked:</span> <code>{locked}</code>
      </div>
      <label>
        Your friend types the secret word to unlock
        <Input
          value={guess}
          placeholder="try a wrong word first"
          onChange={(e) => {
            setGuess(e.target.value);
            if (shift(locked, e.target.value, -1) === msg && e.target.value.trim())
              os.emit({ type: "custom", name: "lesson06:lockbox-opened" });
          }}
          mono
        />
      </label>
      <div className={`lesson06-opened ${right ? "is-ok" : guess ? "is-bad" : ""}`}>
        <span>Unlocked:</span> <code>{guess ? opened : "…"}</code>
      </div>
    </div>
  );
}

const lesson: Lesson = {
  id: "06-symmetric-encryption",
  order: 6,
  title: "Symmetric encryption",
  summary: "Lock a file with a passphrase, see the gibberish, unlock it again.",
  steps: [
    {
      title: "One key locks and unlocks",
      body: () => (
        <>
          <p>
            <strong>Encryption</strong> scrambles a message so only someone with the right <em>key</em> can read it.
            When the same key locks and unlocks, it is called <strong>symmetric</strong> encryption.
          </p>
          <p>
            Try the toy lock below. Change the secret word and watch the locked text change. Then try to unlock it with a
            wrong word, and then with the right one.
          </p>
          <LockBox />
          <Callout tone="warn" title="This toy is easy to break">
            Real encryption (like AES, which gpg uses) mixes the bits far more thoroughly. Without the key, nobody can
            undo it, even with huge computers.
          </Callout>
        </>
      ),
      tasks: [
        {
          id: "lockbox",
          text: "Unlock the toy message with the right secret word",
          done: (e) => e.type === "custom" && e.name === "lesson06:lockbox-opened",
          hint: "Type the same word that is in the “Secret word” box.",
        },
      ],
    },
    {
      title: "Write a secret note",
      body: () => (
        <>
          <p>Now the real thing. First you need a file to protect.</p>
          <ol>
            <li>
              Open the <OpenApp app="texteditor">Text Editor</OpenApp>.
            </li>
            <li>Write a short secret, for example your favourite snack.</li>
            <li>
              Save it in <strong>Documents</strong> as <code>secret.txt</code>.
            </li>
          </ol>
          <p>Prefer typing? Open the terminal and run:</p>
          <CommandBlock>{"echo \"I love masala dosa\" > ~/Documents/secret.txt"}</CommandBlock>
        </>
      ),
      tasks: [
        {
          id: "write-note",
          text: "Save a .txt file",
          done: (e) => e.type === "fs:written" && /\.txt$/i.test(e.path),
          hint: "In the Text Editor use Save, and give the file a name ending in .txt.",
        },
      ],
    },
    {
      title: "Encrypt it with gpg",
      body: () => (
        <>
          <p>
            Open the <OpenApp app="terminal">Terminal</OpenApp>. It starts in your home
            folder; move into Documents and encrypt the note:
          </p>
          <CommandBlock>cd Documents</CommandBlock>
          <CommandBlock>gpg -c secret.txt</CommandBlock>
          <p>
            <code>-c</code> means “encrypt with a passphrase”. gpg asks for the passphrase twice. Nothing appears while
            you type: that is normal, it hides passwords. Press Enter after each.
          </p>
          <p>
            gpg writes a new file, <code>secret.txt.gpg</code>. The original is still there. Check with <code>ls</code>.
          </p>
          <Callout title="Remember your passphrase">You need exactly the same one to decrypt.</Callout>
        </>
      ),
      tasks: [
        {
          id: "encrypt",
          text: "Encrypt a file with gpg -c",
          done: (e) => e.type === "gpg:encrypted" && e.mode === "symmetric",
          hint: "Check the file name with ls. If gpg says “can't open”, you are in the wrong folder: cd Documents.",
        },
      ],
    },
    {
      title: "Look at the gibberish",
      body: () => (
        <>
          <p>What does the encrypted file look like? Print it in the terminal:</p>
          <CommandBlock>cat secret.txt.gpg</CommandBlock>
          <p>
            Or open it in the Text Editor: <code>open secret.txt.gpg</code> or double-click it in Files. It is random-looking
            bytes. Your secret is in there, but nobody can read it without the passphrase.
          </p>
          <p>
            Compare its hash with the original: <code>sha256sum secret.txt secret.txt.gpg</code>. Nothing in common.
          </p>
        </>
      ),
      tasks: [
        {
          id: "look",
          text: "Look inside the .gpg file",
          done: (e) =>
            (e.type === "terminal:command" && ["cat", "head", "xxd", "hexdump", "open"].includes(e.cmd) && e.args.some((a) => /\.(gpg|asc)$/.test(a))) ||
            (e.type === "file:opened" && /\.(gpg|asc)$/.test(e.path)),
        },
      ],
    },
    {
      title: "Decrypt it",
      body: () => (
        <>
          <p>First try a wrong passphrase, to see what happens:</p>
          <CommandBlock>gpg -d secret.txt.gpg</CommandBlock>
          <p>
            gpg says <code>decryption failed: Bad session key</code>. Now run the same command again (press ↑ then
            Enter) and type the right passphrase. Your note appears on the screen.
          </p>
          <p>
            To save it into a file instead: <code>gpg -d secret.txt.gpg -o recovered.txt</code>
          </p>
        </>
      ),
      tasks: [
        {
          id: "wrong",
          text: "Try a wrong passphrase",
          done: (e) => e.type === "gpg:decrypted" && e.mode === "symmetric" && !e.ok,
        },
        {
          id: "decrypt",
          text: "Decrypt with the right passphrase",
          done: (e) => e.type === "gpg:decrypted" && e.mode === "symmetric" && e.ok,
        },
      ],
    },
    {
      title: "Text you can paste anywhere",
      body: () => (
        <>
          <p>
            A <code>.gpg</code> file is binary: you can't paste it into a chat. Add <code>-a</code> (for{" "}
            <em>armor</em>) and gpg writes letters and numbers instead:
          </p>
          <CommandBlock>gpg -c -a secret.txt</CommandBlock>
          <CommandBlock>cat secret.txt.asc</CommandBlock>
          <p>
            Same encryption, just written as text between <code>-----BEGIN PGP MESSAGE-----</code> lines.
          </p>
        </>
      ),
      tasks: [
        {
          id: "armor",
          text: "Make an armored (.asc) encrypted file",
          done: (e) => e.type === "gpg:encrypted" && e.mode === "symmetric" && !!e.path && /\.asc$/.test(e.path),
        },
      ],
    },
    {
      title: "The problem with one shared secret",
      body: () => (
        <>
          <p>Symmetric encryption is fast and strong. But think about how you would use it with a stranger:</p>
          <ul>
            <li>You must give them the passphrase first, somehow, without anyone else seeing it.</li>
            <li>Anyone who learns the passphrase can read everything, and write messages pretending to be you.</li>
            <li>To talk privately with 30 people, you need 30 different passphrases.</li>
          </ul>
          <p>The next lesson solves this with a pair of keys: one you can show to everyone, one you never share.</p>
        </>
      ),
      quiz: {
        question: "You want to send an encrypted file to someone you have never met. What is the hard part with gpg -c?",
        options: [
          "The file becomes too big",
          "Getting the passphrase to them without anyone else learning it",
          "gpg -c only works for text files",
        ],
        answer: 1,
        explain: "Both sides need the same secret, and sharing that secret safely is the problem. Key pairs fix it.",
      },
    },
  ],
};

export default lesson;
