/**
 * Composes a short instrumental bed from scratch, so there is always background music with no licence to clear.
 * Returns a 16-bit stereo WAV.
 */
const RATE = 44_100;
const PROGRESSIONS = [[0, 9, 5, 7], [0, 5, 9, 7], [9, 5, 0, 7], [0, 4, 5, 7]]; // semitones above the key
const MINOR = new Set([9, 4]);

export function composeMusic(seconds: number, seed: number): Buffer {
  const frames = Math.ceil(seconds * RATE), mix = new Float32Array(frames);
  const bpm = 92 + (seed % 5) * 6, beat = 60 / bpm, key = 45 + (seed % 7), prog = PROGRESSIONS[seed % PROGRESSIONS.length]!;
  const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
  const note = (start: number, dur: number, midi: number, gain: number, decay: number, bright: number) => {
    const from = Math.floor(start * RATE), to = Math.min(frames, from + Math.floor(dur * RATE)), w = (2 * Math.PI * hz(midi)) / RATE;
    for (let i = from; i < to; i++) {
      const t = (i - from) / RATE, env = Math.min(1, t / 0.008) * Math.exp(-t * decay) * Math.min(1, (to - i) / (0.02 * RATE));
      mix[i]! += gain * env * (Math.sin(w * (i - from)) + bright * Math.sin(2 * w * (i - from)) * Math.exp(-t * 4));
    }
  };
  let rnd = seed * 7919 + 1;
  const noise = () => ((rnd = (rnd * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (let b = 0; b * beat < seconds; b++) {
    const root = key + prog[Math.floor(b / 4) % 4]!, third = MINOR.has(prog[Math.floor(b / 4) % 4]!) ? 3 : 4, t = b * beat;
    const chord = [root + 12, root + 12 + third, root + 19, root + 24];
    if (b % 4 === 0) for (const c of chord) note(t, beat * 4, c, 0.05, 0.5, 0.15);
    note(t, beat, root - (b % 4 === 2 ? 5 : 0), 0.16, 2.5, 0.3);
    for (let e = 0; e < 2; e++) note(t + (e * beat) / 2, beat, chord[(b * 2 + e * (1 + (seed % 3))) % 4]! + 12, 0.07, 5, 0.5);
    if (b < 2) continue;
    // Soft kick on the beat, shaker between.
    const k = Math.floor(t * RATE);
    if (b % 2 === 0) for (let i = 0; i < 0.18 * RATE && k + i < frames; i++) { const x = i / RATE; mix[k + i]! += 0.32 * Math.exp(-x * 22) * Math.sin(2 * Math.PI * (48 * x + 3.2 * (1 - Math.exp(-x * 28)))); }
    const h = Math.floor((t + beat / 2) * RATE);
    for (let i = 0; i < 0.05 * RATE && h + i < frames; i++) mix[h + i]! += 0.045 * noise() * Math.exp((-i / RATE) * 70);
  }
  const wav = Buffer.alloc(44 + frames * 4);
  wav.write("RIFF", 0); wav.writeUInt32LE(36 + frames * 4, 4); wav.write("WAVEfmt ", 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(2, 22);
  wav.writeUInt32LE(RATE, 24); wav.writeUInt32LE(RATE * 4, 28); wav.writeUInt16LE(4, 32); wav.writeUInt16LE(16, 34); wav.write("data", 36); wav.writeUInt32LE(frames * 4, 40);
  const delay = Math.floor(0.011 * RATE); // a touch of width
  for (let i = 0; i < frames; i++) {
    const fade = Math.min(1, i / (0.4 * RATE), (frames - i) / (1.2 * RATE));
    wav.writeInt16LE(Math.round(Math.tanh(mix[i]!) * fade * 30_000), 44 + i * 4);
    wav.writeInt16LE(Math.round(Math.tanh(mix[Math.max(0, i - delay)]!) * fade * 30_000), 46 + i * 4);
  }
  return wav;
}
