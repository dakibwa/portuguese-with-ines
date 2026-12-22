/** Three minutes is as much as one note takes; she can always speak another. */
export const VOICE_SECONDS = 180;
const TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus", "audio/ogg"];

export const canRecord = () => typeof MediaRecorder !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia);

export type Recording = {
  startedAt: number;
  /** How loud she is just now, from 0 to 1. */
  level: () => number;
  stop: () => void;
  /** Lets go of the microphone and what was said. */
  cancel: () => void;
};

/**
 * Records her voice in the page, as Teaches' voice notes do. `onDone` has the
 * recording as base64, whoever ended it: her, the clock (`full`), or the phone
 * taking the microphone back.
 */
export async function recordVoice(onDone: (audio: string, full: boolean) => void): Promise<Recording> {
  let stream: MediaStream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch (error) {
    const why = error instanceof DOMException ? error.name : "";
    throw new Error(why === "NotFoundError" ? "No microphone was found. You can type it instead."
      : why === "NotAllowedError" || why === "SecurityError" ? "This site can’t use the microphone yet. Allow it in your browser’s settings, or type instead."
      : "The microphone is busy. Close whatever else is using it and try again, or type instead.");
  }
  const letGo = () => { for (const track of stream.getTracks()) track.stop(); };
  const parts: Blob[] = [];
  let recorder: MediaRecorder;
  try {
    const mimeType = TYPES.find((type) => MediaRecorder.isTypeSupported(type));
    // Speech is as clear at this rate, and three minutes stay small to send.
    recorder = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 32_000 });
    recorder.start(250);
  } catch {
    letGo();
    throw new Error("This browser can’t record. You can type it instead.");
  }
  // The level is only for show, so a browser that can't measure it still records.
  let meter: { context: AudioContext; analyser: AnalyserNode; wave: Float32Array<ArrayBuffer> } | null = null;
  try {
    const context = new AudioContext();
    void context.resume();
    const analyser = context.createAnalyser();
    analyser.fftSize = 512;
    context.createMediaStreamSource(stream).connect(analyser);
    meter = { context, analyser, wave: new Float32Array(analyser.fftSize) };
  } catch {}
  // A phone left untouched while she talks would lock, and stop listening.
  const awake = navigator.wakeLock?.request("screen").catch(() => null);
  let kept = true, full = false;
  const stop = () => { if (recorder.state !== "inactive") recorder.stop(); };
  const limit = window.setTimeout(() => { full = true; stop(); }, VOICE_SECONDS * 1000);
  recorder.ondataavailable = ({ data }) => { if (data.size) parts.push(data); };
  recorder.onstop = () => {
    window.clearTimeout(limit);
    letGo();
    void meter?.context.close();
    void awake?.then((lock) => lock?.release());
    if (!kept) return;
    const reader = new FileReader();
    reader.onload = () => { const url = String(reader.result); onDone(url.slice(url.lastIndexOf(",") + 1), full); };
    reader.onerror = () => onDone("", full);
    reader.readAsDataURL(new Blob(parts, { type: recorder.mimeType }));
  };
  return {
    startedAt: Date.now(),
    level: () => {
      if (!meter) return 0;
      meter.analyser.getFloatTimeDomainData(meter.wave);
      return Math.min(1, 7 * Math.sqrt(meter.wave.reduce((sum, value) => sum + value * value, 0) / meter.wave.length));
    },
    stop,
    cancel: () => { kept = false; stop(); },
  };
}
