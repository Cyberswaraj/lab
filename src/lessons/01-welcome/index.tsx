import { useProfile } from "../../os/api";
import { Callout, Code, Icon, Kbd, OpenApp } from "../../os/ui/kit";
import type { Lesson, OsEvent } from "../../os/types";

/* Lesson 1: how the lab works. Windows, files, bytes, and users (a second user is needed by later lessons). */

const inHome = (e: OsEvent, test: (path: string) => boolean) => e.type === "fs:written" && e.path.startsWith(`/home/${e.profile}/`) && test(e.path);

function WhoAmI() {
  const p = useProfile();
  return (
    <Callout tone="tip" title="You are logged in as">
      <strong>{p.name}</strong>. Your username is <Code>{p.id}</Code>, your home folder is <Code>/home/{p.id}</Code> and
      your email address in the lab is <Code>{p.email}</Code>.
    </Callout>
  );
}

const lesson: Lesson = {
  id: "01-welcome",
  order: 1,
  title: "Welcome",
  summary: "How the lab works: windows, files, bytes and users.",
  steps: [
    {
      title: "Welcome to the Cyberswaraj Lab",
      body: () => (
        <>
          <p>
            This is a small computer that runs inside your browser. It has a file manager, a text editor, a terminal, a
            web browser, mail, a torrent app and a wallet.
          </p>
          <p>
            <strong>The world is pretend, the cryptography is real.</strong> The websites and the network are simulated.
            Every hash, key, signature and encrypted file is computed for real, on your laptop. Nothing leaves your
            browser.
          </p>
          <WhoAmI />
          <p>
            This panel is your guide. Each lesson has short steps. Steps with a <strong>Your turn</strong> box tick
            themselves off when you do the task. Press <strong>Next</strong> at the bottom to move on.
          </p>
        </>
      ),
    },
    {
      title: "Windows and the dock",
      body: () => (
        <>
          <p>
            Apps live in the <strong>dock</strong> at the bottom of the screen and as icons on the desktop
            (double-click those). Hover a dock icon to see its name.
          </p>
          <ul>
            <li>Drag a window by its title bar. Drag an edge to resize it.</li>
            <li>Double-click the title bar to make it fill the screen.</li>
            <li>
              The buttons at the top right of a window: <strong>minimise</strong> (click its dock icon to bring it
              back), <strong>maximise</strong>, <strong>close</strong>.
            </li>
          </ul>
          <p>
            Try it with the file manager: <OpenApp app="files">Open Files</OpenApp>
          </p>
        </>
      ),
      tasks: [
        { id: "files", text: "Open the Files app", done: (e) => e.type === "app:opened" && e.app === "files" },
        {
          id: "folder",
          text: "Open your Documents folder",
          hint: "Click Documents on the left of the Files window.",
          done: (e) =>
            e.type === "custom" && e.name === "files:navigated" && String((e.data as { path?: string })?.path).endsWith("/Documents"),
        },
      ],
    },
    {
      title: "Write a note",
      body: () => (
        <>
          <p>Let's make a file. A file is just some data with a name, stored in a folder.</p>
          <ol>
            <li>
              <OpenApp app="texteditor">Open the Text Editor</OpenApp>
            </li>
            <li>
              Type a sentence, for example: <Code>Meet at the library at 5.</Code>
            </li>
            <li>
              Press <strong>Save</strong> (or <Kbd>Ctrl</Kbd> + <Kbd>S</Kbd>), keep the folder <Code>Documents</Code>,
              and name it <Code>note.txt</Code>.
            </li>
          </ol>
          <p>Then find your note in Files. Double-clicking it opens it in the Text Editor again.</p>
        </>
      ),
      tasks: [
        { id: "editor", text: "Open the Text Editor", done: (e) => e.type === "app:opened" && e.app === "texteditor" },
        { id: "save", text: "Save a .txt file in your home folder", done: (e) => inHome(e, (p) => p.endsWith(".txt")) },
      ],
    },
    {
      title: "Every file is bytes",
      body: () => (
        <>
          <p>
            Computers don't store letters. They store <strong>bytes</strong>: numbers from 0 to 255. Text is a code
            that says which number means which letter. <Code>M</Code> is 77, <Code>e</Code> is 101.
          </p>
          <p>
            In Files, right-click your <Code>note.txt</Code> and choose <strong>Open with → File Opener</strong>. Then
            switch to <strong>Hex (raw bytes)</strong>. Each pair like <Code>4d</Code> is one byte, written in
            hexadecimal (base 16).
          </p>
          <Callout tone="tip" title="Why this matters">
            Encrypted files are bytes that don't spell anything. Later, when you open an encrypted file in the Text
            Editor, you'll see gibberish. That's what encryption is supposed to look like.
          </Callout>
        </>
      ),
      tasks: [{ id: "opener", text: "Open a file in File Opener", done: (e) => e.type === "file:opened" && e.app === "fileopener" }],
      quiz: {
        question: "\"Meet at the library at 5.\" is 25 characters of plain English. How many bytes is the file?",
        options: ["2", "25", "2,500", "It depends on the font"],
        answer: 1,
        explain:
          "In plain English text, each letter, space and full stop is one byte. Fonts are only used to show text, not to store it.",
      },
    },
    {
      title: "A second user",
      body: () => (
        <>
          <p>
            Like a real computer, the lab can have several users. Each user has their own home folder, keys, mail and
            wallet. In later lessons you'll send a secret message from one user to another, so let's make a second
            one now.
          </p>
          <ol>
            <li>
              Click your name at the <strong>top right</strong> and choose <strong>Create another user…</strong>
            </li>
            <li>
              Give them a name, for example <Code>Bob</Code>. No password needed.
            </li>
            <li>
              Open the same menu again and pick the new user under <strong>Switch user</strong>.
            </li>
          </ol>
          <p>
            Look around: the new user's home folder is empty, and your <Code>note.txt</Code> isn't there. Then switch
            back to yourself the same way.
          </p>
          <Callout tone="warn" title="This is a practice computer">
            Users here keep honest people apart, like names on lockers. Anyone at this laptop could still look. Real
            secrecy comes from encryption, which is what the rest of the workshop is about.
          </Callout>
        </>
      ),
      tasks: [
        { id: "create", text: "Create a second user", done: (e) => e.type === "user:created" },
        { id: "switch", text: "Log in as the new user", done: (e) => e.type === "user:login" },
      ],
      quiz: {
        question: "You switched to the second user. Why can't you see your note.txt?",
        options: ["The lab deletes files when you switch users", "Notes stay hidden until you log out again", "Each user has their own home folder"],
        answer: 2,
        explain: "Your note is still in your own Documents folder. The new user starts in their own, empty home folder.",
      },
    },
    {
      title: "Ready",
      body: () => (
        <>
          <p>You know the basics:</p>
          <ul>
            <li>Apps open in windows from the dock.</li>
            <li>Files live in folders, and every file is bytes.</li>
            <li>Each user has their own files.</li>
          </ul>
          <p>
            The lesson panel stays here if you get lost. Click the lesson name at the top to jump to any lesson. Press{" "}
            <strong>Next lesson</strong> to start with hashing.
          </p>
          <p className="lessons-alldone">
            <Icon.sparkle /> Welcome aboard.
          </p>
        </>
      ),
    },
  ],
};

export default lesson;
