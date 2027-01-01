import { useCallback, useEffect, useRef, useState } from "react";
import { GLYPHS, NAME_DOT } from "./glyphs";

/** When the splash starts to fade on its own, and how long the fade takes, in milliseconds. */
const LEAVE_AT_MS = 3200;
const LEAVE_FOR_MS = 520;
/** With reduced motion the still logo shows briefly instead. */
const STILL_FOR_MS = 700;

/*
 * The mark and the name share one drawing. The mark's brackets are scaled to the height of the
 * name's capitals and sit on the same centre line; the name starts where the lockup in the app
 * puts it, so the splash ends exactly on the logo people see everywhere else.
 */
const MARK_SCALE = 30.04 / 26;
const MARK_SHIFT = 10.43 - 11 * MARK_SCALE;
const NAME_LEFT = 73.7;
const SOURCE_DOT = { cx: 24 * MARK_SCALE, cy: 24 * MARK_SCALE + MARK_SHIFT, r: 4.4 * MARK_SCALE };
const LANDING = { cx: NAME_DOT.cx + NAME_LEFT, cy: NAME_DOT.cy, r: NAME_DOT.r };
/** Trailing copies of the travelling dot, each a little smaller and fainter. */
const TRAIL = [0.55, 0.32, 0.16];

interface SignInSplashProps {
  onDone: () => void;
}

/**
 * The short opening after a sign-in: the brackets draw, the source dot breathes in, the name comes
 * into focus, and the dot travels into the name to become its o. A tap or any key skips it.
 */
export function SignInSplash({ onDone }: SignInSplashProps) {
  const [leaving, setLeaving] = useState(false);
  const finished = useRef(false);

  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    onDone();
  }, [onDone]);

  const leave = useCallback(() => setLeaving(true), []);

  useEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(leave, still ? STILL_FOR_MS : LEAVE_AT_MS);
    window.addEventListener("keydown", leave);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", leave);
    };
  }, [leave]);

  useEffect(() => {
    if (!leaving) return undefined;
    const timer = window.setTimeout(finish, LEAVE_FOR_MS);
    return () => window.clearTimeout(timer);
  }, [leaving, finish]);

  return (
    <div className={`splash${leaving ? " is-leaving" : ""}`} role="presentation" aria-hidden="true" onPointerDown={leave}>
      <svg className="splash-lockup" viewBox="9 1.45 229 48">
        <circle className="splash-halo" cx={SOURCE_DOT.cx} cy={SOURCE_DOT.cy} r={SOURCE_DOT.r} />
        <g transform={`translate(0 ${MARK_SHIFT}) scale(${MARK_SCALE})`}>
          <path className="splash-bracket" d="M18 11H12V37H18" />
          <path className="splash-bracket" d="M30 11H36V37H30" />
        </g>
        <circle className="splash-dot splash-source" cx={SOURCE_DOT.cx} cy={SOURCE_DOT.cy} r={SOURCE_DOT.r} />
        <g transform={`translate(${NAME_LEFT} 0)`}>
          {GLYPHS.map((d, index) => (
            // The letters never change order, so their place is a stable key.
            <path key={index} className={`splash-letter splash-letter-${index}`} d={d} />
          ))}
        </g>
        <circle className="splash-ripple" cx={LANDING.cx} cy={LANDING.cy} r={LANDING.r} />
        <circle className="splash-dot splash-landing" cx={LANDING.cx} cy={LANDING.cy} r={LANDING.r} />
        {TRAIL.map((strength, index) => (
          <circle
            key={strength}
            className={`splash-dot splash-traveller splash-trail-${index + 1}`}
            cx={SOURCE_DOT.cx}
            cy={SOURCE_DOT.cy}
            r={SOURCE_DOT.r * (1 - (index + 1) * 0.14)}
            fillOpacity={strength}
          />
        ))}
        <circle className="splash-dot splash-traveller" cx={SOURCE_DOT.cx} cy={SOURCE_DOT.cy} r={SOURCE_DOT.r} />
      </svg>
    </div>
  );
}
