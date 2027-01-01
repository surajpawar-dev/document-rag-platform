import { GLYPHS, NAME_BOX as BOX, NAME_CAP_HEIGHT as CAP_HEIGHT, NAME_DOT } from "./glyphs";

interface WordmarkProps {
  /** Height of the capital letters in pixels; the box and width follow. */
  capHeight?: number;
  className?: string;
}

/** The Groundly name, with the o drawn as the cite dot from the mark. */
export function Wordmark({ capHeight = 14, className }: WordmarkProps) {
  const height = Math.round(((capHeight * BOX.height) / CAP_HEIGHT) * 10) / 10;
  const width = Math.round(((height * BOX.width) / BOX.height) * 10) / 10;
  return (
    <svg
      className={["wordmark", className ?? ""].filter(Boolean).join(" ")}
      viewBox={`${BOX.x} ${BOX.y} ${BOX.width} ${BOX.height}`}
      height={height}
      width={width}
      role="img"
      aria-label="Groundly"
    >
      {GLYPHS.map((d, index) => (
        // The letters never change order, so their place is a stable key.
        <path key={index} className="wordmark-ink" d={d} />
      ))}
      <circle className="wordmark-dot" cx={NAME_DOT.cx} cy={NAME_DOT.cy} r={NAME_DOT.r} />
    </svg>
  );
}
