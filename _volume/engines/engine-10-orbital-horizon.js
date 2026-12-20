// ENGINE 10 — ORBITAL HORIZON (116 BPM · F# Dorian / Harmonic)
// Glass × Cinema fusion: ORBITAL POLYRHYTHM's shimmering 6-note FM glass
// marimba cell, Reese undertow, and Bodzin Moog 5th-harmonic counter-lead
// suspended inside EVENT HORIZON's colossal bowed brass swells, cavernous
// dark hall, felt-piano echoes, and taiko impacts.

import {
  hz, mulberry32, createNoiseBuffers, makeMasterConsole, makeLadderLP,
  makeJunoChorus, makeTapeDelay, makeDarkReverb, pumpBus
} from './dsp.js';

export const meta = {
  id: 'orbital-horizon',
  code: 'ENG-10',
  name: 'ORBITAL HORIZON',
  subtitle: 'Glass × Cinema · FM Ostinato + Brass Swells + Felt-Bell Counter-Line',
  bpm: 116,
  key: 'F# Dorian / Harmonic',
  defaultSeed: 0x4F524254,
  description: 'Dark sci-fi propulsion: a crystalline 6-note FM glass cell weaves through massive bowed brass swells, felt-piano echoes, Reese sub growl, taiko impacts, and a warm felt-bell counter-line.'
};

const DORIAN = [0, 2, 3, 5, 7, 9, 10, 12, 14, 15, 17, 19];
const CHORDS = {
  Fsm9:  { root: 30, fifth: 37, voicing: [42, 49, 52, 54, 57, 61], anchors: [0, 3, 7, 10], label: 'F#m9' },
  Dmaj9: { root: 38, fifth: 33, voicing: [50, 54, 57, 61, 64],     anchors: [3, 7, 8, 12], label: 'Dmaj9' },
  Bm9:   { root: 35, fifth: 42, voicing: [47, 50, 54, 57, 61],     anchors: [0, 5, 8, 12], label: 'Bm9' },
  Cs7b9: { root: 37, fifth: 32, voicing: [49, 53, 59, 62, 65],     anchors: [2, 7, 9, 10], label: 'C#7(b9)' }
};

const CYCLES = [
  ['Fsm9', 'Dmaj9', 'Bm9', 'Cs7b9'],
  ['Fsm9', 'Fsm9', 'Dmaj9', 'Cs7b9'],
  ['Bm9', 'Fsm9', 'Dmaj9', 'Cs7b9']
];

const ARCS = ['void', 'orbit', 'monolith', 'eclipse'];

export function createScore(seed = meta.defaultSeed) {
  const rand = mulberry32(seed);
  const pick = arr => arr[Math.floor(rand() * arr.length)];

  let barIndex = 0;
  let phraseIdx = 0;
  let ostinato = [0, 4, 6, 3, 7, 5];
  let polyCursor = 0;
  let prog = CYCLES[0];

  function mutateOstinato() {
    const slot = Math.floor(rand() * ostinato.length);
    ostinato = ostinato.map((v, i) =>
      i === slot ? Math.max(1, Math.min(DORIAN.length - 2, v + pick([-2, -1, 1, 2]))) : v
    );
    if (slot === 0) ostinato[0] = pick([0, 2, 4]);
  }

  function next() {
    const slot = barIndex % 4;
    if (slot === 0) {
      if (phraseIdx > 0) mutateOstinato();
      if (phraseIdx % 2 === 0) prog = pick(CYCLES);
      phraseIdx++;
    }
    barIndex++;

    const arc = ARCS[(phraseIdx - 1) % ARCS.length];
    const energy = { void: 0.36, orbit: 0.64, monolith: 0.92, eclipse: 0.46 }[arc];
    const chord = CHORDS[prog[slot]];

    const activeSteps = arc === 'void' || arc === 'eclipse'
      ? [0, 3, 6, 10, 12]
      : [0, 2, 3, 5, 6, 8, 9, 11, 12, 14, 15];

    const arp = Array.from({ length: 16 }, (_, s) => {
      if (!activeSteps.includes(s)) return null;
      const cellIdx = polyCursor++ % ostinato.length;
      let semi = DORIAN[ostinato[cellIdx]];
      if (s === 0) semi = chord.anchors[phraseIdx % chord.anchors.length];
      const accent = cellIdx === 0 || cellIdx === 3;
      return {
        pitch: 54 + semi,
        velocity: (accent ? 0.76 : 0.5) * (0.68 + 0.32 * energy),
        timbre: accent ? 1.4 : 0.85
      };
    });

    const bass = [];
    if (arc === 'void' || arc === 'eclipse') {
      bass.push({ step: 0, pitch: chord.root, length: 3.4, velocity: 0.9, reese: true });
    } else {
      bass.push({ step: 0, pitch: chord.root, length: 1.4, velocity: 0.95, reese: true });
      bass.push({ step: 6, pitch: chord.root + 12, length: 0.5, velocity: 0.72, reese: false });
      bass.push({ step: 8, pitch: chord.root, length: 1.2, velocity: 0.88, reese: true });
      bass.push({ step: 14, pitch: slot === 3 ? chord.fifth : chord.root + 12, length: 0.5, velocity: 0.76, reese: false });
    }

    const felt = [];
    if (arc === 'void' || arc === 'eclipse' || (arc === 'orbit' && slot % 2 === 0)) {
      felt.push({ beat: 1, pitch: 54 + chord.anchors[slot % chord.anchors.length], length: 2.5, velocity: 0.74 });
      if (slot % 2 === 1) felt.push({ beat: 3.5, pitch: 54 + chord.anchors[(slot + 1) % chord.anchors.length], length: 1.5, velocity: 0.64 });
    }

    const lead = [];
    if (arc === 'monolith' || (arc === 'orbit' && slot >= 2)) {
      const a = chord.anchors[slot % chord.anchors.length];
      const b = chord.anchors[(slot + 2) % chord.anchors.length];
      if (slot % 2 === 0) {
        lead.push({ beat: 1, pitch: 54 + Math.min(10, a), length: 2.5, velocity: 0.78 });
        lead.push({ beat: 3.5, pitch: 54 + Math.min(10, b), length: 1.5, velocity: 0.72 });
      } else {
        lead.push({ beat: 1, pitch: 54 + Math.min(10, b), length: 3.0, velocity: 0.82 });
        if (arc === 'monolith') lead.push({ beat: 4, pitch: 54 + DORIAN[5], length: 1.0, velocity: 0.74 });
      }
    }

    const drums = Array.from({ length: 16 }, (_, s) => ({
      taiko: (arc === 'monolith' && (s === 0 || s === 8 || (slot === 3 && s === 12))) || (slot === 0 && s === 0),
      kick: arc === 'orbit' && (s === 0 || s === 8),
      hat: arc === 'monolith' && (s % 4 === 2),
      shaker: arc === 'monolith' && s % 2 === 1
    }));

    return {
      index: barIndex,
      chord: chord.label,
      voicing: chord.voicing,
      bass,
      arp,
      felt,
      drums,
      lead,
      phase: arc,
      energy,
      movement: Math.min(1, arp.filter(Boolean).length / 12 * 0.65 + (lead.length ? 0.35 : 0.1))
    };
  }

  return { next };
}

export function createSynth(ctx, { beatSeconds, stepSeconds, barSeconds }) {
  const console = makeMasterConsole(ctx, { shelfHz: 5000, shelfDb: -2.0, gainLevel: 0.8 });
  const noises = createNoiseBuffers(ctx);
  const chorus = makeJunoChorus(ctx, 0.34);
  const delay = makeTapeDelay(ctx, {
    leftTime: stepSeconds * 3,
    rightTime: stepSeconds * 6,
    feedback: 0.44,
    lowcut: 240,
    highcut: 2600,
    wet: 0.31
  });
  const reverb = makeDarkReverb(ctx, 5.2, 2500, 150);

  const ducked = new GainNode(ctx, { gain: 1 });
  const drumBus = new GainNode(ctx, { gain: 0.88 });
  const brassBus = new GainNode(ctx, { gain: 0.76 });
  const pluckBus = new GainNode(ctx, { gain: 0.86 });
  const feltBus = new GainNode(ctx, { gain: 0.88 });
  const leadBus = new GainNode(ctx, { gain: 0.86 });
  const bassBus = new GainNode(ctx, { gain: 0.92 });

  ducked.connect(console.input);
  drumBus.connect(console.input);
  chorus.output.connect(ducked);
  delay.output.connect(ducked);
  reverb.output.connect(console.input);

  brassBus.connect(ducked);
  brassBus.connect(new GainNode(ctx, { gain: 0.76 })).connect(reverb.input);
  pluckBus.connect(ducked);
  pluckBus.connect(new GainNode(ctx, { gain: 0.68 })).connect(delay.input);
  pluckBus.connect(new GainNode(ctx, { gain: 0.34 })).connect(reverb.input);
  feltBus.connect(console.input);
  feltBus.connect(new GainNode(ctx, { gain: 0.72 })).connect(delay.input);
  feltBus.connect(new GainNode(ctx, { gain: 0.54 })).connect(reverb.input);
  leadBus.connect(chorus.input);
  leadBus.connect(new GainNode(ctx, { gain: 0.48 })).connect(delay.input);
  leadBus.connect(new GainNode(ctx, { gain: 0.46 })).connect(reverb.input);
  bassBus.connect(ducked);
  drumBus.connect(new GainNode(ctx, { gain: 0.42 })).connect(reverb.input);

  function playGlass(note, t, step) {
    const f = hz(note.pitch);
    const end = t + stepSeconds * 2.1 + 0.16;
    const amp = new GainNode(ctx, { gain: 0 });
    const peak = 0.125 * note.velocity;
    amp.gain.setValueAtTime(0, t).linearRampToValueAtTime(peak, t + 0.004).exponentialRampToValueAtTime(peak * 0.18, t + 0.14).exponentialRampToValueAtTime(0.0001, end);
    amp.connect(new StereoPannerNode(ctx, { pan: Math.sin(step * 1.3) * 0.5 })).connect(pluckBus);
    const carrier = new OscillatorNode(ctx, { type: 'sine', frequency: f });
    const mod = new OscillatorNode(ctx, { type: 'sine', frequency: f * 2 });
    const modIndex = new GainNode(ctx, { gain: 0 });
    modIndex.gain.setValueAtTime(f * 1.6 * note.timbre, t).exponentialRampToValueAtTime(f * 0.08, t + 0.085).linearRampToValueAtTime(0, end);
    mod.connect(modIndex).connect(carrier.frequency);
    carrier.connect(amp);
    carrier.start(t);
    mod.start(t);
    carrier.stop(end + 0.02);
    mod.stop(end + 0.02);
  }

  function playBrass(voicing, t, energy) {
    const end = t + barSeconds + 2.4;
    const ladder = makeLadderLP(ctx, 300, 1.0, 1.85);
    const peakCut = 400 + energy * 1400;
    for (const f of [ladder.stage1.frequency, ladder.stage2.frequency]) {
      f.setValueAtTime(210, t).exponentialRampToValueAtTime(peakCut, t + barSeconds * 0.62).exponentialRampToValueAtTime(270, end);
    }
    const env = new GainNode(ctx, { gain: 0 });
    const peak = 0.036 + energy * 0.024;
    env.gain.setValueAtTime(0, t).linearRampToValueAtTime(peak, t + barSeconds * 0.42).setValueAtTime(peak * 0.84, t + barSeconds * 0.9).linearRampToValueAtTime(0, end);
    ladder.output.connect(env).connect(brassBus);
    voicing.slice(0, 5).forEach((midi, i) => {
      const f = hz(midi);
      const pan = new StereoPannerNode(ctx, { pan: ((i / 4) * 2 - 1) * 0.72 });
      pan.connect(ladder.input);
      for (const det of [-9, 9]) {
        const saw = new OscillatorNode(ctx, { type: 'sawtooth', frequency: f, detune: det });
        saw.connect(pan);
        saw.start(t);
        saw.stop(end + 0.05);
      }
    });
  }

  function playFelt(note, t) {
    const f = hz(note.pitch);
    const end = t + 2.8;
    const env = new GainNode(ctx, { gain: 0 });
    env.gain.setValueAtTime(0, t).linearRampToValueAtTime(0.13 * note.velocity, t + 0.008).exponentialRampToValueAtTime(0.028, t + 0.45).exponentialRampToValueAtTime(0.0001, end);
    const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 1100, Q: 0.65 });
    lp.frequency.setValueAtTime(1600, t).exponentialRampToValueAtTime(420, t + 0.9);
    lp.connect(env).connect(feltBus);
    const tri = new OscillatorNode(ctx, { type: 'triangle', frequency: f });
    const ov = new OscillatorNode(ctx, { type: 'sine', frequency: f * 2.002 });
    const og = new GainNode(ctx, { gain: 0.2 });
    tri.connect(lp);
    ov.connect(og).connect(lp);
    tri.start(t);
    ov.start(t);
    tri.stop(end + 0.03);
    ov.stop(end + 0.03);
  }

  // Warm felt-bell counter-line (replaces the resonant saw Moog)
  function playCounterBell(note, t, energy) {
    const dur = note.length * beatSeconds;
    const f = hz(note.pitch);
    const end = t + dur + 1.4;
    const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 920 + energy * 720, Q: 0.65 });
    lp.frequency.setValueAtTime(1350 + energy * 750, t).exponentialRampToValueAtTime(400, end);
    const amp = new GainNode(ctx, { gain: 0 });
    const peak = 0.14 * note.velocity;
    amp.gain.setValueAtTime(0, t).linearRampToValueAtTime(peak, t + 0.02).exponentialRampToValueAtTime(peak * 0.34, t + dur * 0.7).exponentialRampToValueAtTime(0.0001, end);
    lp.connect(amp).connect(leadBus);
    const fund = new OscillatorNode(ctx, { type: 'sine', frequency: f });
    const warm = new OscillatorNode(ctx, { type: 'triangle', frequency: f, detune: 3 });
    const wg = new GainNode(ctx, { gain: 0.32 });
    const over = new OscillatorNode(ctx, { type: 'sine', frequency: f * 2 });
    const og = new GainNode(ctx, { gain: 0.18 });
    fund.connect(lp); warm.connect(wg).connect(lp); over.connect(og).connect(lp);
    fund.start(t); warm.start(t); over.start(t);
    fund.stop(end + 0.03); warm.stop(end + 0.03); over.stop(end + 0.03);
  }

  function playBass(note, t) {
    const dur = note.length * beatSeconds;
    const end = t + dur + 0.14;
    const f = hz(note.pitch);
    const amp = new GainNode(ctx, { gain: 0 });
    const peak = 0.24 * note.velocity;
    amp.gain.setValueAtTime(0, t).linearRampToValueAtTime(peak, t + 0.015).setValueAtTime(peak * 0.82, t + dur * 0.8).linearRampToValueAtTime(0, end);
    amp.connect(bassBus);
    const sub = new OscillatorNode(ctx, { type: 'sine', frequency: f });
    sub.connect(amp);
    sub.start(t);
    sub.stop(end + 0.02);
    if (note.reese) {
      const lp = makeLadderLP(ctx, 210, 1.1, 1.65);
      const rg = new GainNode(ctx, { gain: 0.36 });
      lp.output.connect(rg).connect(amp);
      for (const det of [-11, 11]) {
        const saw = new OscillatorNode(ctx, { type: 'sawtooth', frequency: f * 2, detune: det });
        saw.connect(lp.input);
        saw.start(t);
        saw.stop(end + 0.02);
      }
    }
  }

  function playTaiko(t, level = 0.46) {
    const end = t + 0.85;
    const g = new GainNode(ctx, { gain: 0 });
    g.gain.setValueAtTime(0, t).linearRampToValueAtTime(level, t + 0.01).exponentialRampToValueAtTime(0.0001, end);
    g.connect(drumBus);
    const o = new OscillatorNode(ctx, { type: 'sine', frequency: 112 });
    o.frequency.setValueAtTime(112, t).exponentialRampToValueAtTime(34, t + 0.16);
    o.connect(g);
    o.start(t);
    o.stop(end + 0.03);
    pumpBus(ducked, t, 0.62, 0.014, 0.24);
  }

  function playPerc(t, freq, dur, level, type = 'highpass') {
    const src = new AudioBufferSourceNode(ctx, { buffer: noises.pink });
    const flt = new BiquadFilterNode(ctx, { type, frequency: freq, Q: 1.2 });
    const g = new GainNode(ctx, { gain: 0 });
    g.gain.setValueAtTime(0, t).linearRampToValueAtTime(level, t + 0.002).exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(flt).connect(g).connect(drumBus);
    src.start(t, 0.08, dur + 0.02);
  }

  function playBar(bar, t, nextBar) {
    playBrass(bar.voicing, t, bar.energy);
    for (const n of bar.bass) playBass(n, t + n.step * stepSeconds);
    bar.arp.forEach((n, s) => { if (n) playGlass(n, t + s * stepSeconds, s); });
    for (const n of bar.felt) playFelt(n, t + (n.beat - 1) * beatSeconds);
    bar.drums.forEach((d, s) => {
      const st = t + s * stepSeconds;
      if (d.taiko) playTaiko(st, 0.46);
      else if (d.kick) playTaiko(st, 0.36);
      if (d.hat) playPerc(st, 7200, 0.048, 0.06, 'highpass');
      if (d.shaker) playPerc(st, 5600, 0.034, 0.034, 'bandpass');
    });
    if (bar.lead.length) {
      for (const n of bar.lead) playCounterBell(n, t + (n.beat - 1) * beatSeconds, bar.energy);
    }
  }

  function dispose(t) {
    chorus.stop(t);
    delay.stop(t);
  }

  return { console, playBar, dispose };
}
