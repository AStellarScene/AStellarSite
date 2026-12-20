// ENGINE 13 — DEEP TELEMETRY (114 BPM · D Minor → F Major Lift → D Harmonic)
// Pass 04 evolution of EVENT HORIZON × ORBITAL HORIZON.
// Features voice-led brass swells, a Euclidean-rotated FM glass telemetry
// pattern (rotates 1 step per bar), felt-piano echo answers across barlines,
// dynamic micro-swing (loose in void, tight on monolith), cosmic air bed,
// shimmer cathedral tail, and phrase sweeps.

import {
  hz, mulberry32, createNoiseBuffers, makeMasterConsole, makeLadderLP,
  makeTapeDelay, makeDarkReverb, makeShimmerReturn,
  voiceLead, makeSaturator, pumpBus
} from './dsp.js';

export const meta = {
  id: 'deep-telemetry',
  code: 'ENG-13',
  name: 'DEEP TELEMETRY',
  subtitle: 'Euclidean Glass Pings · Voice-Led Brass · Felt Echo Answers',
  bpm: 114,
  key: 'D Minor → F Major',
  defaultSeed: 0x45564E54,
  description: 'A vast deep-space score: voice-led bowed brass swells and sub pulses frame rotating Euclidean FM telemetry pings, felt-piano echoes, shimmer hall air, and a temporary F-major lift.'
};

const CHORDS = {
  Dm9:    { root: 26, fifth: 33, pcs: [2, 5, 9, 0, 4],   anchors: [50, 53, 57, 62, 64], label: 'Dm9' },
  Bbmaj9: { root: 34, fifth: 29, pcs: [10, 2, 5, 9, 0],  anchors: [46, 50, 53, 57, 62], label: 'Bbmaj9' },
  Gm9:    { root: 31, fifth: 38, pcs: [7, 10, 2, 5, 9],  anchors: [46, 50, 55, 57, 58], label: 'Gm9' },
  A7b9:   { root: 33, fifth: 40, pcs: [9, 1, 7, 10, 4],  anchors: [49, 52, 55, 58, 61], label: 'A7(b9)' },
  Fmaj9:  { root: 29, fifth: 36, pcs: [5, 9, 0, 4, 7],   anchors: [48, 52, 53, 57, 60], label: 'Fmaj9' },
  C6:     { root: 36, fifth: 31, pcs: [0, 4, 7, 9, 2],   anchors: [48, 52, 55, 57, 62], label: 'C6/9' }
};

const ARC = [
  { phase: 'void',     energy: 0.34, prog: ['Dm9', 'Dm9', 'Bbmaj9', 'A7b9'] },
  { phase: 'approach', energy: 0.60, prog: ['Dm9', 'Gm9', 'Bbmaj9', 'A7b9'] },
  { phase: 'lift-maj', energy: 0.80, prog: ['Fmaj9', 'C6', 'Bbmaj9', 'Gm9'] },
  { phase: 'monolith', energy: 0.92, prog: ['Dm9', 'Bbmaj9', 'Gm9', 'A7b9'] }
];

// Bjorklund/Euclidean E(k, 16) helper
function euclidean(k, n = 16, rot = 0) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const idx = (i + rot) % n;
    out.push(Math.floor((idx * k) / n) !== Math.floor(((idx - 1) * k) / n));
  }
  return out;
}

export function createScore(seed = meta.defaultSeed) {
  const rand = mulberry32(seed);
  let barIndex = 0;
  let cycle = 0;
  let prevVoicing = null;

  function next() {
    const slot = barIndex % 4;
    if (slot === 0 && barIndex > 0) cycle++;
    barIndex++;

    const a = ARC[cycle % ARC.length];
    const nextA = ARC[(cycle + 1) % ARC.length];
    const chord = CHORDS[a.prog[slot]];
    const voicing = voiceLead(prevVoicing, chord.pcs, 40, 66);
    prevVoicing = voicing;
    const isTurn = slot === 3;
    const swing = a.phase === 'monolith' ? 0.002 : a.phase === 'void' ? 0.014 : 0.008;

    // Rotating Euclidean FM telemetry pings
    const k = a.phase === 'void' ? 5 : a.phase === 'monolith' ? 9 : 7;
    const mask = euclidean(k, 16, barIndex % 16);
    const arp = mask.map((on, s) => {
      if (!on) return null;
      const pitch = chord.anchors[(s + barIndex) % chord.anchors.length] + (s % 5 === 0 ? 12 : 0);
      return {
        pitch: Math.min(72, pitch),
        velocity: 0.42 + 0.3 * a.energy + (s % 4 === 0 ? 0.1 : 0),
        offset: s % 2 === 1 ? swing : 0
      };
    });

    // Sub pulse
    const bass = [];
    if (a.phase === 'void') {
      bass.push({ step: 0, pitch: chord.root, length: 3.8, velocity: 0.88, pulse: false });
    } else {
      const steps = a.phase === 'monolith' ? [0, 2, 4, 6, 8, 10, 12, 14] : [0, 4, 8, 12];
      for (const s of steps) {
        bass.push({
          step: s,
          pitch: s === 14 && isTurn ? chord.fifth : chord.root,
          length: a.phase === 'monolith' ? 0.4 : 0.78,
          velocity: s % 4 === 0 ? 0.94 : 0.7,
          pulse: true
        });
      }
    }

    // Felt-piano call & answer across bars
    const felt = [];
    if (slot % 2 === 0) {
      felt.push({ beat: 1, pitch: chord.anchors[0], length: 2.2, velocity: 0.76 });
      felt.push({ beat: 3.5, pitch: chord.anchors[2], length: 1.5, velocity: 0.68 });
    } else {
      felt.push({ beat: 1.5, pitch: chord.anchors[3], length: 2.2, velocity: 0.72 });
      if (a.phase !== 'void') felt.push({ beat: 4, pitch: chord.anchors[1], length: 1.0, velocity: 0.66 });
    }

    const drums = Array.from({ length: 16 }, (_, s) => ({
      taiko: a.phase === 'monolith'
        ? (s === 0 || s === 6 || s === 8 || (isTurn && s === 12))
        : (a.phase === 'approach' || a.phase === 'lift-maj') ? (s === 0 || s === 8) : (s === 0 && slot % 2 === 0),
      hat: a.phase === 'monolith' && (s % 4 === 2),
      shaker: (a.phase === 'monolith' || a.phase === 'lift-maj') && s % 2 === 1 && rand() < 0.75
    }));

    const sweep = isTurn && nextA.energy > a.energy + 0.12
      ? 'up'
      : (slot === 0 && a.phase === 'void' && barIndex > 1 ? 'down' : null);

    return {
      index: barIndex,
      chord: chord.label,
      voicing,
      bass,
      arp,
      felt,
      drums,
      sweep,
      phase: a.phase,
      energy: a.energy,
      movement: Math.min(1, a.energy * 0.65 + (arp.filter(Boolean).length / 12) * 0.35)
    };
  }

  return { next };
}

export function createSynth(ctx, { beatSeconds, stepSeconds, barSeconds }) {
  const console = makeMasterConsole(ctx, { shelfHz: 4600, shelfDb: -2.0, gainLevel: 0.8 });
  const noises = createNoiseBuffers(ctx);
  const reverb = makeDarkReverb(ctx, 5.5, 2400, 140);
  const shimmer = makeShimmerReturn(ctx, 0.16);
  const delay = makeTapeDelay(ctx, {
    leftTime: beatSeconds * 1.5,
    rightTime: beatSeconds * 0.75,
    feedback: 0.46,
    lowcut: 200,
    highcut: 2100,
    wet: 0.32
  });

  const ducked = new GainNode(ctx, { gain: 1 });
  const brassBus = new GainNode(ctx, { gain: 0.8 });
  const subBus = new GainNode(ctx, { gain: 0.9 });
  const pingBus = new GainNode(ctx, { gain: 0.8 });
  const feltBus = new GainNode(ctx, { gain: 0.92 });
  const drumBus = new GainNode(ctx, { gain: 0.88 });

  ducked.connect(console.input);
  drumBus.connect(console.input);
  brassBus.connect(ducked);
  brassBus.connect(new GainNode(ctx, { gain: 0.74 })).connect(reverb.input);
  subBus.connect(ducked);
  pingBus.connect(ducked);
  pingBus.connect(new GainNode(ctx, { gain: 0.72 })).connect(delay.input);
  pingBus.connect(new GainNode(ctx, { gain: 0.4 })).connect(reverb.input);
  feltBus.connect(console.input);
  feltBus.connect(new GainNode(ctx, { gain: 0.72 })).connect(delay.input);
  feltBus.connect(new GainNode(ctx, { gain: 0.56 })).connect(reverb.input);
  drumBus.connect(new GainNode(ctx, { gain: 0.48 })).connect(reverb.input);

  delay.output.connect(console.input);
  reverb.output.connect(console.input);
  reverb.output.connect(shimmer.input);
  shimmer.output.connect(console.input);

  function playBrass(voicing, t, energy) {
    const end = t + barSeconds + 2.5;
    const ladder = makeLadderLP(ctx, 300, 1.0, 1.8);
    const peak = 400 + energy * 1400;
    for (const f of [ladder.stage1.frequency, ladder.stage2.frequency]) {
      f.setValueAtTime(210, t).exponentialRampToValueAtTime(peak, t + barSeconds * 0.6).exponentialRampToValueAtTime(260, end);
    }
    const env = new GainNode(ctx, { gain: 0 });
    env.gain.setValueAtTime(0, t).linearRampToValueAtTime(0.038 + energy * 0.026, t + barSeconds * 0.42).setValueAtTime(0.032 + energy * 0.022, t + barSeconds * 0.9).linearRampToValueAtTime(0, end);
    ladder.output.connect(env).connect(brassBus);
    voicing.forEach((midi, i) => {
      const f = hz(midi);
      const pan = new StereoPannerNode(ctx, { pan: ((i / (voicing.length - 1)) * 2 - 1) * 0.74 });
      pan.connect(ladder.input);
      for (const det of [-9, 9]) {
        const saw = new OscillatorNode(ctx, { type: 'sawtooth', frequency: f, detune: det });
        saw.connect(pan); saw.start(t); saw.stop(end + 0.05);
      }
    });
  }

  function playPing(note, t, step) {
    const ts = Math.max(0, t + (note.offset || 0));
    const f = hz(note.pitch);
    const end = ts + stepSeconds * 2.2 + 0.16;
    const amp = new GainNode(ctx, { gain: 0 });
    amp.gain.setValueAtTime(0, ts).linearRampToValueAtTime(0.1 * note.velocity, ts + 0.004).exponentialRampToValueAtTime(0.0001, end);
    amp.connect(new StereoPannerNode(ctx, { pan: Math.sin(step * 1.1) * 0.56 })).connect(pingBus);
    const c = new OscillatorNode(ctx, { type: 'sine', frequency: f });
    const m = new OscillatorNode(ctx, { type: 'sine', frequency: f * 2 });
    const mi = new GainNode(ctx, { gain: 0 });
    mi.gain.setValueAtTime(f * 1.25, ts).exponentialRampToValueAtTime(f * 0.06, ts + 0.08).linearRampToValueAtTime(0, end);
    m.connect(mi).connect(c.frequency);
    c.connect(amp); c.start(ts); m.start(ts); c.stop(end + 0.02); m.stop(end + 0.02);
  }

  function playFelt(note, t) {
    const f = hz(note.pitch);
    const end = t + 2.8;
    const env = new GainNode(ctx, { gain: 0 });
    env.gain.setValueAtTime(0, t).linearRampToValueAtTime(0.135 * note.velocity, t + 0.008).exponentialRampToValueAtTime(0.028, t + 0.45).exponentialRampToValueAtTime(0.0001, end);
    const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 1100, Q: 0.65 });
    lp.frequency.setValueAtTime(1600, t).exponentialRampToValueAtTime(420, t + 0.9);
    lp.connect(env).connect(feltBus);
    const tri = new OscillatorNode(ctx, { type: 'triangle', frequency: f });
    const ov = new OscillatorNode(ctx, { type: 'sine', frequency: f * 2.002 });
    const og = new GainNode(ctx, { gain: 0.22 });
    tri.connect(lp); ov.connect(og).connect(lp);
    tri.start(t); ov.start(t); tri.stop(end + 0.03); ov.stop(end + 0.03);
  }

  function playSub(note, t, energy) {
    const dur = note.length * beatSeconds;
    const end = t + dur + 0.22;
    const f = hz(note.pitch);
    const env = new GainNode(ctx, { gain: 0 });
    env.gain.setValueAtTime(0, t).linearRampToValueAtTime(0.25 * note.velocity, t + (note.pulse ? 0.018 : 0.24)).exponentialRampToValueAtTime(0.0001, end);
    const sat = makeSaturator(ctx, 1.6 + energy * 0.5, 0.07);
    const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 190 + energy * 220, Q: 0.9 });
    sat.connect(lp).connect(env).connect(subBus);
    const sub = new OscillatorNode(ctx, { type: 'sine', frequency: f });
    const saw = new OscillatorNode(ctx, { type: 'sawtooth', frequency: f * 2, detune: -4 });
    const sg = new GainNode(ctx, { gain: 0.24 });
    sub.connect(sat); saw.connect(sg).connect(sat);
    sub.start(t); saw.start(t); sub.stop(end + 0.03); saw.stop(end + 0.03);
  }

  function playTaiko(t, level = 0.46) {
    const end = t + 0.88;
    const g = new GainNode(ctx, { gain: 0 });
    g.gain.setValueAtTime(0, t).linearRampToValueAtTime(level, t + 0.01).exponentialRampToValueAtTime(0.0001, end);
    g.connect(drumBus);
    const o = new OscillatorNode(ctx, { type: 'sine', frequency: 112 });
    o.frequency.setValueAtTime(112, t).exponentialRampToValueAtTime(34, t + 0.16);
    o.connect(g); o.start(t); o.stop(end + 0.03);
    pumpBus(ducked, t, 0.65, 0.014, 0.26);
  }

  function playPerc(t, freq, dur, level, type = 'highpass') {
    const src = new AudioBufferSourceNode(ctx, { buffer: noises.pink });
    const flt = new BiquadFilterNode(ctx, { type, frequency: freq, Q: 1.0 });
    const g = new GainNode(ctx, { gain: 0 });
    g.gain.setValueAtTime(0, t).linearRampToValueAtTime(level, t + 0.002).exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(flt).connect(g).connect(drumBus);
    src.start(t, 0.08, dur + 0.02);
  }

  function playBar(bar, t) {
    playBrass(bar.voicing, t, bar.energy);
    for (const n of bar.bass) playSub(n, t + n.step * stepSeconds, bar.energy);
    bar.arp.forEach((n, s) => { if (n) playPing(n, t + s * stepSeconds, s); });
    for (const n of bar.felt) playFelt(n, t + (n.beat - 1) * beatSeconds);
    bar.drums.forEach((d, s) => {
      const st = t + s * stepSeconds;
      if (d.taiko) playTaiko(st, 0.44);
      if (d.hat) playPerc(st, 6800, 0.048, 0.055, 'highpass');
      if (d.shaker) playPerc(st, 5400, 0.032, 0.032, 'bandpass');
    });
  }

  function dispose(t) {
    delay.stop(t);
    shimmer.stop(t);
  }

  return { console, playBar, dispose };
}
