// Lab VM, not a native CPU emulator. See README.md for the byte-level contract.
export const limits = { program: 256, input: 2048, output: 2048, instructions: 32768 } as const;
const names = ["HALT", "READ", "WRITE", "JEOF", "JEQ", "JLT", "JMP", "ADD", "SHL4", "SWAP", "OR", "SET", "EXPECT", "DRAIN", "FAIL"];
const eof = -1;
const none = new Uint8Array();

export function hex(byte: number): string {
  return byte.toString(16).padStart(2, "0");
}

export interface TraceEntry {
  pc: number;
  op: string;
  a: number;
  b: number;
}

export interface MachineRun {
  output: Uint8Array;
  instructions: number;
  consumed: [number, number];
  trace: TraceEntry[];
  writes: { pc: number; byte: number }[];
}

/** Execute only the supplied bytecode. No host callbacks, state, or access beyond the two input tapes. */
export function runMachine(program: Uint8Array, input = none, secondInput = none): MachineRun {
  if (!program.length) throw new Error("Empty program.");
  if (program.length > limits.program) throw new Error(`Program exceeds ${limits.program} bytes.`);
  if (input.length > limits.input || secondInput.length > limits.input) throw new Error(`An input exceeds ${limits.input} bytes.`);

  let pc = 0;
  let at = 0;
  let a = 0;
  let b = 0;
  const consumed: [number, number] = [0, 0];
  const tapes = [input, secondInput] as const;
  const out: number[] = [];
  const trace: TraceEntry[] = [];
  const writes: MachineRun["writes"] = [];

  function fault(message: string): never {
    throw new Error(`At VM offset ${hex(at)}: ${message}`);
  }
  function operand() {
    if (pc >= program.length) fault("Missing operand.");
    return program[pc++];
  }
  function read(tape: 0 | 1) {
    return consumed[tape] < tapes[tape].length ? tapes[tape][consumed[tape]++] : eof;
  }
  function write(value: number) {
    if (value < 0 || value > 255) fault("Cannot write a value outside one byte.");
    if (out.length >= limits.output) fault(`Output exceeds ${limits.output} bytes.`);
    if (writes.length < 8) writes.push({ pc: at, byte: value });
    out.push(value);
  }
  function branch(target: number) {
    if (target >= program.length) fault(`Jump target ${hex(target)} is outside the program.`);
    pc = target;
  }

  for (let instructions = 1; instructions <= limits.instructions; instructions++) {
    at = pc;
    if (pc >= program.length) fault("Reached the end without HALT.");
    const op = program[pc++];
    if (trace.length < 16) trace.push({ pc: at, op: names[op] ?? "UNKNOWN", a, b });
    switch (op) {
      case 0x00: return { output: Uint8Array.from(out), instructions, consumed, trace, writes };
      case 0x01: a = read(0); break;
      case 0x02: write(a); break;
      case 0x03: { const target = operand(); if (a === eof) branch(target); break; }
      case 0x04: { const value = operand(); const target = operand(); if (a === value) branch(target); break; }
      case 0x05: { const value = operand(); const target = operand(); if (a !== eof && a < value) branch(target); break; }
      case 0x06: branch(operand()); break;
      case 0x07: { const value = operand(); a = (a + value) & 0xff; break; }
      case 0x08: a = (a << 4) & 0xff; break;
      case 0x09: [a, b] = [b, a]; break;
      case 0x0a: a |= b; break;
      case 0x0b: a = operand(); break;
      case 0x0c: {
        const expected = operand();
        const offset = consumed[0];
        a = read(0);
        if (a !== expected) fault(`Expected byte ${hex(expected)} at input offset ${offset}, got ${a === eof ? "EOF" : hex(a)}.`);
        break;
      }
      case 0x0d: {
        const tape = operand();
        if (tape !== 0 && tape !== 1) fault(`Unknown input tape ${hex(tape)}.`);
        for (let value = read(tape); value !== eof; value = read(tape)) write(value);
        break;
      }
      case 0x0e: fault(`Program rejected input (code ${hex(operand())}, ${consumed[0]} bytes read).`);
      default: fault(`Unknown opcode ${hex(op)}.`);
    }
  }
  return fault(`Instruction limit (${limits.instructions}) reached.`);
}
