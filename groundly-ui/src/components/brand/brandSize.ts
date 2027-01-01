/** Height of the mark's brackets in its 48-unit drawing, so the brackets can match the capitals. */
const MARK_BRACKETS = 26;
const MARK_BOX = 48;

/** The mark size whose brackets are exactly as tall as the name's capitals, for side by side use. */
export function markSizeFor(capHeight: number) {
  return Math.round(((capHeight * MARK_BOX) / MARK_BRACKETS) * 10) / 10;
}
