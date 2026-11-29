# Bootstrappable Builds: toy VM reference

The starting executable is the 82-byte `seed` in `programs.ts`. It reads ASCII hex text (including `;` comments), joins each pair of nibbles, and writes the resulting bytes. Execute those bytes in the same machine with the note source as input: they act as a compiler that emits the note program. Execute that last byte stream with the note buffer and import text on separate input tapes. There is no host-side parser, compiler or prebuilt note program in this path. The workbench only encodes/decodes text, passes bytes between invocations, and displays the results.

| Stage | Program | Inputs | Output with defaults |
|---|---|---|---|
| 0 | Shipped seed bytes | Annotated compiler hex | 76-byte compiler |
| 1 | Stage 0 output | `keep`, `break`, `paste` (one per line) | `0d 00 0b 0a 02 0d 01 00` |
| 2 | Stage 1 output | Tape 0: note; tape 1: import | Original note, LF, imported text |

The seed tracks a pending high nibble in register B (`ff` means none). It converts ASCII digits to numbers 0–15 with modular addition. It shifts the first digit left four bits; for the second it ORs the two parts and writes a byte. It rejects stray characters (code `01`) and an unpaired digit at EOF (code `02`). The compiler accepts exact lowercase commands, LF separators, and an optional final LF. Empty lines are ignored. `keep` emits `0d 00`, `paste` emits `0d 01`, and `break` emits `0b 0a 02`. It always ends its output with `00`. Tape copies consume their input, so a second `paste` in the same run has nothing left to copy.

## Bytecode

Each run starts at PC 0 with A and B both zero, the read-only input tapes rewound, and an empty output tape. Each opcode or operand is one byte. Jump targets are absolute byte offsets. A read at end of tape returns the sentinel −1 (not `ff`). Name and grammar recognition are in the stage programs, not the VM.

| Hex | Opcode | Operands | Effect |
|---|---|---|---|
| `00` | HALT | — | Return output |
| `01` | READ | — | Read one byte from tape 0 into A |
| `02` | WRITE | — | Append A (must be a byte) to output |
| `03` | JEOF | target | Jump if A holds EOF |
| `04` | JEQ | byte, target | Jump if A equals the byte |
| `05` | JLT | byte, target | Jump if A is a byte below the operand |
| `06` | JMP | target | Jump unconditionally |
| `07` | ADD | byte | Add to A modulo 256 |
| `08` | SHL4 | — | Shift A four places left, keep low eight bits |
| `09` | SWAP | — | Exchange A and B |
| `0a` | OR | — | Set A to A bitwise-OR B |
| `0b` | SET | byte | Set A to the byte |
| `0c` | EXPECT | byte | Read tape 0 into A; fault unless A equals the byte |
| `0d` | DRAIN | tape (0 or 1) | Copy the unread part of that tape to output |
| `0e` | FAIL | code | Stop with the supplied error code and discard output |

Every run is capped at 256 bytes of code, 2,048 bytes per input tape, 2,048 output bytes and 32,768 instructions. `DRAIN` is one instruction that can copy at most one bounded tape. Faults never publish partial results. The VM cannot access a filesystem, network, shell or JavaScript evaluator; its instructions have no host-call mechanism. The note buffer is local to the lesson step and is not persisted.

## Trust and scope

Stage0’s Hex0 assembler inspired the hex-to-binary starting point.[1] This is an independently written teaching VM and does not execute or reproduce Stage0. The trust boundary includes the seed, browser, emulator/UI, and the platform beneath the browser. Identical output is reproducibility evidence, not evidence that that base is correct.

## Verification

Run the Vitest unit tests with `pnpm test`. For the browser path, start `vite --host 127.0.0.1 --port 3023 --strictPort` and run `node --test src/lessons/foss-03-bootstrap/workbench.e2e.mjs` with Playwright Core installed. An absolute `PLAYWRIGHT_MODULE` and `CHROMIUM_EXECUTABLE` may be supplied. `BOOTSTRAP_ISOLATED=1` supplies the FOSS 101 course mapping in the test browser only when testing this branch before the course-registration commit. Leave it off to test the integrated registration.

## Sources

1. [oriansj/stage0 project README: Hex0](https://github.com/oriansj/stage0#hex0)
