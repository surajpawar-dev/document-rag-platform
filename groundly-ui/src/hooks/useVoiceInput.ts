import { useCallback, useEffect, useRef, useState } from "react";
import { getTranscriptionConfig, transcribe } from "../lib/voiceApi";
import { type VoiceEngine, useVoiceEngine } from "./useVoiceEngine";

/** How many bars the waveform shows. */
export const WAVE_BARS = 28;
/** The longest recording when the server does not say. */
const DEFAULT_MAX_SECONDS = 120;
/** How often the waveform moves, in milliseconds. */
const WAVE_INTERVAL = 60;

export type VoiceState = "idle" | "starting" | "recording" | "transcribing";

/** Browsers name speech recognition differently and TypeScript ships no types for it. */
interface RecognitionResult {
  readonly isFinal: boolean;
  readonly 0: { readonly transcript: string };
}
interface RecognitionEvent {
  readonly resultIndex: number;
  readonly results: ArrayLike<RecognitionResult>;
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionConstructor = new () => Recognition;

function recognitionConstructor(): RecognitionConstructor | undefined {
  const scope = window as unknown as { SpeechRecognition?: RecognitionConstructor; webkitSpeechRecognition?: RecognitionConstructor };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition;
}

function canRecord() {
  return typeof window.MediaRecorder !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia);
}

/** The first recording format this browser can make that speech servers read. */
function recordingType() {
  const types = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
  return types.find((type) => window.MediaRecorder?.isTypeSupported?.(type)) ?? "";
}

type Mode = "browser" | "server";

function pickMode(engine: VoiceEngine, serverOn: boolean): Mode | undefined {
  const browser = Boolean(recognitionConstructor());
  const server = serverOn && canRecord();
  if (engine === "browser") return browser ? "browser" : undefined;
  if (engine === "server") return server ? "server" : undefined;
  return browser ? "browser" : server ? "server" : undefined;
}

const BLOCKED = "Microphone access is blocked. Allow it in your browser's site settings to speak a question.";
const NO_MIC = "No microphone was found. Plug one in or check your sound settings.";
const NOTHING_HEARD = "Nothing was heard. Try again a little closer to the microphone.";

function errorMessage(error: unknown) {
  const name = error instanceof DOMException ? error.name : typeof error === "string" ? error : "";
  if (name === "NotAllowedError" || name === "not-allowed" || name === "service-not-allowed" || name === "SecurityError") return BLOCKED;
  if (name === "NotFoundError" || name === "audio-capture") return NO_MIC;
  if (name === "no-speech") return NOTHING_HEARD;
  if (name === "network") return "Speech recognition needs an internet connection in this browser.";
  if (error instanceof Error && error.message) return error.message;
  return "The microphone could not be started.";
}

/** One recording, from pressing the microphone until the words are in the box. */
interface Session {
  mode: Mode;
  stream?: MediaStream;
  audio?: AudioContext;
  recognition?: Recognition;
  recorder?: MediaRecorder;
  chunks: Blob[];
  finals: string;
  cancelled: boolean;
  stopping: boolean;
  timers: number[];
  abort?: AbortController;
}

/** Whether a recording was cancelled or asked to stop. Read through a function so it is always current. */
function ended(current: Session) {
  return current.cancelled || current.stopping;
}

interface Options {
  /** Called with everything heard so far in this recording, as it changes. */
  onText: (text: string) => void;
}

/**
 * Speaking a question. Uses the browser's own speech recognition, which types as you talk, or
 * records and asks the server when the browser has none or the settings say so.
 */
export function useVoiceInput({ onText }: Options) {
  const { engine } = useVoiceEngine();
  const [serverOn, setServerOn] = useState(false);
  const [maxSeconds, setMaxSeconds] = useState(DEFAULT_MAX_SECONDS);
  const [state, setState] = useState<VoiceState>("idle");
  const [elapsed, setElapsed] = useState(0);
  const [levels, setLevels] = useState<number[]>(() => Array(WAVE_BARS).fill(0));
  const [error, setError] = useState<string>();

  const onTextRef = useRef(onText);
  onTextRef.current = onText;
  const session = useRef<Session>();

  useEffect(() => {
    let live = true;
    void getTranscriptionConfig().then((config) => {
      if (!live) return;
      setServerOn(config.enabled);
      if (config.maxSeconds > 0) setMaxSeconds(config.maxSeconds);
    });
    return () => {
      live = false;
    };
  }, []);

  const mode = pickMode(engine, serverOn);

  const cleanUp = useCallback(() => {
    const current = session.current;
    if (!current) return;
    current.timers.forEach((timer) => window.clearInterval(timer));
    current.timers = [];
    current.stream?.getTracks().forEach((track) => track.stop());
    void current.audio?.close().catch(() => undefined);
    current.stream = undefined;
    current.audio = undefined;
    setLevels(Array(WAVE_BARS).fill(0));
  }, []);

  const finish = useCallback(() => {
    cleanUp();
    session.current = undefined;
    setState("idle");
  }, [cleanUp]);

  /** Measures how loud the microphone is, for the waveform. */
  const watchLevels = useCallback((stream: MediaStream) => {
    const current = session.current;
    const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!current || !Context) return;
    const audio = new Context();
    const analyser = audio.createAnalyser();
    analyser.fftSize = 512;
    audio.createMediaStreamSource(stream).connect(analyser);
    current.audio = audio;
    const samples = new Uint8Array(analyser.fftSize);
    current.timers.push(
      window.setInterval(() => {
        analyser.getByteTimeDomainData(samples);
        let sum = 0;
        for (const sample of samples) {
          const centred = (sample - 128) / 128;
          sum += centred * centred;
        }
        const level = Math.min(1, Math.sqrt(sum / samples.length) * 4);
        setLevels((previous) => [...previous.slice(1), level]);
      }, WAVE_INTERVAL)
    );
  }, []);

  const stop = useCallback(() => {
    const current = session.current;
    if (!current || current.stopping) return;
    current.stopping = true;
    if (current.mode === "browser") {
      // The last words arrive just after stopping; the box shows them before it goes idle.
      setState("transcribing");
      current.recognition?.stop();
      cleanUp();
    } else if (current.recorder && current.recorder.state !== "inactive") {
      current.recorder.stop();
    } else {
      finish();
    }
  }, [cleanUp, finish]);

  const cancel = useCallback(() => {
    const current = session.current;
    if (!current) return;
    current.cancelled = true;
    current.stopping = true;
    current.abort?.abort();
    current.recognition?.abort();
    if (current.recorder && current.recorder.state !== "inactive") current.recorder.stop();
    finish();
  }, [finish]);

  const start = useCallback(async () => {
    if (session.current || !mode) return;
    setError(undefined);
    setElapsed(0);
    setState("starting");
    const current: Session = { mode, chunks: [], finals: "", cancelled: false, stopping: false, timers: [] };
    session.current = current;
    const language = navigator.language || "en-US";

    try {
      // Asking for the microphone first gives one clear permission prompt and feeds the waveform.
      const stream = canRecord() ? await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }) : undefined;
      if (ended(current)) {
        stream?.getTracks().forEach((track) => track.stop());
        if (session.current === current) finish();
        return;
      }
      current.stream = stream;

      if (mode === "browser") {
        const Recognition = recognitionConstructor();
        if (!Recognition) throw new Error("This browser cannot turn speech into text.");
        const recognition = new Recognition();
        recognition.lang = language;
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.onresult = (event) => {
          let interim = "";
          for (let index = event.resultIndex; index < event.results.length; index += 1) {
            const result = event.results[index];
            const words = result[0].transcript;
            if (result.isFinal) current.finals = `${current.finals} ${words}`.replace(/\s+/g, " ").trimStart();
            else interim += words;
          }
          onTextRef.current(`${current.finals} ${interim}`.replace(/\s+/g, " ").trim());
        };
        recognition.onerror = (event) => {
          if (event.error === "aborted" || (event.error === "no-speech" && current.finals)) return;
          setError(errorMessage(event.error));
          current.stopping = true;
        };
        recognition.onend = () => {
          // Some browsers stop after a pause; keep listening until the person is done.
          if (!current.stopping && !current.cancelled && session.current === current) {
            try {
              recognition.start();
              return;
            } catch {
              // Falls through to finishing.
            }
          }
          if (session.current === current) finish();
        };
        current.recognition = recognition;
        recognition.start();
      } else {
        if (!stream) throw new Error("This browser cannot record audio.");
        const type = recordingType();
        const recorder = type ? new MediaRecorder(stream, { mimeType: type }) : new MediaRecorder(stream);
        recorder.ondataavailable = (event) => {
          if (event.data.size > 0) current.chunks.push(event.data);
        };
        recorder.onstop = () => {
          cleanUp();
          if (current.cancelled || session.current !== current) return;
          const audio = new Blob(current.chunks, { type: recorder.mimeType || type || "audio/webm" });
          if (audio.size === 0) {
            setError(NOTHING_HEARD);
            finish();
            return;
          }
          setState("transcribing");
          current.abort = new AbortController();
          transcribe(audio, language, current.abort.signal)
            .then((text) => {
              if (current.cancelled) return;
              if (text) onTextRef.current(text);
              else setError(NOTHING_HEARD);
            })
            .catch((failure: unknown) => {
              if (!current.cancelled) setError(errorMessage(failure));
            })
            .finally(() => {
              if (session.current === current) finish();
            });
        };
        current.recorder = recorder;
        recorder.start(250);
      }

      if (stream) watchLevels(stream);
      const startedAt = Date.now();
      current.timers.push(
        window.setInterval(() => {
          const seconds = Math.floor((Date.now() - startedAt) / 1000);
          setElapsed(seconds);
          if (seconds >= maxSeconds) stop();
        }, 250)
      );
      setState("recording");
    } catch (failure) {
      setError(errorMessage(failure));
      finish();
    }
  }, [cleanUp, finish, maxSeconds, mode, stop, watchLevels]);

  // Lets go of the microphone when the page closes mid-recording.
  useEffect(
    () => () => {
      const current = session.current;
      if (!current) return;
      current.cancelled = true;
      current.recognition?.abort();
      if (current.recorder && current.recorder.state !== "inactive") current.recorder.stop();
      cleanUp();
    },
    [cleanUp]
  );

  return {
    /** Whether speaking a question works here at all. */
    available: Boolean(mode),
    mode,
    state,
    elapsed,
    maxSeconds,
    levels,
    error,
    clearError: () => setError(undefined),
    start,
    stop,
    cancel
  };
}
