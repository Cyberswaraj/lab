// Stage 0: the only executable shipped with the workbench. Addresses are hex byte offsets.
export const seed = Uint8Array.of(
  0x0b, 0xff, 0x09, // 00: mark B empty (ff).
  0x01, 0x03, 0x4b, 0x04, 0x3b, 0x29, // 03: read; at EOF finish; on ';' skip the comment.
  0x04, 0x20, 0x03, 0x04, 0x09, 0x03, 0x04, 0x0a, 0x03, 0x04, 0x0d, 0x03, // 09: skip space/tab/LF/CR.
  0x05, 0x30, 0x27, 0x05, 0x3a, 0x31, 0x05, 0x41, 0x27, // 15: digits '0'–'9'.
  0x05, 0x47, 0x35, 0x05, 0x61, 0x27, 0x05, 0x67, 0x39, // 1e: letters 'A'–'F' or 'a'–'f'.
  0x0e, 0x01, // 27: invalid digit.
  0x01, 0x03, 0x4b, 0x04, 0x0a, 0x03, 0x06, 0x29, // 29: skip to LF or EOF.
  0x07, 0xd0, 0x06, 0x3b, // 31: ASCII digit to nibble (subtract 0x30).
  0x07, 0xc9, 0x06, 0x3b, // 35: uppercase letter to nibble (subtract 0x37).
  0x07, 0xa9, // 39: lowercase letter to nibble (subtract 0x57).
  0x09, 0x04, 0xff, 0x46, 0x0a, 0x02, 0x0b, 0xff, 0x09, 0x06, 0x03, // 3b: if B held the high nibble, combine and write the byte.
  0x09, 0x08, 0x09, 0x06, 0x03, // 46: otherwise shift the new nibble left and save it in B.
  0x09, 0x04, 0xff, 0x51, 0x0e, 0x02, // 4b: reject an unpaired digit at EOF.
  0x00, // 51: halt.
);

// Stage 1 source, NOT executable until the VM runs the seed on this text.
export const compilerHex = `; Read the first letter of a line, or finish at EOF.
01 03 48 04 0a 00 04 6b 11 04 70 1f 04 62 2f 0e 03
; keep: check 'eep', then emit DRAIN 0.
0c 65 0c 65 0c 70 0b 0d 02 0b 00 02 06 40
; paste: check 'aste', then emit DRAIN 1.
0c 61 0c 73 0c 74 0c 65 0b 0d 02 0b 01 02 06 40
; break: check 'reak', then emit SET 0a and WRITE.
0c 72 0c 65 0c 61 0c 6b 0b 0b 02 0b 0a 02 0b 02 02
; Require a newline between keywords.
01 03 48 04 0a 00 0e 04
; Emit HALT, then stop the compiler.
0b 00 02 00`;

export const noteSource = "keep\nbreak\npaste";
export const corruptSeed = Uint8Array.of(0xff, ...seed.subarray(1));
