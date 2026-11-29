import { describe, expect, it } from "vitest";
import { limits, runMachine } from "./machine";
import { compilerHex, corruptSeed, noteSource, seed } from "./programs";

const utf8 = (text: string) => new TextEncoder().encode(text);
const bytes = (...values: number[]) => Uint8Array.of(...values);
const empty = bytes();

function assemble(source = compilerHex, program = seed) {
  return runMachine(program, utf8(source));
}

function compile(source: string) {
  return runMachine(assemble().output, utf8(source));
}

describe("the bootstrap chain", () => {
  it("interprets pairs of hex digits in the seed VM, including mixed case and comments", () => {
    const result = assemble(" a ; 55 ignored\n F\t09\r\n 5b; comment at EOF");
    expect(result.output).toEqual(bytes(0xaf, 0x09, 0x5b));
    expect(result.trace.map((entry) => entry.op)).toContain("READ");
    expect(result.writes).toEqual([0xaf, 0x09, 0x5b].map((byte) => ({ pc: 0x40, byte })));
    expect(result.instructions).toBeGreaterThan(3);
  });

  it("produces the exact compiler bytes from annotated hex", () => {
    const reference = compilerHex.replace(/;[^\n]*/g, "").match(/[\da-f]{2}/g)!;
    expect(reference).toHaveLength(76);
    expect(assemble().output).toEqual(bytes(...reference.map((pair) => Number.parseInt(pair, 16))));
  });

  it("emits and runs exact note bytecode, preserving UTF-8 from both tapes", () => {
    const target = compile(noteSource).output;
    expect(target).toEqual(bytes(0x0d, 0x00, 0x0b, 0x0a, 0x02, 0x0d, 0x01, 0x00));
    const result = runMachine(target, utf8("Café"), utf8("New note 🗒️"));
    expect(result.output).toEqual(utf8("Café\nNew note 🗒️"));
    expect(compile(noteSource).output).toEqual(target);
  });

  it("changes runtime behavior when the readable source changes", () => {
    const target = compile("\npaste\n").output;
    expect(target).toEqual(bytes(0x0d, 0x01, 0x00));
    expect(runMachine(target, utf8("old"), utf8("new")).output).toEqual(utf8("new"));
    expect(compile("").output).toEqual(bytes(0x00));
  });

  it("changes the running compiler when its hex input changes", () => {
    const changed = compilerHex.replace("0b 01 02 06 40", "0b 00 02 06 40");
    const target = runMachine(assemble(changed).output, utf8("paste")).output;
    expect(target).toEqual(bytes(0x0d, 0x00, 0x00));
    expect(runMachine(target, utf8("old"), utf8("new")).output).toEqual(utf8("old"));
  });

  it("fails on the corrupted seed and produces no compiler", () => {
    expect(seed[0]).toBe(0x0b);
    expect(corruptSeed[0]).toBe(0xff);
    expect(corruptSeed.slice(1)).toEqual(seed.slice(1));
    expect(() => assemble(compilerHex, corruptSeed)).toThrow(/offset 00: Unknown opcode ff/);
    expect(assemble().output).not.toHaveLength(0);
  });

  it.each([["00 z1", "01"], ["aa f ; odd", "02"]])("rejects malformed compiler hex: %s", (input, code) => {
    expect(() => assemble(input)).toThrow(`code ${code}`);
  });

  it.each([["clear", "code 03"], ["pas", "got EOF"], ["keep paste", "code 04"]])(
    "rejects malformed note source: %s", (input, error) => expect(() => compile(input)).toThrow(error),
  );

  it("bounds execution, program size, input size and output size", () => {
    expect(() => runMachine(bytes(0x06, 0))).toThrow(/Instruction limit/);
    expect(() => runMachine(new Uint8Array(limits.program + 1))).toThrow(/Program exceeds/);
    expect(() => runMachine(bytes(0), empty, new Uint8Array(limits.input + 1))).toThrow(/input exceeds/);
    expect(() => runMachine(bytes(0x0d, 0, 0x0d, 1, 0), new Uint8Array(limits.output), bytes(1))).toThrow(/Output exceeds/);
  });

  it.each([
    [bytes(), "Empty program"],
    [bytes(0x06, 0xff), "outside the program"],
    [bytes(0x04, 1), "Missing operand"],
    [bytes(0x01), "without HALT"],
    [bytes(0x01, 0x02, 0), "outside one byte"],
    [bytes(0x0d, 2, 0), "Unknown input tape"],
  ])("rejects malformed bytecode (%s)", (program, error) => expect(() => runMachine(program)).toThrow(error));
});
