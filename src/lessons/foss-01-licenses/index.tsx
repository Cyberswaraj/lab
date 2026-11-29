import { hexToBytes } from "@noble/hashes/utils.js";
import { useState } from "react";
import license from "../../../LICENSE?raw";
import { ArtifactDownload } from "../../content/foss/ArtifactDownload";
import { build, compare, digest, environments, publisherArtifact, releaseSource, run } from "../../content/foss/build";
import { os, useProfile } from "../../os/api";
import type { Lesson } from "../../os/types";
import { Button } from "../../os/ui/kit";

const patchedMessage = "Namaste, Lab!";
const patchedEvent = "foss:license:ran-required-patch";
const viewSource = 'print "Hello from View Only!"';
const recipe = { freezeTime: true, normalizePath: true };
const editions = {
  closed: { label: "Closed — binary only", terms: "Use the published copy. The publisher does not supply the source." },
  view: { label: "Source-available — view only", terms: "Use the published copy and read the source. These example terms do not grant permission to modify or redistribute it." },
  open: { label: "Open source — MIT", terms: "Use, study, modify and share this edition. Keep the copyright and permission notices when sharing copies or substantial portions." },
};
type Edition = keyof typeof editions;

function releaseFor(edition: Edition) {
  if (edition === "open") return publisherArtifact();
  if (edition === "view") return build(viewSource, environments[0], recipe);
  return hexToBytes("4c414201011912313733353638393630300a2f7372632f68656c6c6f2d6c616248656c6c6f2066726f6d20436c6f73656421");
}

function LicenseWorkbench() {
  const [edition, setEdition] = useState<Edition>("closed");
  const [source, setSource] = useState(releaseSource);
  const [artifact, setArtifact] = useState<Uint8Array>();
  const [output, setOutput] = useState<string>();
  const [error, setError] = useState("");
  const resetBuild = () => { setArtifact(undefined); setOutput(undefined); setError(""); };

  return (
    <div className="foss-workbench">
      <label>Edition
        <select value={edition} onChange={(e) => { setEdition(e.target.value as Edition); resetBuild(); }}>
          {Object.entries(editions).map(([id, { label }]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
      <p>{editions[edition].terms}</p>
      {edition === "open" && <details><summary>Read the MIT license</summary><pre>{license}</pre></details>}
      {edition !== "closed" && (
        <label>Toy source
          <textarea rows={2} maxLength={100} readOnly={edition === "view"} value={edition === "view" ? viewSource : source}
            onChange={(e) => { setSource(e.target.value); resetBuild(); }} spellCheck={false} />
        </label>
      )}
      <div className="foss-actions">
        <Button onClick={() => setOutput(run(releaseFor(edition)))}>Run published copy</Button>
        {edition === "open" && <>
          <Button onClick={() => {
            resetBuild();
            try { setArtifact(build(source, environments[0], recipe)); }
            catch (problem) { setError((problem as Error).message); }
          }}>Build your copy</Button>
          <Button disabled={!artifact} onClick={() => {
            if (!artifact) return;
            const message = run(artifact);
            setOutput(message);
            if (message === patchedMessage && !compare(artifact, publisherArtifact()).sameBytes) {
              os.emit({ type: "custom", name: patchedEvent });
            }
          }}>Run your build</Button>
        </>}
      </div>
      {error && <p role="alert" className="foss-bad">{error}</p>}
      {artifact && <>
        <p>{artifact.length} bytes · SHA-256 <code className="foss-digest">{digest(artifact)}</code></p>
        <div className="foss-actions"><ArtifactDownload bytes={artifact} filename="hello-lab-patched.lab" label="Download your build" /></div>
      </>}
      {output !== undefined && <p role="status">Program printed: <code>{output}</code></p>}
    </div>
  );
}

function Practice() {
  const profile = useProfile();
  return <>
    <p>Run the closed copy. Switch to the source-available edition and read its source and terms. What can you do there that you couldn’t do in the closed edition?</p>
    <p>Now switch to <strong>Open source — MIT</strong>. Change the line to <code>print "{patchedMessage}"</code>, build your copy, then run it. The runner reads the built bytes, not the editor.</p>
    <LicenseWorkbench key={profile.id} />
    <p>These are classroom editions. The controls model what each publisher supplies and permits; real license terms aren’t enforced by a grey button.</p>
  </>;
}

const lesson: Lesson = {
  course: "foss-101",
  order: 1,
  id: "foss-01-licenses",
  title: "Who gets to change the code?",
  summary: "Inspect three editions and patch, build and run the MIT-licensed one.",
  steps: [
    {
      title: "Access is not permission",
      body: () => <>
        <p><strong>Source code</strong> is the form people edit. A <strong>build</strong> turns it into an artifact the computer can run. Getting that artifact doesn’t tell you which rights came with it.</p>
        <ul>
          <li><strong>Closed source:</strong> the publisher doesn’t give you the source.</li>
          <li><strong>Source-available:</strong> you can see the source, but the terms can restrict what you do with it. Read them.</li>
          <li><strong>Free and open-source software (FOSS):</strong> its license lets anyone use, study, modify and share it, subject to the license conditions. Free is about freedom, not price.</li>
        </ul>
      </>,
      quiz: {
        question: "A project posts its source, but forbids sharing modified copies. What is it?",
        options: ["Source-available", "Open source once published", "Closed source until it’s free of charge"],
        answer: 0,
        explain: "Reading source is not the same as having permission to share a changed copy.",
      },
    },
    {
      title: "Inspect, patch, rebuild",
      body: Practice,
      tasks: [{
        id: "run-patch",
        text: <>Build and run your copy so it prints <code>{patchedMessage}</code></>,
        hint: "Select the MIT edition, edit the print line, then use Build your copy and Run your build.",
        done: (event) => event.type === "custom" && event.name === patchedEvent,
      }],
    },
  ],
};

export default lesson;
