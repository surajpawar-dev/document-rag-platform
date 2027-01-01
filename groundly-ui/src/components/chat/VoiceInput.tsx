import { Check, Loader2, Mic, X } from "lucide-react";
import { type KeyboardEvent, type MouseEvent, type PointerEvent, useEffect, useRef, useState } from "react";
import type { useVoiceInput } from "../../hooks/useVoiceInput";

type Voice = ReturnType<typeof useVoiceInput>;

/** Held at least this long, letting go finishes; a shorter press keeps listening until the tick. */
const HOLD_MS = 350;
/** Sliding this far left while holding cancels. */
const CANCEL_DISTANCE = 96;
/** From here the strip warns that letting go now cancels. */
const CANCEL_WARNING = 48;

function clock(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
}

interface VoiceControlsProps {
  voice: Voice;
  disabled?: boolean;
  onStart: () => void;
  onDone: () => void;
  onCancel: () => void;
}

/**
 * The microphone by the question box. Hold it and talk, then let go; or tap it, talk, and tap the
 * tick. Words appear in the box as they are heard. Slide left or press Esc to cancel.
 */
export function VoiceControls({ voice, disabled, onStart, onDone, onCancel }: VoiceControlsProps) {
  const press = useRef<{ x: number; at: number }>();
  const [holding, setHolding] = useState(false);
  const [slide, setSlide] = useState(0);
  const { state } = voice;
  const listening = state !== "idle";

  // Esc cancels from anywhere on the page while listening.
  useEffect(() => {
    if (!listening) return undefined;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCancel();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [listening, onCancel]);

  useEffect(() => {
    if (!listening) {
      press.current = undefined;
      setHolding(false);
      setSlide(0);
    }
  }, [listening]);

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || disabled) return;
    event.preventDefault();
    if (state === "recording") {
      onDone();
      return;
    }
    if (state !== "idle") return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    press.current = { x: event.clientX, at: Date.now() };
    setHolding(true);
    onStart();
  };

  const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    if (!press.current) return;
    const distance = Math.max(0, press.current.x - event.clientX);
    setSlide(distance);
    if (distance >= CANCEL_DISTANCE) {
      press.current = undefined;
      onCancel();
    }
  };

  const release = () => {
    const started = press.current;
    press.current = undefined;
    setHolding(false);
    setSlide(0);
    if (started && Date.now() - started.at >= HOLD_MS) onDone();
  };

  // Enter or Space on the focused button works like a tap.
  const onClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (event.detail !== 0 || disabled) return;
    if (state === "idle") onStart();
    else if (state === "recording") onDone();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "Escape" && listening) onCancel();
  };

  const recording = state === "recording";
  const label = recording ? "Finish speaking" : state === "idle" ? "Speak your question" : "Working";
  const loudness = recording ? Math.max(...voice.levels.slice(-4)) : 0;

  return (
    <>
      {listening ? (
        <div className={slide >= CANCEL_WARNING ? "voice-strip cancelling" : "voice-strip"} style={{ transform: slide ? `translateX(${-Math.min(slide, CANCEL_DISTANCE) / 8}px)` : undefined }}>
          <button type="button" className="voice-cancel" onClick={onCancel} aria-label="Cancel speaking" title="Cancel (Esc)">
            <X size={16} aria-hidden="true" />
          </button>
          <span className="voice-dot" aria-hidden="true" />
          <span className="voice-time" aria-label={`Recording for ${voice.elapsed} seconds`}>
            {clock(voice.elapsed)}
          </span>
          <span className="voice-wave" aria-hidden="true">
            {voice.levels.map((level, index) => (
              // Bars have no identity beyond their place in the row, so their place is the key.
              <span key={index} style={{ transform: `scaleY(${0.12 + level * 0.88})` }} />
            ))}
          </span>
          <span className="voice-hint" aria-live="polite">
            {state === "starting"
              ? "Starting the microphone…"
              : state === "transcribing"
                ? "Turning speech into text…"
                : slide >= CANCEL_WARNING
                  ? "Let go to cancel"
                  : holding
                    ? "Release to finish · slide left to cancel"
                    : voice.mode === "server"
                      ? "Tap the tick when you're done"
                      : "Speak now · tap the tick when you're done"}
          </span>
        </div>
      ) : null}
      <button
        type="button"
        className={`voice-button${recording ? " recording" : ""}${holding ? " holding" : ""}`}
        style={recording ? { boxShadow: `0 0 0 ${3 + Math.round(loudness * 5)}px var(--voice-ring)` } : undefined}
        disabled={disabled && !listening}
        aria-label={label}
        aria-pressed={listening}
        title={recording ? "Finish speaking" : "Speak your question (hold, or tap)"}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={release}
        onPointerCancel={release}
        onClick={onClick}
        onKeyDown={onKeyDown}
        onContextMenu={(event) => event.preventDefault()}
      >
        {state === "idle" ? <Mic size={18} aria-hidden="true" /> : recording ? <Check size={18} aria-hidden="true" /> : <Loader2 size={18} className="spin" aria-hidden="true" />}
      </button>
    </>
  );
}

export function VoiceError({ message, onClose }: { message: string; onClose: () => void }) {
  return (
    <div className="voice-error" role="alert">
      <span>{message}</span>
      <button type="button" onClick={onClose} aria-label="Dismiss">
        <X size={14} aria-hidden="true" />
      </button>
    </div>
  );
}
