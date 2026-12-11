const sounds: Record<string, HTMLAudioElement> = {};

function loadSound(name: string): HTMLAudioElement {
  if (!sounds[name]) {
    const audio = new Audio(`/audio/${name}.mp3`);
    audio.volume = 0.55;
    sounds[name] = audio;
  }
  return sounds[name];
}

export function playMoveSound(san?: string, enabled = true): void {
  if (!enabled || !san) return;
  let key = "move";
  if (san.includes("#")) key = "gameend";
  else if (san.includes("+")) key = "check";
  else if (san.includes("=")) key = "promote";
  else if (san.includes("O-O")) key = "castle";
  else if (san.includes("x")) key = "capture";

  try {
    const a = loadSound(key);
    a.currentTime = 0;
    void a.play().catch(() => {});
  } catch {}
}

let audioCtx: AudioContext | null = null;
function getAudioCtx(): AudioContext | null {
  try {
    if (!audioCtx) {
      const Ctx = window.AudioContext || (window as any).webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      void audioCtx.resume();
    }
    return audioCtx;
  } catch {
    return null;
  }
}

/** Soft low muted double-tone alert when a wrong move is played in Opening Trainer */
export function playErrorSound(enabled = true): void {
  if (!enabled) return;
  const ctx = getAudioCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const playPulse = (startOffset: number, freq: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.001, now + startOffset);
      gain.gain.linearRampToValueAtTime(0.16, now + startOffset + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + 0.12);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + 0.13);
    };
    playPulse(0, 210);
    playPulse(0.095, 165);
  } catch {}
}

/** Subtle pleasant chime when a line/drill is completed */
export function playSuccessChime(enabled = true): void {
  if (!enabled) return;
  const ctx = getAudioCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + idx * 0.065);
      gain.gain.setValueAtTime(0.001, now + idx * 0.065);
      gain.gain.linearRampToValueAtTime(0.1, now + idx * 0.065 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.065 + 0.24);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.065);
      osc.stop(now + idx * 0.065 + 0.25);
    });
  } catch {}
}
