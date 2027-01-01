import { useEffect, useRef, useState } from "react";

/** Longest loop of the thinking animation, used if the browser never reports the loop ending. */
const LOOP_MS = 1700;

interface CiteMarkProps {
  size?: number;
  /** Plays the loader. When it turns off, the current loop finishes so the mark settles cleanly. */
  thinking?: boolean;
  className?: string;
  /** Names the mark for screen readers. Left out, the mark is decorative. */
  title?: string;
}

/**
 * The Groundly mark: a source dot held in citation brackets. While thinking, the brackets open and
 * the dot becomes three typing dots, then it closes back to the still mark.
 */
export function CiteMark({ size = 24, thinking = false, className, title }: CiteMarkProps) {
  const [playing, setPlaying] = useState(thinking);
  const wantsToPlay = useRef(thinking);

  useEffect(() => {
    wantsToPlay.current = thinking;
    if (thinking) {
      setPlaying(true);
      return undefined;
    }
    const timer = window.setTimeout(() => setPlaying(false), LOOP_MS);
    return () => window.clearTimeout(timer);
  }, [thinking]);

  const classes = ["cite-mark", playing ? "is-thinking" : "", className ?? ""].filter(Boolean).join(" ");
  return (
    <svg
      className={classes}
      width={size}
      height={size}
      viewBox="0 0 48 48"
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      onAnimationIteration={() => {
        if (!wantsToPlay.current) setPlaying(false);
      }}
    >
      <path className="cite-br cite-br-l" d="M18 11H12V37H18" />
      <path className="cite-br cite-br-r" d="M30 11H36V37H30" />
      <circle className="cite-dot cite-dot-l" cx="24" cy="24" r="2.8" />
      <circle className="cite-dot cite-dot-r" cx="24" cy="24" r="2.8" />
      <circle className="cite-dot cite-dot-c" cx="24" cy="24" r="4.4" />
    </svg>
  );
}
