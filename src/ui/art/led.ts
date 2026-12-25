/** 5 × 7 dot characters for the clock. */
const FONT: Record<string, readonly string[]> = {
  '0': ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['01110', '10001', '00001', '00110', '00001', '10001', '01110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '00100', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
  ':': ['0', '0', '1', '0', '1', '0', '0'],
};

/** Columns "hh:mm" takes up, with one dark column between characters. */
const COLUMNS = 25;

/** Dots as zero-length strokes: one path per state. */
export function ledDots(text: string): string {
  let d = '';
  let x = 0;
  for (const ch of text) {
    const rows = FONT[ch]!;
    rows.forEach((row, y) => {
      for (let i = 0; i < row.length; i++) if (row[i] === '1') d += `M${x + i + 1} ${y + 1}h0`;
    });
    x += rows[0]!.length + 1;
  }
  return d;
}

const unlit = (): string => {
  let d = '';
  for (let y = 1; y <= 7; y++) for (let x = 1; x <= COLUMNS; x++) d += `M${x} ${y}h0`;
  return d;
};

export const ledMarkup = (): string => `<svg class="led-clock" viewBox="0 0 ${COLUMNS + 1} 8" aria-hidden="true"><path class="off" d="${unlit()}"/><path class="on" d=""/></svg>`;
