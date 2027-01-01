import { useEffect, useState } from "react";
import { type VoiceEngine, useVoiceEngine } from "../../hooks/useVoiceEngine";
import { getTranscriptionConfig } from "../../lib/voiceApi";

const engines: Array<{ value: VoiceEngine; label: string }> = [
  { value: "auto", label: "Automatic" },
  { value: "browser", label: "In the browser" },
  { value: "server", label: "On the server" }
];

function browserCanTranscribe() {
  const scope = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
  return Boolean(scope.SpeechRecognition ?? scope.webkitSpeechRecognition);
}

/** Where spoken questions are turned into text. */
export function VoiceCard() {
  const { engine, setVoiceEngine } = useVoiceEngine();
  const [serverOn, setServerOn] = useState<boolean>();
  const browser = browserCanTranscribe();

  useEffect(() => {
    let live = true;
    void getTranscriptionConfig().then((config) => live && setServerOn(config.enabled));
    return () => {
      live = false;
    };
  }, []);

  const note =
    engine === "browser" && !browser
      ? "This browser cannot turn speech into text itself, so the microphone is hidden."
      : engine === "server" && serverOn === false
        ? "Speech to text is not turned on for this server, so the microphone is hidden."
        : engine === "server"
          ? "Your recording is sent to this app's server and turned into text there. Good for Hindi and other languages."
          : engine === "browser"
            ? "Words appear as you speak. Some browsers send the audio to their own speech service."
            : browser
              ? "Uses this browser's speech recognition, which types as you speak."
              : serverOn
                ? "This browser has no speech recognition, so recordings go to this app's server."
                : "Neither this browser nor the server can turn speech into text, so the microphone is hidden.";

  return (
    <div className="settings-row">
      <div>
        <strong>Speaking a question</strong>
        <p>{note}</p>
      </div>
      <div className="segmented" role="radiogroup" aria-label="Where speech is turned into text">
        {engines.map(({ value, label }) => (
          <button type="button" key={value} role="radio" aria-checked={engine === value} className={engine === value ? "active" : ""} onClick={() => setVoiceEngine(value)}>
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
