import { useState } from "react";
import { ArtifactDownload } from "../../content/foss/ArtifactDownload";
import {
  build, compare, digest, environments, inspect, publisherArtifact, releaseEpoch, releasePath, releaseSource, run, type Recipe,
} from "../../content/foss/build";
import { os, useProfile } from "../../os/api";
import type { Lesson } from "../../os/types";
import { Button } from "../../os/ui/kit";

const mismatchEvent = "foss:rebuild:raw-mismatch";
const matchEvent = "foss:rebuild:publisher-match";
const runEvent = "foss:rebuild:ran-verified";
const publisher = publisherArtifact();
type Builder = typeof environments[number]["name"];
type Comparison = { pair: ReturnType<typeof compare>; withPublisher: boolean };

function BuildWorkbench() {
  const [recipe, setRecipe] = useState<Recipe>({ freezeTime: false, normalizePath: false });
  const [artifacts, setArtifacts] = useState<Partial<Record<Builder, Uint8Array>>>({});
  const [comparison, setComparison] = useState<Comparison>();
  const [output, setOutput] = useState<string>();
  const [a, b] = environments.map((env) => artifacts[env.name]);

  function changeRecipe(field: keyof Recipe, value: boolean) {
    setRecipe({ ...recipe, [field]: value });
    setArtifacts({});
    setComparison(undefined);
    setOutput(undefined);
  }

  return (
    <div className="foss-workbench">
      <p>Release source: <code>{releaseSource}</code></p>
      <p>Both builders use Lab Print 1.0 and the same source. Their local clocks and checkout folders differ.</p>
      <label><input type="checkbox" checked={recipe.freezeTime} onChange={(e) => changeRecipe("freezeTime", e.target.checked)} /> Freeze timestamp at <code>{releaseEpoch}</code> (seconds since the Unix epoch)</label>
      <label><input type="checkbox" checked={recipe.normalizePath} onChange={(e) => changeRecipe("normalizePath", e.target.checked)} /> Normalize build path to <code>{releasePath}</code></label>
      {environments.map((env, i) => {
        const artifact = artifacts[env.name];
        const meta = artifact && inspect(artifact);
        return (
          <div className="foss-builder" key={env.name}>
            <h3>{env.name}</h3>
            <p>Local inputs: <code>{env.epoch}</code> · <code>{env.path}</code></p>
            {artifact && meta && <p>Written to the artifact: <code>{meta.epoch}</code> · <code>{meta.path}</code></p>}
            {artifact && <p>{artifact.length} bytes · SHA-256 <code className="foss-digest">{digest(artifact)}</code></p>}
            <div className="foss-actions">
              <Button onClick={() => {
                setArtifacts((previous) => ({ ...previous, [env.name]: build(releaseSource, env, recipe) }));
                setComparison(undefined);
                setOutput(undefined);
              }}>Build on {env.name}</Button>
              {artifact && <ArtifactDownload bytes={artifact} filename={`hello-lab-builder-${i === 0 ? "a" : "b"}.lab`} label={`Download ${env.name}`} />}
            </div>
          </div>
        );
      })}
      <div className="foss-builder">
        <h3>Publisher release</h3>
        <p>{publisher.length} bytes · SHA-256 <code className="foss-digest">{digest(publisher)}</code></p>
        <div className="foss-actions">
          <ArtifactDownload bytes={publisher} filename="hello-lab-release.lab" label="Download publisher release" />
        </div>
      </div>
      <div className="foss-actions">
        <Button disabled={!a || !b} onClick={() => {
          if (!a || !b) return;
          const pair = compare(a, b);
          const aCheck = compare(a, publisher);
          const bCheck = compare(b, publisher);
          const withPublisher = aCheck.sameBytes && aCheck.sameSha256 && bCheck.sameBytes && bCheck.sameSha256;
          setComparison({ pair, withPublisher });
          if (!recipe.freezeTime && !recipe.normalizePath && !pair.sameBytes && !pair.sameSha256) {
            os.emit({ type: "custom", name: mismatchEvent });
          }
          if (withPublisher) os.emit({ type: "custom", name: matchEvent });
        }}>Compare artifacts</Button>
        <Button disabled={!comparison?.withPublisher} onClick={() => {
          if (!a || !comparison?.withPublisher) return;
          setOutput(run(a));
          os.emit({ type: "custom", name: runEvent });
        }}>Run verified build</Button>
      </div>
      {comparison && <div role="status">
        <p>Builders’ SHA-256 values {comparison.pair.sameSha256 ? "match" : "differ"}. Their bytes {comparison.pair.sameBytes ? "match" : "differ"}.</p>
        {comparison.withPublisher
          ? <p className="foss-good">Both builds match the publisher byte for byte.</p>
          : <p className="foss-bad">The builds do not both match the publisher.</p>}
      </div>}
      {output !== undefined && <p role="status">Builder A printed: <code>{output}</code></p>}
    </div>
  );
}

function Practice() {
  const profile = useProfile();
  return <>
    <ol>
      <li>Leave both boxes unchecked. Build on A and B, then compare. Look at the timestamp and path inside each artifact.</li>
      <li>Freeze just the timestamp and rebuild both. Compare again: the paths still differ.</li>
      <li>Normalize the path too. Rebuild both, compare with the publisher and run the verified bytes.</li>
    </ol>
    <BuildWorkbench key={profile.id} />
  </>;
}

const lesson: Lesson = {
  course: "foss-101",
  order: 2,
  id: "foss-02-reproducible-builds",
  title: "Reproducible builds",
  summary: "Build on two workstations and fix hidden inputs until both artifacts match the release.",
  steps: [
    {
      title: "Same source, different bytes",
      body: () => <>
        <p>A build is <strong>reproducible</strong> if independent builders can use the same source, instructions and specified environment to produce identical bytes.</p>
        <p>Something can run exactly the same and still have different bytes. This toy compiler writes two bits of build information into every artifact: the timestamp and the local source directory. Neither changes what the program prints.</p>
        <p>Use SHA-256, a fingerprint of the whole file, as a quick comparison. A different fingerprint proves the bytes differ. This lab also compares the bytes directly.</p>
      </>,
    },
    {
      title: "Rebuild and compare",
      body: Practice,
      tasks: [
        { id: "raw-mismatch", text: "Compare the two unfixed builds and see the mismatch", done: (e) => e.type === "custom" && e.name === mismatchEvent },
        { id: "match-publisher", text: "Make both builds match the publisher’s bytes", done: (e) => e.type === "custom" && e.name === matchEvent },
        { id: "run-verified", text: "Run a verified artifact", done: (e) => e.type === "custom" && e.name === runEvent },
      ],
    },
    {
      title: "What did you verify?",
      body: () => <>
        <p>The release bytes match what this source and these build instructions produce. That doesn’t say the code is safe, the toolchain trustworthy, or the publisher authentic. You still need to know where the release and recipe came from.</p>
        <p>Real projects may also pin compiler and dependency versions, control file order or locale, and use <code>SOURCE_DATE_EPOCH</code> to communicate a fixed timestamp to tools that support it.</p>
      </>,
      quiz: {
        question: "What does a matching independent build establish?",
        options: ["The program has no bugs", "The release came from a trusted signer", "The recipe reproduces those bytes"],
        answer: 2,
        explain: "Matching bytes are evidence for the build result, not a safety audit or proof of publisher identity.",
      },
    },
  ],
};

export default lesson;
