import { LEVELS } from './dims';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const PREFIX = 'NS1.';

/**
 * A city as one line of URL-safe text: for every occupied cell, a varint cell delta,
 * then run-length pairs (run, room) up the column ending in run 0.
 */
export function encodeTown(rooms: Uint8Array): string {
  const bytes: number[] = [];
  const varint = (n: number) => {
    while (n > 127) {
      bytes.push((n & 127) | 128);
      n >>>= 7;
    }
    bytes.push(n);
  };
  let prev = -1;
  for (let c = 0; c < rooms.length / LEVELS; c++) {
    const col = rooms.subarray(c * LEVELS, c * LEVELS + LEVELS);
    let top = LEVELS - 1;
    while (top >= 0 && !col[top]) top--;
    if (top < 0) continue;
    varint(c - prev);
    prev = c;
    for (let l = 0; l <= top; ) {
      let run = 1;
      while (l + run <= top && col[l + run] === col[l]) run++;
      bytes.push(run, col[l]!);
      l += run;
    }
    bytes.push(0);
  }
  let sum = 7;
  for (const b of bytes) sum = (sum * 31 + b) & 4095;
  bytes.push(sum & 63, sum >> 6);
  let out = PREFIX;
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i]! << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    const chars = Math.min(4, bytes.length - i + 1);
    for (let k = 0; k < chars; k++) out += ALPHABET[(n >> (18 - 6 * k)) & 63];
  }
  return out;
}

/** Null when the text is not a valid city code. */
export function decodeTown(text: string, cellCount: number): Uint8Array | null {
  // Remarks may follow the code.
  const body = text.trim().split(/\s/, 1)[0]!;
  if (!body.startsWith(PREFIX)) return null;
  const bytes: number[] = [];
  for (let i = PREFIX.length; i < body.length; i += 4) {
    let n = 0;
    let have = 0;
    for (let k = 0; k < 4; k++) {
      const ch = body[i + k];
      const v = ch === undefined ? 0 : ALPHABET.indexOf(ch);
      if (v < 0) return null;
      if (ch !== undefined) have++;
      n = (n << 6) | v;
    }
    for (let k = 0; k < have - 1; k++) bytes.push((n >> (16 - 8 * k)) & 255);
  }
  if (bytes.length < 2) return null;
  const hi = bytes.pop()!;
  const lo = bytes.pop()!;
  let sum = 7;
  for (const b of bytes) sum = (sum * 31 + b) & 4095;
  if ((sum & 63) !== lo || sum >> 6 !== hi) return null;

  const rooms = new Uint8Array(cellCount * LEVELS);
  let i = 0;
  let cell = -1;
  while (i < bytes.length) {
    let delta = 0;
    let shift = 0;
    let b: number;
    do {
      b = bytes[i++] ?? 0;
      delta |= (b & 127) << shift;
      shift += 7;
    } while (b & 128);
    cell += delta;
    if (cell >= cellCount) return null;
    let level = 0;
    for (;;) {
      const run = bytes[i++];
      if (run === undefined) return null;
      if (run === 0) break;
      const room = bytes[i++]!;
      if (level + run > LEVELS || room > 48) return null;
      rooms.fill(room, cell * LEVELS + level, cell * LEVELS + level + run);
      level += run;
    }
  }
  return rooms;
}
