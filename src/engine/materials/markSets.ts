/** Written by tools/assets/surfaces/marks.py: sheets of each decal kind, variants along each side of a sheet, and the metres across one if it repeats sideways. */
export const MARK_SETS = {
  leak: { first: 0, sheets: 5, side: 1, across: 2.6 },
  rust: { first: 5, sheets: 4, side: 1, across: 0 },
  crack: { first: 9, sheets: 3, side: 1, across: 0 },
  patch: { first: 12, sheets: 2, side: 1, across: 0 },
  oil: { first: 14, sheets: 2, side: 1, across: 0 },
  tyre: { first: 16, sheets: 1, side: 1, across: 0 },
  poster: { first: 17, sheets: 3, side: 2, across: 0 },
  flyers: { first: 20, sheets: 2, side: 1, across: 0 },
  stickers: { first: 22, sheets: 1, side: 2, across: 0 },
  tag: { first: 23, sheets: 4, side: 2, across: 0 },
  line: { first: 27, sheets: 1, side: 1, across: 1.6 },
  arrow: { first: 28, sheets: 1, side: 1, across: 0 },
  stop: { first: 29, sheets: 1, side: 1, across: 0 },
  grime: { first: 30, sheets: 3, side: 1, across: 2.6 },
  hands: { first: 33, sheets: 1, side: 2, across: 0 },
  moss: { first: 34, sheets: 2, side: 1, across: 0 },
  puddle: { first: 36, sheets: 2, side: 1, across: 0 },
} as const;
export const MARK_SHEETS = 38;
