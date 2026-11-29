import type { Lesson, OsEvent } from "../../os/types";
import { Code } from "../../os/ui/kit";
import { Workbench } from "./Workbench";
import "./lesson.css";

const objective = (name: string) => (e: OsEvent) => e.type === "custom" && e.name === `foss:bootstrap:${name}`;

const lesson: Lesson = {
  id: "foss-03-bootstrap",
  course: "foss-101",
  order: 3,
  title: "Bootstrappable Builds",
  summary: "Start with an 82-byte seed, build a compiler, and run the note program it produces.",
  steps: [
    {
      title: "Where did the compiler come from?",
      body: () => (
        <>
          <p>You can inspect a program’s source. But what built the executable? If the answer is “a compiler”, ask what built that compiler.</p>
          <p>A <strong>bootstrap</strong> starts with a small executable seed and builds increasingly capable tools from source. The goal is to shrink what you have to accept as a prebuilt binary, not to make trust disappear.</p>
          <ol>
            <li><strong>Seed:</strong> run 82 bytes that turn pairs of hex digits into bytes.</li>
            <li><strong>Compiler:</strong> run those new bytes on readable note commands.</li>
            <li><strong>Note program:</strong> run the resulting bytecode to import text into a note.</li>
          </ol>
          <p>
            <a href="https://github.com/oriansj/stage0" target="_blank" rel="noreferrer">Reference: oriansj/stage0</a>.
            Its hex0 stage inspired this exercise. The lab runs its own toy instructions, not Stage0 binaries.
          </p>
        </>
      ),
    },
    {
      title: "Build and run",
      body: Workbench,
      tasks: [
        { id: "import", text: "Import text into the note buffer", done: objective("imported") },
        { id: "fault", text: "Break the seed and observe the fault", done: objective("seed-fault") },
      ],
    },
    {
      title: "Draw the trust boundary",
      body: () => (
        <>
          <p>The two build steps used the same virtual machine. First it executed the seed; then it executed the compiler bytes that the seed wrote. It used neither a prebuilt compiler nor a prebuilt note program.</p>
          <p>In the workbench, compiling the same source twice gives the same note bytes: this build is deterministic. If you compile only <Code>paste</Code>, the new bytecode copies only the import text, replacing the old note.</p>
          <p>Matching bytes show that these inputs produced the same output, not that the toolchain is honest. Here we still trust the seed, the emulator and its UI, and the browser that runs them. The browser itself depends on the host platform.</p>
        </>
      ),
      quiz: {
        question: "Two runs give identical note bytecode. What does that establish?",
        options: ["The runs produced matching bytes", "The compiler cannot alter the meaning of the source", "The seed and browser no longer need to be trusted"],
        answer: 0,
        explain: "Two matching outputs demonstrate agreement for those runs. A faulty compiler can produce the same wrong bytes twice.",
      },
    },
  ],
};

export default lesson;
