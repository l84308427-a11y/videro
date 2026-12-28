import type { MusicMoodId } from "../types/cutia";

export interface MusicMoodDefinition {
  id: MusicMoodId;
  label: string;
  description: string;
  defaultBpm: number;
}

export const MUSIC_MOODS: MusicMoodDefinition[] = [
  { id: "none", label: "Aucune", description: "Audio original seul", defaultBpm: 120 },
  { id: "phonk", label: "Phonk", description: "Basses saturées et cowbell sombre", defaultBpm: 138 },
  { id: "trap", label: "Trap", description: "Charleys rapides et sub 808", defaultBpm: 140 },
  { id: "comedie", label: "Comédie", description: "Rebond léger et notes sautillantes", defaultBpm: 118 },
  { id: "hyperpop", label: "Hyperpop", description: "Synthés brillants et rythme nerveux", defaultBpm: 158 },
  { id: "upbeat", label: "Upbeat", description: "Énergie positive pour YouTube", defaultBpm: 126 },
  { id: "synthwave", label: "Synthwave", description: "Nappes rétro et basse pulsée", defaultBpm: 108 },
  { id: "lofi", label: "Lo-Fi", description: "Accords doux et groove chill", defaultBpm: 84 },
];

interface PatternConfig {
  kick: number[];
  snare: number[];
  hat: number[];
  bassFreqs: number[];
  leadFreqs: number[];
  bassType: OscillatorType;
  leadType: OscillatorType;
  cutoff: number;
}

const PATTERNS: Record<Exclude<MusicMoodId, "none" | "custom">, PatternConfig> = {
  phonk: {
    kick: [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 0],
    snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
    hat: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
    bassFreqs: [55, 55, 55, 65.4, 55, 55, 49, 49],
    leadFreqs: [587.3, 0, 587.3, 523.3, 0, 440, 523.3, 0],
    bassType: "sawtooth",
    leadType: "triangle",
    cutoff: 520,
  },
  trap: {
    kick: [1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0],
    snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
    hat: [1, 0, 1, 1, 1, 0, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1],
    bassFreqs: [46.25, 0, 46.25, 0, 51.9, 0, 41.2, 0],
    leadFreqs: [349.2, 0, 0, 415.3, 0, 392, 0, 311.1],
    bassType: "sine",
    leadType: "square",
    cutoff: 680,
  },
  comedie: {
    kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0],
    snare: [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0],
    hat: [0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1],
    bassFreqs: [130.8, 0, 164.8, 0, 196, 0, 146.8, 0],
    leadFreqs: [523.3, 659.3, 0, 587.3, 784, 0, 659.3, 523.3],
    bassType: "triangle",
    leadType: "sine",
    cutoff: 1600,
  },
  hyperpop: {
    kick: [1, 0, 1, 0, 1, 0, 0, 1, 1, 0, 1, 0, 1, 1, 0, 0],
    snare: [0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1, 0],
    hat: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
    bassFreqs: [110, 130.8, 146.8, 164.8, 110, 146.8, 196, 164.8],
    leadFreqs: [880, 1046.5, 987.8, 1174.7, 880, 1318.5, 1174.7, 987.8],
    bassType: "sawtooth",
    leadType: "sawtooth",
    cutoff: 2200,
  },
  upbeat: {
    kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
    snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
    hat: [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0],
    bassFreqs: [98, 98, 123.5, 123.5, 146.8, 146.8, 130.8, 130.8],
    leadFreqs: [392, 493.9, 587.3, 493.9, 659.3, 587.3, 493.9, 392],
    bassType: "triangle",
    leadType: "triangle",
    cutoff: 1800,
  },
  synthwave: {
    kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
    snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
    hat: [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0],
    bassFreqs: [65.4, 65.4, 73.4, 73.4, 82.4, 82.4, 73.4, 65.4],
    leadFreqs: [261.6, 329.6, 392, 329.6, 440, 392, 329.6, 293.7],
    bassType: "sawtooth",
    leadType: "sawtooth",
    cutoff: 1150,
  },
  lofi: {
    kick: [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0],
    snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1],
    hat: [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0],
    bassFreqs: [87.3, 87.3, 98, 98, 82.4, 82.4, 73.4, 73.4],
    leadFreqs: [349.2, 0, 440, 0, 392, 0, 329.6, 0],
    bassType: "sine",
    leadType: "sine",
    cutoff: 800,
  },
};

function triggerKick(ctx: AudioContext, dest: AudioNode, time: number, level: number): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(145, time);
  osc.frequency.exponentialRampToValueAtTime(42, time + 0.14);
  gain.gain.setValueAtTime(0.7 * level, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + 0.2);
  osc.connect(gain);
  gain.connect(dest);
  osc.start(time);
  osc.stop(time + 0.22);
}

function triggerSnare(ctx: AudioContext, dest: AudioNode, time: number, level: number): void {
  const bufferSize = Math.floor(ctx.sampleRate * 0.12);
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
  }
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = 1800;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.32 * level, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + 0.12);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(dest);
  src.start(time);
  src.stop(time + 0.13);
}

function triggerHat(ctx: AudioContext, dest: AudioNode, time: number, level: number): void {
  const bufferSize = Math.floor(ctx.sampleRate * 0.04);
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
  }
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = "highpass";
  filter.frequency.value = 6500;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.14 * level, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + 0.04);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(dest);
  src.start(time);
  src.stop(time + 0.045);
}

function triggerTone(
  ctx: AudioContext,
  dest: AudioNode,
  time: number,
  freq: number,
  duration: number,
  type: OscillatorType,
  cutoff: number,
  level: number,
): void {
  if (freq <= 0) return;
  const osc = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, time);
  filter.type = "lowpass";
  filter.frequency.value = cutoff;
  gain.gain.setValueAtTime(0.001, time);
  gain.gain.linearRampToValueAtTime(level, time + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.001, time + duration);
  osc.connect(filter);
  filter.connect(gain);
  gain.connect(dest);
  osc.start(time);
  osc.stop(time + duration + 0.02);
}

export class CutiaMusicPlayer {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private timer: number | null = null;
  private customSource: AudioBufferSourceNode | null = null;
  private stepIndex = 0;
  private isPlaying = false;
  private mood: MusicMoodId = "none";
  private bpm = 120;
  private volume = 0.35;
  private customBuffer: AudioBuffer | null = null;

  public setCustomAudioBuffer(buffer: AudioBuffer | null): void {
    this.customBuffer = buffer;
    if (this.isPlaying && this.mood === "custom") {
      this.stop();
      this.start(this.mood, this.bpm, this.volume);
    }
  }

  public updateParams(mood: MusicMoodId, bpm: number, volume: number): void {
    const moodChanged = mood !== this.mood;
    this.mood = mood;
    this.bpm = Math.max(70, Math.min(180, bpm));
    this.volume = Math.max(0, Math.min(1, volume));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.05);
    }
    if (this.isPlaying && moodChanged) {
      this.stop();
      if (mood !== "none") {
        this.start(mood, this.bpm, this.volume);
      }
    }
  }

  public start(mood: MusicMoodId, bpm: number, volume: number, externalDest?: AudioNode, externalCtx?: AudioContext): void {
    this.stop();
    if (mood === "none") return;

    this.mood = mood;
    this.bpm = Math.max(70, Math.min(180, bpm));
    this.volume = Math.max(0, Math.min(1, volume));
    this.isPlaying = true;
    this.stepIndex = 0;

    const ctx = externalCtx || new AudioContext();
    this.ctx = ctx;
    if (ctx.state === "suspended") {
      void ctx.resume();
    }

    const master = ctx.createGain();
    master.gain.value = this.volume;
    master.connect(externalDest || ctx.destination);
    this.masterGain = master;

    if (mood === "custom" && this.customBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.customBuffer;
      src.loop = true;
      src.playbackRate.value = Math.max(0.75, Math.min(1.4, this.bpm / 120));
      src.connect(master);
      src.start();
      this.customSource = src;
      return;
    }

    const patternKey = mood === "custom" ? "upbeat" : mood;
    const pattern = PATTERNS[patternKey];

    const scheduleStep = () => {
      if (!this.isPlaying || !this.ctx || !this.masterGain) return;
      const stepDuration = 60 / this.bpm / 4;
      const t = this.ctx.currentTime + 0.03;
      const s = this.stepIndex % 16;
      const m = Math.floor(this.stepIndex / 2) % 8;

      if (pattern.kick[s]) triggerKick(this.ctx, this.masterGain, t, 0.72);
      if (pattern.snare[s]) triggerSnare(this.ctx, this.masterGain, t, 0.62);
      if (pattern.hat[s]) triggerHat(this.ctx, this.masterGain, t, 0.55);

      if (this.stepIndex % 2 === 0) {
        triggerTone(
          this.ctx,
          this.masterGain,
          t,
          pattern.bassFreqs[m],
          stepDuration * 1.9,
          pattern.bassType,
          pattern.cutoff,
          0.26,
        );
        triggerTone(
          this.ctx,
          this.masterGain,
          t,
          pattern.leadFreqs[m],
          stepDuration * 1.6,
          pattern.leadType,
          pattern.cutoff * 1.6,
          0.16,
        );
      }

      this.stepIndex += 1;
      this.timer = window.setTimeout(scheduleStep, stepDuration * 1000);
    };

    scheduleStep();
  }

  public stop(): void {
    this.isPlaying = false;
    if (this.timer !== null) {
      window.clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.customSource) {
      try {
        this.customSource.stop();
      } catch {
        // Ignore already stopped source
      }
      this.customSource = null;
    }
    this.masterGain = null;
  }

  public getPlaying(): boolean {
    return this.isPlaying;
  }
}

export async function decodeAudioFromFile(file: File): Promise<AudioBuffer> {
  const ctx = new AudioContext();
  try {
    const arrayBuffer = await file.arrayBuffer();
    return await ctx.decodeAudioData(arrayBuffer);
  } finally {
    await ctx.close();
  }
}
