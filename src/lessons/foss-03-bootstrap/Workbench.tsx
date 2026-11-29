import { useState } from "react";
import { os } from "../../os/api";
import { Button, Code, Field, TextArea } from "../../os/ui/kit";
import { hex, limits, runMachine, type MachineRun } from "./machine";
import { compilerHex, corruptSeed, noteSource, seed } from "./programs";

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
type Stage = 0 | 1 | 2;

function Bytes({ label, bytes, changed }: { label: string; bytes: Uint8Array; changed?: boolean }) {
  const text = Array.from(bytes, hex).join(" ");
  return (
    <div className="bootstrap-bytes">
      <span>{label} · {bytes.length} B</span>
      <pre aria-label={label}>{changed ? <><mark>{text.slice(0, 2)}</mark>{text.slice(2)}</> : text || "(empty)"}</pre>
    </div>
  );
}

function Trace({ run }: { run: MachineRun }) {
  const register = (value: number) => value === -1 ? "EOF" : hex(value);
  return (
    <details className="bootstrap-details">
      <summary>Trace · {run.instructions} instructions</summary>
      <p>Read {run.consumed[0]} B from tape 0 and {run.consumed[1]} B from tape 1; wrote {run.output.length} B.</p>
      {run.writes.length > 0 && <>
        <p>First {run.writes.length} writes, shown as instruction offset → output byte.</p>
        <pre>{run.writes.map(({ pc, byte }) => `${hex(pc)} → ${hex(byte)}`).join("\n")}</pre>
      </>}
      <p>First {run.trace.length} instructions, with the two registers shown before each instruction.</p>
      <pre>{["PC  OP      A   B", ...run.trace.map(({ pc, op, a, b }) =>
        `${hex(pc)}  ${op.padEnd(7)} ${register(a).padEnd(3)} ${register(b)}`)].join("\n")}</pre>
    </details>
  );
}

export function Workbench() {
  const [broken, setBroken] = useState(false);
  const [hexSource, setHexSource] = useState(compilerHex);
  const [source, setSource] = useState(noteSource);
  const [note, setNote] = useState("First line");
  const [incoming, setIncoming] = useState("");
  const [assembler, setAssembler] = useState<MachineRun>();
  const [compiler, setCompiler] = useState<MachineRun>();
  const [runtime, setRuntime] = useState<MachineRun>();
  const [fault, setFault] = useState<{ stage: Stage; message: string }>();
  const activeSeed = broken ? corruptSeed : seed;

  function invalidate(from: Stage) {
    if (from === 0) setAssembler(undefined);
    if (from <= 1) setCompiler(undefined);
    setRuntime(undefined);
    setFault((current) => current && current.stage < from ? current : undefined);
  }

  function run(stage: Stage) {
    invalidate(stage);
    try {
      if (stage === 0) {
        setAssembler(runMachine(activeSeed, encoder.encode(hexSource)));
      } else if (stage === 1 && assembler?.output.length) {
        setCompiler(runMachine(assembler.output, encoder.encode(source)));
      } else if (stage === 2 && compiler?.output.length) {
        const input = encoder.encode(incoming);
        const result = runMachine(compiler.output, encoder.encode(note), input);
        const next = decoder.decode(result.output);
        setRuntime(result);
        setNote(next);
        // Credit an actual import, not a click, empty input or a program that ignores tape 1.
        if (input.length && result.consumed[1] === input.length &&
            (next === incoming || next === `${note}\n${incoming}`)) {
          os.emit({ type: "custom", name: "foss:bootstrap:imported" });
        }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setFault({ stage, message });
      if (stage === 0 && broken && message === "At VM offset 00: Unknown opcode ff.") {
        os.emit({ type: "custom", name: "foss:bootstrap:seed-fault" });
      }
    }
  }

  const showFault = (stage: Stage) => fault?.stage === stage && <p className="bootstrap-fault" role="alert">{fault.message}</p>;

  return (
    <div className="bootstrap-workbench">
      <p>Build from top to bottom. Then break one seed byte and try assembling again. Restore it to rebuild. Leaving this step resets the workbench.</p>
      <section className="bootstrap-stage" aria-labelledby="bootstrap-seed">
        <h3 id="bootstrap-seed"><span>00</span> Seed → compiler</h3>
        <p>The seed reads compiler hex as text. For instance, the characters <Code>0</Code> and <Code>d</Code> become the single byte <Code>0d</Code>.</p>
        <details className="bootstrap-details" open={broken || undefined}>
          <summary>Inspect seed bytes and compiler hex</summary>
          <Bytes label="Seed bytes" bytes={activeSeed} changed={broken} />
          <Field label="Compiler hex source" hint={<span id="bootstrap-hex-hint">Spaces, tabs and line breaks are ignored. A semicolon starts a comment.</span>}>
            <TextArea mono rows={6} aria-label="Compiler hex source" aria-describedby="bootstrap-hex-hint" maxLength={limits.input} value={hexSource} onChange={(e) => { setHexSource(e.target.value); invalidate(0); }} />
          </Field>
          {hexSource !== compilerHex && <Button size="sm" onClick={() => { setHexSource(compilerHex); invalidate(0); }}>Restore compiler hex</Button>}
        </details>
        <div className="bootstrap-actions">
          <Button variant="primary" size="sm" onClick={() => run(0)}>Assemble compiler</Button>
          <Button size="sm" onClick={() => { setBroken(!broken); invalidate(0); }}>{broken ? "Restore seed byte" : "Break seed byte"}</Button>
        </div>
        {showFault(0)}
        {assembler && <><Bytes label="Compiler bytes" bytes={assembler.output} /><Trace run={assembler} /></>}
      </section>

      <section className="bootstrap-stage" aria-labelledby="bootstrap-compiler">
        <h3 id="bootstrap-compiler"><span>01</span> Compiler → note program</h3>
        <p>The compiler reads one command per line. <Code>keep</Code> copies the note, <Code>break</Code> adds a newline, and <Code>paste</Code> copies the import text.</p>
        <Field label="Note source" hint={<span id="bootstrap-source-hint">Compile twice and compare the bytes. Then try just paste and compare again.</span>}>
          <TextArea mono rows={3} aria-label="Note source" aria-describedby="bootstrap-source-hint" maxLength={limits.input} value={source} onChange={(e) => { setSource(e.target.value); invalidate(1); }} />
        </Field>
        <Button variant="primary" size="sm" disabled={!assembler?.output.length} onClick={() => run(1)}>Compile note program</Button>
        {showFault(1)}
        {compiler && <><Bytes label="Note program bytes" bytes={compiler.output} /><Trace run={compiler} /></>}
      </section>

      <section className="bootstrap-stage" aria-labelledby="bootstrap-pad">
        <h3 id="bootstrap-pad"><span>02</span> Note program → note buffer</h3>
        <p>Type some import text and run the bytecode. The VM gets these two text buffers as input. Its output replaces the note; nothing is saved to disk.</p>
        <Field label="Note buffer">
          <TextArea rows={3} maxLength={limits.input} value={note} onChange={(e) => { setNote(e.target.value); invalidate(2); }} />
        </Field>
        <Field label="Import text">
          <TextArea rows={2} maxLength={limits.input} value={incoming} onChange={(e) => { setIncoming(e.target.value); invalidate(2); }} />
        </Field>
        <Button variant="primary" size="sm" disabled={!compiler?.output.length} onClick={() => run(2)}>Run note program</Button>
        {showFault(2)}
        {runtime && <><p className="bootstrap-result" role="status">Note buffer updated · {runtime.output.length} B</p><Trace run={runtime} /></>}
      </section>
    </div>
  );
}
