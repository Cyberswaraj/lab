import { AvalancheCompare, QuickHash, SHA_VIS_VIA } from "../../apps/hashlab/widgets";
import { os } from "../../os/api";
import type { Lesson } from "../../os/types";

const VIA = "lesson:03-sha256";

const openVisualiser = (input = "abc") => os.openApp("hashlab", { tab: "sha256", input });

const lesson: Lesson = {
  id: "03-sha256",
  order: 3,
  title: "SHA-256",
  summary: "The same idea with far more steps. Same input, same output, on every computer.",
  steps: [
    {
      title: "Meet SHA-256",
      body: () => (
        <>
          <p>
            <strong>SHA-256</strong> is a real hash function. Bitcoin, software downloads, Git and the web all use
            it. Its result is 256 bits, written as 64 hexadecimal characters (0–9 and a–f).
          </p>
          <p>Type something and watch both hashes. Then type the exact same thing again.</p>
          <div className="hashlab-embed">
            <QuickHash compact showToy initial="hello" via={VIA} />
          </div>
          <p>
            Everyone in the room who types <code>hello</code> sees a hash starting with <code>2cf24dba</code>. Check
            with your neighbour.
          </p>
        </>
      ),
      tasks: [
        {
          id: "sha",
          text: "Hash something with SHA-256",
          done: (e) => e.type === "hash:computed" && e.algorithm === "sha256",
        },
      ],
    },
    {
      title: "Inside SHA-256",
      body: () => (
        <>
          <p>
            The idea is the same as the toy: a fixed recipe that mixes the input into a number. SHA-256 just has many
            more steps:
          </p>
          <ol>
            <li>Turn the text into bits.</li>
            <li>Pad them to whole blocks of 512 bits.</li>
            <li>Stretch each block into 64 words (the message schedule).</li>
            <li>Stir eight registers, a to h, for 64 rounds.</li>
            <li>Add it all up: that is the hash.</li>
          </ol>
          <p>
            Open the visualiser and press <strong>Play</strong>. Use the speed menu or ⏭ to fast-forward. You don’t
            need to follow every number: just see how much more work it is than the toy.
          </p>
          <button className="hashlab-btn is-primary hashlab-openbtn" onClick={() => openVisualiser("abc")}>
            Open the SHA-256 visualiser
          </button>
        </>
      ),
      tasks: [
        {
          id: "open",
          text: "Open the SHA-256 visualiser",
          done: (e) => e.type === "app:opened" && e.app === "hashlab" && e.args?.tab === "sha256",
        },
        {
          id: "finish",
          text: "Run it all the way to the hash",
          done: (e) => e.type === "hash:computed" && e.algorithm === "sha256" && e.via === SHA_VIS_VIA,
          hint: "Press Play, or ⏭ to jump to the end.",
        },
      ],
      quiz: {
        question: "SHA-256 does hundreds of steps. Does that make its output random?",
        options: ["Yes: the same input gives a new hash each time", "Only on another computer, never on the same one", "No: the same input always gives the same hash"],
        answer: 2,
        explain:
          "More steps make the mixing much stronger, but there is still no luck in it. Same input, same output, everywhere.",
      },
    },
    {
      title: "The avalanche effect",
      body: () => (
        <>
          <p>
            Change one letter and compare the two SHA-256 hashes bit by bit. Red squares are bits that changed.
          </p>
          <div className="hashlab-embed">
            <AvalancheCompare compact initialA="cat" initialB="car" via={VIA} />
          </div>
          <p>
            About half of the 256 bits flip, every time. A similar input does not give a similar hash, so the hash
            gives nothing away about the input.
          </p>
        </>
      ),
      tasks: [
        {
          id: "aval",
          text: "Compare two texts of your own",
          done: (e) => {
            if (e.type !== "custom" || e.name !== "hashlab:avalanche") return false;
            const d = e.data as { a: string; b: string };
            return d.a !== "cat" || d.b !== "car";
          },
          hint: "Change Text A or Text B above.",
        },
      ],
      quiz: {
        question: "You change one letter of a long document. Roughly how much of its SHA-256 hash changes?",
        options: ["Only the last character or two", "About half of the bits", "Nothing, unless it's the first letter"],
        answer: 1,
        explain: "That is the avalanche effect: any change scrambles about half of the 256 bits.",
      },
    },
    {
      title: "No more easy collisions",
      body: () => (
        <>
          <p>
            The toy hash had 1000 possible results, so the computer found collisions in a blink. SHA-256 has 2²⁵⁶:
            a number with 78 digits, close to the number of atoms in the universe.
          </p>
          <p>
            Nobody has ever found two inputs with the same SHA-256 hash. So if a file’s hash matches the one
            published by its author, you can trust it is the same file. That is what the next lessons use.
          </p>
        </>
      ),
      quiz: {
        question: "A download’s SHA-256 matches the hash on the developer’s website. What does that tell you?",
        options: ["It is safe to run, with no viruses inside", "It is exactly the file the developer hashed", "The developer's website wasn't hacked"],
        answer: 1,
        explain:
          "Matching hashes mean identical files. Whether the developer’s file is safe, and whether the website is really theirs, are separate questions (signatures help with the second).",
      },
    },
  ],
};

export default lesson;
