// ENGINE 05 — GLASS HYMN (116 BPM · A Minor)
// Rival Consoles × Nils Frahm × Tycho. Tactile, organic, slightly melancholic.
// Warm tape-saturated acoustic/electric keys, subtle breathy woodwind lead,
// brushed breakbeat percussion, and gentle human micro-timing.

import {
  hz, mulberry32, createNoiseBuffers, makeMasterConsole, makeJunoChorus,
  makeTapeDelay, makeDarkReverb, makeSaturator
} from './dsp.js';

export const meta = {
  id: 'glass-hymn',
  code: 'ENG-05',
  name: 'GLASS HYMN',
  subtitle: 'Tape Keys · Breathy Woodwind Lead · Brushed Breakbeat',
  bpm: 116,
  key: 'A Minor',
  defaultSeed: 0x474C4153,
  description: 'Intimate and organic rather than club-driven: soft pulsing tape keys with gentle human swing, a flute-like analog lead breathing in A3–E4, and brushed percussion.'
};

const CHORDS = {
  Am9:   { root: 33, fifth: 40, voicing: [48, 52, 55, 59, 64], tones: [52, 55, 57, 59, 60, 64], label: 'Am9' },
  Fmaj9: { root: 29, fifth: 36, voicing: [48, 52, 55, 57, 60], tones: [52, 55, 57, 60, 64],     label: 'Fmaj9' },
  Cadd9: { root: 36, fifth: 31, voicing: [48, 52, 55, 62, 64], tones: [52, 55, 57, 60, 62, 64], label: 'Cadd9' },
  G6:    { root: 31, fifth: 38, voicing: [47, 50, 52, 55, 62], tones: [50, 52, 55, 59, 62],     label: 'G6' },
  Dm9:   { root: 38, fifth: 33, voicing: [50, 53, 57, 60, 64], tones: [50, 53, 57, 60, 64],     label: 'Dm9' },
  Em7:   { root: 28, fifth: 35, voicing: [47, 50, 52, 55, 59], tones: [50, 52, 55, 59, 62],     label: 'Em7' }
};

const PROGRESSIONS = [
  ['Am9', 'Fmaj9', 'Cadd9', 'G6'],
  ['Am9', 'Dm9', 'Fmaj9', 'Em7'],
  ['Fmaj9', 'Cadd9', 'Am9', 'G6'],
  ['Am9', 'Fmaj9', 'Dm9', 'G6']
];

const PHASES = ['hush', 'ripple', 'motion', 'ember'];

export function createScore(seed = meta.defaultSeed) {
  const rand = mulberry32(seed);
  const pick = arr => arr[Math.floor(rand() * arr.length)];

  let barIndex = 0;
  let cycle = 0;
  let prog = PROGRESSIONS[0];
  let keyPattern = [0, 3, 6, 8, 11, 14];
  let leadCursor = 2;

  function next() {
    const slot = barIndex % 4;
    if (slot === 0) {
      if (cycle % 2 === 0) prog = pick(PROGRESSIONS);
      keyPattern = pick([
        [0, 3, 6, 8, 11, 14],
        [0, 2, 6, 8, 10, 14],
        [0, 3, 6, 10, 12, 14]
      ]);
      cycle++;
    }
    barIndex++;

    const phase = PHASES[(cycle - 1) % PHASES.length];
    const energy = { hush: 0.34, ripple: 0.56, motion: 0.80, ember: 0.44 }[phase];
    const chord = CHORDS[prog[slot]];

    // Gentle organic bassline
    const bass = [];
    if (phase === 'hush' || phase === 'ember') {
      bass.push({ step: 0, pitch: chord.root, length: 2.8, velocity: 0.82 });
    } else {
      bass.push({ step: 0, pitch: chord.root, length: 1.5, velocity: 0.88 });
      bass.push({ step: 6, pitch: chord.fifth, length: 0.8, velocity: 0.65 });
      bass.push({ step: 10, pitch: chord.root, length: 1.2, velocity: 0.78 });
    }

    // Broken-chord tape keys (human micro-swing on odd steps)
    const arp = Array.from({ length: 16 }, (_, s) => {
      if (phase === 'hush' && !([0, 6, 12].includes(s))) return null;
      if (phase !== 'hush' && !keyPattern.includes(s) && !(phase === 'motion' && s % 2 === 0 && rand() < 0.4)) return null;
      const pitch = chord.voicing[(s + slot) % chord.voicing.length];
      return {
        pitch,
        velocity: 0.45 + 0.25 * energy + rand() * 0.14,
        offset: (s % 2 === 1 ? 0.014 : 0) + (rand() - 0.5) * 0.009
      };
    });

    // Breathy woodwind melody in A3..E4
    const lead = [];
    if (phase !== 'hush' || slot >= 2) {
      const notes = phase === 'motion' ? 2 : 1;
      for (let i = 0; i < notes; i++) {
        const beat = i === 0 ? (slot % 2 === 0 ? 1 : 1.5) : 3.5;
        leadCursor = Math.max(0, Math.min(chord.tones.length - 1, leadCursor + pick([-1, 1])));
        const pitch = chord.tones[leadCursor];
        lead.push({
          beat,
          pitch,
          length: i === 0 ? (notes === 2 ? 2.2 : 2.8) : 1.4,
          velocity: 0.68 + rand() * 0.12
        });
      }
    }

    // Soft brushed breakbeat percussion
    const drums = Array.from({ length: 16 }, (_, s) => ({
      kick: phase === 'motion'
        ? (s === 0 || s === 6 || s === 10)
        : (phase === 'ripple' ? (s === 0 || s === 10) : (s === 0 && slot % 2 === 0)),
      brush: phase !== 'hush' && (s === 4 || s === 12 || (phase === 'motion' && s === 15)),
      shaker: phase === 'motion' && s % 2 === 1
    }));

    return {
      index: barIndex,
      chord: chord.label,
      voicing: chord.voicing,
      bass,
      arp,
      drums,
      lead,
      phase,
      energy,
      movement: Math.min(1, arp.filter(Boolean).length / 10 * 0.6 + (lead.length ? 0.35 : 0.1))
    };
  }

  return { next };
}

export function createSynth(ctx, { beatSeconds, stepSeconds, barSeconds }) {
  const console = makeMasterConsole(ctx, { shelfHz: 4600, shelfDb: -2.4, gainLevel: 0.8 });
  const noises = createNoiseBuffers(ctx);
  const chorus = makeJunoChorus(ctx, 0.3);
  const delay = makeTapeDelay(ctx, {
    leftTime: beatSeconds * 0.75,
    rightTime: beatSeconds * 0.5,
    feedback: 0.36,
    lowcut: 260,
    highcut: 2200,
    wet: 0.25
  });
  const reverb = makeDarkReverb(ctx, 4.4, 2500, 170);

  const keyBus = new GainNode(ctx, { gain: 0.9 });
  const padBus = new GainNode(ctx, { gain: 0.65 });
  const windBus = new GainNode(ctx, { gain: 0.9 });
  const bassBus = new GainNode(ctx, { gain: 0.88 });
  const drumBus = new GainNode(ctx, { gain: 0.8 });

  keyBus.connect(chorus.input);
  keyBus.connect(new GainNode(ctx, { gain: 0.45 })).connect(delay.input);
  keyBus.connect(new GainNode(ctx, { gain: 0.42 })).connect(reverb.input);
  padBus.connect(chorus.input);
  padBus.connect(new GainNode(ctx, { gain: 0.55 })).connect(reverb.input);
  windBus.connect(console.input);
  windBus.connect(new GainNode(ctx, { gain: 0.55 })).connect(delay.input);
  windBus.connect(new GainNode(ctx, { gain: 0.5 })).connect(reverb.input);
  bassBus.connect(console.input);
  drumBus.connect(console.input);
  drumBus.connect(new GainNode(ctx, { gain: 0.16 })).connect(reverb.input);

  chorus.output.connect(console.input);
  delay.output.connect(console.input);
  reverb.output.connect(console.input);

  // Tactile tape-saturated felt key
  function playTapeKey(note, t) {
    const f = hz(note.pitch);
    const ts = Math.max(0, t + (note.offset || 0));
    const end = ts + 1.4;
    const sat = makeSaturator(ctx, 1.4, 0.05);
    const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 1200, Q: 0.7 });
    lp.frequency.setValueAtTime(1750, ts).exponentialRampToValueAtTime(520, end);
    const env = new GainNode(ctx, { gain: 0 });
    env.gain.setValueAtTime(0, ts)
      .linearRampToValueAtTime(0.085 * note.velocity, ts + 0.008)
      .exponentialRampToValueAtTime(0.0001, end);
    const pan = new StereoPannerNode(ctx, { pan: ((note.pitch - 55) / 14) * 0.5 });
    sat.connect(lp).connect(env).connect(pan).connect(keyBus);

    const tri = new OscillatorNode(ctx, { type: 'triangle', frequency: f, detune: -2 });
    const sine = new OscillatorNode(ctx, { type: 'sine', frequency: f, detune: 3 });
    const sg = new GainNode(ctx, { gain: 0.55 });
    tri.connect(sat);
    sine.connect(sg).connect(sat);
    tri.start(ts);
    sine.start(ts);
    tri.stop(end + 0.02);
    sine.stop(end + 0.02);
  }

  // Soft warm ambient bed
  function playBed(voicing, t, energy) {
    const end = t + barSeconds + 2.2;
    const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 480 + energy * 280, Q: 0.65 });
    const env = new GainNode(ctx, { gain: 0 });
    env.gain.setValueAtTime(0, t).linearRampToValueAtTime(0.032, t + 1.0)
      .setValueAtTime(0.032, t + barSeconds).linearRampToValueAtTime(0, end);
    lp.connect(env).connect(padBus);
    for (const midi of voicing.slice(0, 4)) {
      const o = new OscillatorNode(ctx, { type: 'sine', frequency: hz(midi) });
      o.connect(lp);
      o.start(t);
      o.stop(end + 0.03);
    }
  }

  // Breathy analog flute/woodwind voice (sine + gentle filtered pink air + delayed vibrato)
  function playWoodwind(note, t) {
    const dur = note.length * beatSeconds;
    const end = t + dur + 0.55;
    const f = hz(note.pitch);
    const amp = new GainNode(ctx, { gain: 0 });
    const peak = 0.14 * note.velocity;
    amp.gain.setValueAtTime(0, t)
      .linearRampToValueAtTime(peak, t + 0.14)
      .setValueAtTime(peak * 0.85, t + dur)
      .linearRampToValueAtTime(0, end);
    amp.connect(windBus);

    const vib = new GainNode(ctx, { gain: 0 });
    vib.gain.setValueAtTime(0, t).setValueAtTime(0, t + 0.35).linearRampToValueAtTime(5.5, t + 0.8);
    const vibLfo = new OscillatorNode(ctx, { type: 'sine', frequency: 4.9 });
    vibLfo.connect(vib);
    vibLfo.start(t);
    vibLfo.stop(end + 0.03);

    const tone = new OscillatorNode(ctx, { type: 'sine', frequency: f });
    const over = new OscillatorNode(ctx, { type: 'triangle', frequency: f * 2 });
    const og = new GainNode(ctx, { gain: 0.12 });
    vib.connect(tone.detune);
    vib.connect(over.detune);
    tone.connect(amp);
    over.connect(og).connect(amp);
    tone.start(t);
    over.start(t);
    tone.stop(end + 0.03);
    over.stop(end + 0.03);

    // Subtle breath chiff
    const breath = new AudioBufferSourceNode(ctx, { buffer: noises.pink });
    const bp = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: Math.min(2600, f * 2.5), Q: 2.2 });
    const bg = new GainNode(ctx, { gain: 0 });
    bg.gain.setValueAtTime(0, t).linearRampToValueAtTime(peak * 0.22, t + 0.08).exponentialRampToValueAtTime(0.0001, t + dur * 0.85);
    breath.connect(bp).connect(bg).connect(amp);
    breath.start(t, 0.1, dur);
  }

  function playBass(note, t) {
    const dur = note.length * beatSeconds;
    const end = t + dur + 0.16;
    const f = hz(note.pitch);
    const g = new GainNode(ctx, { gain: 0 });
    g.gain.setValueAtTime(0, t).linearRampToValueAtTime(0.22 * note.velocity, t + 0.025).exponentialRampToValueAtTime(0.0001, end);
    g.connect(bassBus);
    const sub = new OscillatorNode(ctx, { type: 'sine', frequency: f });
    const tri = new OscillatorNode(ctx, { type: 'triangle', frequency: f * 2 });
    const tg = new GainNode(ctx, { gain: 0.24 });
    sub.connect(g);
    tri.connect(tg).connect(g);
    sub.start(t);
    tri.start(t);
    sub.stop(end + 0.02);
    tri.stop(end + 0.02);
  }

  function playSoftKick(t) {
    const g = new GainNode(ctx, { gain: 0 });
    g.gain.setValueAtTime(0, t).linearRampToValueAtTime(0.42, t + 0.008).exponentialRampToValueAtTime(0.0001, t + 0.32);
    g.connect(drumBus);
    const o = new OscillatorNode(ctx, { type: 'sine', frequency: 118 });
    o.frequency.setValueAtTime(118, t).exponentialRampToValueAtTime(42, t + 0.06);
    o.connect(g);
    o.start(t);
    o.stop(t + 0.34);
  }

  function playBrush(t, level = 0.07) {
    const src = new AudioBufferSourceNode(ctx, { buffer: noises.pink });
    const bp = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 2400, Q: 0.9 });
    const g = new GainNode(ctx, { gain: 0 });
    g.gain.setValueAtTime(0, t).linearRampToValueAtTime(level, t + 0.012).exponentialRampToValueAtTime(0.0001, t + 0.14);
    src.connect(bp).connect(g).connect(drumBus);
    src.start(t, 0.2, 0.16);
  }

  function playBar(bar, t) {
    playBed(bar.voicing, t, bar.energy);
    for (const n of bar.bass) playBass(n, t + n.step * stepSeconds);
    bar.arp.forEach((n, s) => {
      if (n) playTapeKey(n, t + s * stepSeconds);
    });
    for (const n of bar.lead) playWoodwind(n, t + (n.beat - 1) * beatSeconds);
    bar.drums.forEach((d, s) => {
      const st = t + s * stepSeconds;
      if (d.kick) playSoftKick(st);
      if (d.brush) playBrush(st, 0.075);
      if (d.shaker) playBrush(st, 0.032);
    });
  }

  function dispose(t) {
    chorus.stop(t);
    delay.stop(t);
  }

  return { console, playBar, dispose };
}
