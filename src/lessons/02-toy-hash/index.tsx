import { CollisionHunt, ToyHashVisualizer, differsByOne } from "../../apps/hashlab/widgets";
import { os } from "../../os/api";
import type { Lesson, OsEvent } from "../../os/types";

const VIA = "lesson:02-toy-hash";

/** Remembers toy-hash inputs seen while a step is open, for "do it twice" style tasks. */
function seenTracker(test: (input: string, seen: Set<string>) => boolean) {
  const seen = new Set<string>();
  return (e: OsEvent) => {
    if (e.type !== "hash:computed" || e.algorithm !== "toy") return false;
    const ok = test(e.input, seen);
    seen.add(e.input);
    return ok;
  };
}

const lesson: Lesson = {
  id: "02-toy-hash",
  order: 2,
  title: "Hashing, a toy",
  summary: "A tiny hash you can follow by hand: same input, same output.",
  steps: [
    {
      title: "What is a hash?",
      body: () => (
        <>
          <p>
            A <strong>hash function</strong> takes any text (or any file) and turns it into a short number: its{" "}
            <em>hash</em>. Think of it as a fingerprint for data.
          </p>
          <p>Three things make it useful:</p>
          <ul>
            <li>The same input always gives the same hash.</li>
            <li>A tiny change to the input gives a different hash.</li>
            <li>The hash is short, however big the input is.</li>
          </ul>
          <p>Let’s build a very small one first, so you can see every step.</p>
        </>
      ),
    },
    {
      title: "The toy hash, step by step",
      body: () => (
        <>
          <p>Every character in a computer is stored as a number: “h” is 104, “i” is 105. The toy hash recipe:</p>
          <ol>
            <li>Start with 7.</li>
            <li>
              For each character: multiply by 31, add the character’s number, then keep only the last 3 digits.
            </li>
            <li>The number you end with is the hash.</li>
          </ol>
          <p>
            Type your name below and press <strong>Hash it</strong>. Watch each character get mixed in.
          </p>
          <div className="hashlab-embed">
            <ToyHashVisualizer compact initial="" via={VIA} />
          </div>
        </>
      ),
      tasks: [
        {
          id: "hash-name",
          text: "Hash your name with the toy hash",
          done: (e) => e.type === "hash:computed" && e.algorithm === "toy" && e.input.trim().length > 0,
          hint: "Type it in the box above and press Hash it.",
        },
      ],
    },
    {
      title: "Same input, same output",
      body: () => (
        <>
          <p>
            Hash the same word again. And again. You always get the same number, because the recipe has no luck in
            it: no random numbers, no clock, nothing but the input.
          </p>
          <p>That is why a hash can act as a fingerprint: anyone, on any computer, can redo it and check.</p>
          <div className="hashlab-embed">
            <ToyHashVisualizer compact initial="cat" via={VIA} />
          </div>
        </>
      ),
      tasks: [
        {
          id: "twice",
          text: "Hash the same word twice",
          done: seenTracker((input, seen) => seen.has(input)),
          hint: "Press Hash it, wait for the result, then press it again.",
        },
      ],
      quiz: {
        question: "You hash “pizza” and get 585. Your neighbour hashes “pizza” on their laptop. What do they get?",
        options: ["A random number", "585", "A different number, because it’s another computer"],
        answer: 1,
        explain: "Same input, same recipe, same output. Every time, on every computer.",
      },
    },
    {
      title: "Change one letter",
      body: () => (
        <>
          <p>
            Now change just one letter: “cat” to “car”, or “Hello” to “hello”. The hash changes too. Upper and lower
            case are different characters with different numbers.
          </p>
          <div className="hashlab-embed">
            <ToyHashVisualizer compact initial="car" via={VIA} />
          </div>
        </>
      ),
      tasks: [
        {
          id: "one-letter",
          text: "Hash two words that differ by one letter",
          done: seenTracker((input, seen) => [...seen].some((s) => s !== input && differsByOne(s, input))),
          hint: "Hash a word, change one letter, hash it again.",
        },
      ],
    },
    {
      title: "The problem: collisions",
      body: () => (
        <>
          <p>
            The toy hash only has <strong>1000 possible results</strong> (000 to 999). There are far more words than
            that, so many different words must share a hash. That is called a <em>collision</em>.
          </p>
          <p>Let the computer hunt for words with the same hash as yours:</p>
          <div className="hashlab-embed">
            <CollisionHunt compact initial="cat" />
          </div>
          <p>
            If a forger can find a different file with the same hash, the fingerprint is worthless. Real hash
            functions make that practically impossible. Next: SHA-256.
          </p>
        </>
      ),
      tasks: [
        {
          id: "collision",
          text: "Find a collision for the toy hash",
          done: (e) =>
            e.type === "custom" &&
            e.name === "hashlab:collision" &&
            ((e.data as { matches?: string[] })?.matches?.length ?? 0) > 0,
        },
      ],
      quiz: {
        question: "Why is it easy to find two words with the same toy hash?",
        options: [
          "The toy hash is random",
          "It has only 1000 possible results, so a computer can just try words until two match",
          "Because it uses multiplication",
        ],
        answer: 1,
        explain:
          "With only 1000 outputs, trying a few thousand words is enough. SHA-256 has 2²⁵⁶ outputs, a 78-digit number.",
      },
    },
    {
      title: "Try it in the Hash Lab",
      body: () => (
        <>
          <p>
            The <strong>Hash Lab</strong> app has the same toy hash with more room, plus the collision hunt. Open it
            from the dock or here:
          </p>
          <button className="hashlab-btn is-primary hashlab-openbtn" onClick={() => os.openApp("hashlab", { tab: "toy" })}>
            Open Hash Lab
          </button>
        </>
      ),
      tasks: [{ id: "open", text: "Open the Hash Lab", done: (e) => e.type === "app:opened" && e.app === "hashlab" }],
    },
  ],
};

export default lesson;
