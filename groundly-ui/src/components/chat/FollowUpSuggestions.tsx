import { useEffect, useRef, useState } from "react";

const suggestions = ["Show source-only evidence", "Turn this into an executive summary", "What should I verify next?"];

/** Which ends of the strip have more suggestions past them, so those edges fade. */
type Overflow = "none" | "end" | "start" | "both";

function overflowOf(strip: HTMLElement): Overflow {
  const more = strip.scrollWidth - strip.clientWidth;
  if (more <= 1) return "none";
  const before = strip.scrollLeft > 1;
  const after = strip.scrollLeft < more - 1;
  if (before && after) return "both";
  return before ? "start" : "end";
}

export function FollowUpSuggestions({ onSelect }: { onSelect: (question: string) => void }) {
  const stripRef = useRef<HTMLDivElement>(null);
  const [overflow, setOverflow] = useState<Overflow>("none");

  // On a narrow screen the suggestions run past the edge; fading that edge shows the strip scrolls.
  useEffect(() => {
    const strip = stripRef.current;
    if (!strip) return undefined;
    const update = () => setOverflow(overflowOf(strip));
    update();
    strip.addEventListener("scroll", update, { passive: true });
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    observer?.observe(strip);
    return () => {
      strip.removeEventListener("scroll", update);
      observer?.disconnect();
    };
  }, []);

  return (
    <div ref={stripRef} className="follow-ups" data-overflow={overflow} role="group" aria-label="Suggested follow-up questions">
      {suggestions.map((suggestion) => (
        <button type="button" key={suggestion} onClick={() => onSelect(suggestion)}>
          {suggestion}
        </button>
      ))}
    </div>
  );
}
