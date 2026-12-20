// ENGINE 02 — ORBITAL POLYRHYTHM (122 BPM · F# Dorian)
// Jon Hopkins × Bicep × Stephan Bodzin. Phase-locked 6-note crystalline FM
// marimba/glass cells interlock over a 4/4 pulse, warm Reese undertow, and a
// singing low Moog counter-line.

import {
  hz, mulberry32, createNoiseBuffers, makeMasterConsole, makeLadderLP,
  makeJunoChorus, makeTapeDelay, makeDarkReverb, pumpBus
} from './dsp.js';

export const meta = {
  id: 'orbital-polyrhythm',
  code: 'ENG-02',
  name: 'ORBITAL POLYRHYTHM',
  subtitle: '2-Op Glass/Wood FM Ostinato · Reese Sub · Warm Felt-Bell Counter-Line',
  bpm: 122,
  key: 'F# Dorian',
  defaultSeed: 0x4F524254,
  description: 'A 6-note Dorian glass-marimba cell phases against a 16-step pulse, mutating one tone per 4-bar cycle while a warm felt-bell counter-line blooms underneath.'
};

// F# Dorian intervals from F#3 (54): 0, 2, 3, 5, 7, 9 (D#!), 10, 12, 14, 15, 17, 19
const DORIAN = [0, 2, 3, 5, 7, 9, 10, 12, 14, 15, 17, 19];

const CHORDS = {
  Fsm9:  { root: 30, fifth: 37, voicing: [49, 52, 54, 57, 61], anchors: [0, 3, 7, 10], label: 'F#m9' },
  Dmaj9: { root: 38, fifth: 33, voicing: [50, 54, 57, 61, 64], anchors: [3, 7, 8, 12], label: 'Dmaj9' },
  Bm9:   { root: 35, fifth: 42, voicing: [47, 50, 54, 57, 61], anchors: [0, 5, 8, 12], label: 'Bm9' },
  Csm7:  { root: 37, fifth: 32, voicing: [49, 52, 56, 59, 63], anchors: [2, 7, 9, 10], label: 'C#m7(11)' },
  Emaj9: { root: 28, fifth: 35, voicing: [47, 51, 56, 59, 63], anchors: [2, 5, 9, 10], label: 'Emaj9' }
};

const CYCLES = [
  ['Fsm9', 'Dmaj9', 'Bm9', 'Csm7'],
  ['Fsm9', 'Emaj9', 'Dmaj9', 'Csm7'],
  ['Bm9', 'Fsm9', 'Dmaj9', 'Csm7']
];

const ARCS = ['orbit', 'align', 'bloom', 'zenith', 'eclipse'];

export function createScore(seed = meta.defaultSeed) {
  const rand = mulberry32(seed);
  const pick = arr => arr[Math.floor(rand() * arr.length)];

  let barIndex = 0;
  let phraseIdx = 0;
  let ostinato = [0, 4, 6, 3, 7, 5]; // Indices into DORIAN — hypnotic 6-note cell
  let polyStepCursor = 0;
  let prog = CYCLES[0];

  function mutateOstinato() {
    const slot = Math.floor(rand() * ostinato.length);
    const delta = pick([-2, -1, 1, 2]);
    ostinato = ostinato.map((v, i) =>
      i === slot ? Math.max(1, Math.min(DORIAN.length - 2, v + delta)) : v
    );
    // Keep index 0 grounded on root/3rd/5th for coherence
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
    const energy = { orbit: 0.38, align: 0.62, bloom: 0.82, zenith: 0.94, eclipse: 0.44 }[arc];
    const chord = CHORDS[prog[slot]];

    // Polyrhythmic 6-note ostinato across 16 steps (dotted-16th / Euclidean-like spacing
    // on lower energy, full interlocking 16ths with 3-against-4 accents on high energy)
    const activeSteps = arc === 'orbit'
      ? [0, 3, 6, 9, 12, 14]
      : arc === 'eclipse'
      ? [0, 3, 6, 10, 12]
      : [0, 2, 3, 5, 6, 8, 9, 11, 12, 14, 15];

    const arp = Array.from({ length: 16 }, (_, s) => {
      if (!activeSteps.includes(s)) return null;
      const cellIdx = polyStepCursor++ % ostinato.length;
      let semi = DORIAN[ostinato[cellIdx]];
      // Gently pull step 0 to a chord tone so harmonic shifts always land cleanly
      if (s === 0) semi = chord.anchors[phraseIdx % chord.anchors.length];
      const accent = cellIdx === 0 || cellIdx === 3;
      return {
        pitch: 54 + semi, // F#3 .. C#5 warm marimba/glass register
        velocity: (accent ? 0.78 : 0.52) * (0.7 + 0.3 * energy),
        timbre: accent ? 1.35 : 0.85
      };
    });

    // Deep Reese + Sub bassline
    const bass = [];
    if (arc === 'orbit' || arc === 'eclipse') {
      bass.push({ step: 0, pitch: chord.root, length: 2.6, velocity: 0.9, reese: true });
      bass.push({ step: 11, pitch: chord.fifth, length: 1.1, velocity: 0.72, reese: false });
    } else {
      bass.push({ step: 0, pitch: chord.root, length: 1.4, velocity: 0.96, reese: true });
      bass.push({ step: 6, pitch: chord.root + 12, length: 0.5, velocity: 0.74, reese: false });
      bass.push({ step: 8, pitch: chord.root, length: 1.2, velocity: 0.88, reese: true });
      bass.push({ step: 14, pitch: slot === 3 ? chord.fifth : chord.root + 12, length: 0.5, velocity: 0.78, reese: false });
    }

    // Bodzin low singing Moog counter-lead on bloom & zenith
    const lead = [];
    if (arc === 'bloom' || arc === 'zenith') {
      const anchorA = chord.anchors[slot % chord.anchors.length];
      const anchorB = chord.anchors[(slot + 2) % chord.anchors.length];
      if (slot % 2 === 0) {
        lead.push({ beat: 1, pitch: 42 + anchorA + 12, length: 2.5, velocity: 0.78 });
        lead.push({ beat: 3.5, pitch: 42 + anchorB + 12, length: 1.5, velocity: 0.72 });
      } else {
        lead.push({ beat: 1, pitch: 42 + anchorB + 12, length: 3.0, velocity: 0.82 });
        if (arc === 'zenith') {
          lead.push({ beat: 4, pitch: 42 + DORIAN[5] + 12, length: 1.0, velocity: 0.74 }); // Dorian D#4 highlight
        }
      }
    }

    // Drums: crisp hypnotic dance pulse with ghost shuffles
    const drums = Array.from({ length: 16 }, (_, s) => ({
      kick: (arc === 'align' || arc === 'bloom' || arc === 'zenith')
        ? (s % 4 === 0)
        : (arc === 'eclipse' ? s === 0 : (s === 0 || s === 10)),
      hat: arc !== 'orbit' && (s % 4 === 2 || (arc === 'zenith' && (s === 7 || s === 15))),
      shaker: (arc === 'bloom' || arc === 'zenith') && (s % 2 === 1),
      clap: (arc === 'bloom' || arc === 'zenith') && (s === 4 || s === 12),
      rim: arc === 'align' && s === 12
    }));

    return {
      index: barIndex,
      chord: chord.label,
      voicing: chord.voicing,
      bass,
      arp,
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
  const console = makeMasterConsole(ctx, { shelfHz: 5400, shelfDb: -1.8, gainLevel: 0.8 });
  const noises = createNoiseBuffers(ctx);
  const chorus = makeJunoChorus(ctx, 0.32);
  const delay = makeTapeDelay(ctx, {
    leftTime: stepSeconds * 3, // dotted-16th ping
    rightTime: stepSeconds * 6, // dotted-8th pong
    feedback: 0.41,
    lowcut: 280,
    highcut: 2900,
    wet: 0.28
  });
  const reverb = makeDarkReverb(ctx, 3.9, 3100, 180);

  const ducked = new GainNode(ctx, { gain: 1 });
  const drumBus = new GainNode(ctx, { gain: 0.88 });
  const pluckBus = new GainNode(ctx, { gain: 0.88 });
  const leadBus = new GainNode(ctx, { gain: 0.86 });
  const padBus = new GainNode(ctx, { gain: 0.7 });
  const bassBus = new GainNode(ctx, { gain: 0.92 });

  ducked.connect(console.input);
  drumBus.connect(console.input);
  chorus.output.connect(ducked);
  delay.output.connect(ducked);
  reverb.output.connect(console.input);

  pluckBus.connect(ducked);
  pluckBus.connect(new GainNode(ctx, { gain: 0.62 })).connect(delay.input);
  pluckBus.connect(new GainNode(ctx, { gain: 0.28 })).connect(reverb.input);

  leadBus.connect(chorus.input);
  leadBus.connect(new GainNode(ctx, { gain: 0.45 })).connect(delay.input);
  leadBus.connect(new GainNode(ctx, { gain: 0.38 })).connect(reverb.input);

  padBus.connect(chorus.input);
  padBus.connect(new GainNode(ctx, { gain: 0.5 })).connect(reverb.input);

  bassBus.connect(ducked);
  drumBus.connect(new GainNode(ctx, { gain: 0.06 })).connect(reverb.input);

  // 2-Operator warm glass/marimba FM pluck (sine carrier + 2:1 & 3:1 sine modulator
  // with fast exponential index decay — organic woody transient, warm pure tail).
  function playGlassPluck(note, t, step) {
    const f = hz(note.pitch);
    const dur = stepSeconds * 2.1;
    const end = t + dur + 0.16;

    const amp = new GainNode(ctx, { gain: 0 });
    const peak = 0.13 * note.velocity;
    amp.gain.setValueAtTime(0, t)
      .linearRampToValueAtTime(peak, t + 0.004)
      .exponentialRampToValueAtTime(peak * 0.18, t + 0.14)
      .exponentialRampToValueAtTime(0.0001, end);

    const pan = new StereoPannerNode(ctx, { pan: Math.sin(step * 1.3) * 0.48 });
    amp.connect(pan).connect(pluckBus);

    const carrier = new OscillatorNode(ctx, { type: 'sine', frequency: f });
    const mod = new OscillatorNode(ctx, { type: 'sine', frequency: f * 2 });
    const modIndex = new GainNode(ctx, { gain: 0 });
    modIndex.gain.setValueAtTime(f * 1.6 * note.timbre, t)
      .exponentialRampToValueAtTime(f * 0.08, t + 0.085)
      .linearRampToValueAtTime(0, end);

    mod.connect(modIndex).connect(carrier.frequency);
    carrier.connect(amp);

    // Subtle octave air harmonic
    const air = new OscillatorNode(ctx, { type: 'triangle', frequency: f * 2 });
    const airG = new GainNode(ctx, { gain: 0 });
    airG.gain.setValueAtTime(0.18, t).exponentialRampToValueAtTime(0.001, t + 0.09);
    air.connect(airG).connect(amp);

    carrier.start(t);
    mod.start(t);
    air.start(t);
    carrier.stop(end + 0.02);
    mod.stop(end + 0.02);
    air.stop(end + 0.02);
  }

  // Warm felt-bell / glass-rhodes counter-line (replaces the resonant saw Moog)
  function playCounterBell(note, t, energy) {
    const dur = note.length * beatSeconds;
    const f = hz(note.pitch);
    const end = t + dur + 1.4;
    const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 950 + energy * 750, Q: 0.65 });
    lp.frequency.setValueAtTime(1400 + energy * 800, t).exponentialRampToValueAtTime(420, end);
    const amp = new GainNode(ctx, { gain: 0 });
    const peak = 0.14 * note.velocity;
    amp.gain.setValueAtTime(0, t)
      .linearRampToValueAtTime(peak, t + 0.018)
      .exponentialRampToValueAtTime(peak * 0.35, t + dur * 0.7)
      .exponentialRampToValueAtTime(0.0001, end);
    lp.connect(amp).connect(leadBus);

    const fund = new OscillatorNode(ctx, { type: 'sine', frequency: f });
    const warm = new OscillatorNode(ctx, { type: 'triangle', frequency: f, detune: 3 });
    const wg = new GainNode(ctx, { gain: 0.32 });
    const over = new OscillatorNode(ctx, { type: 'sine', frequency: f * 2 });
    const og = new GainNode(ctx, { gain: 0.18 });
    fund.connect(lp);
    warm.connect(wg).connect(lp);
    over.connect(og).connect(lp);
    fund.start(t); warm.start(t); over.start(t);
    fund.stop(end + 0.03); warm.stop(end + 0.03); over.stop(end + 0.03);
  }

  function playPad(voicing, t, energy) {
    const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 520 + energy * 340, Q: 0.7 });
    const env = new GainNode(ctx, { gain: 0 });
    const end = t + barSeconds + 1.9;
    env.gain.setValueAtTime(0, t)
      .linearRampToValueAtTime(0.032, t + 0.95)
      .setValueAtTime(0.032, t + barSeconds)
      .linearRampToValueAtTime(0, end);
    lp.connect(env).connect(padBus);

    for (const midi of voicing) {
      const f = hz(midi);
      for (const det of [-6, 6]) {
        const o = new OscillatorNode(ctx, { type: 'triangle', frequency: f, detune: det });
        o.connect(lp);
        o.start(t);
        o.stop(end + 0.03);
      }
    }
  }

  function playBass(note, t) {
    const dur = note.length * beatSeconds;
    const end = t + dur + 0.12;
    const f = hz(note.pitch);
    const amp = new GainNode(ctx, { gain: 0 });
    const peak = 0.24 * note.velocity;
    amp.gain.setValueAtTime(0, t)
      .linearRampToValueAtTime(peak, t + 0.015)
      .setValueAtTime(peak * 0.82, t + dur * 0.8)
      .linearRampToValueAtTime(0, end);
    amp.connect(bassBus);

    const sub = new OscillatorNode(ctx, { type: 'sine', frequency: f });
    sub.connect(amp);
    sub.start(t);
    sub.stop(end + 0.02);

    if (note.reese) {
      const lp = makeLadderLP(ctx, 210, 1.1, 1.6);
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

  function playKick(t) {
    const g = new GainNode(ctx, { gain: 0 });
    g.gain.setValueAtTime(0, t)
      .linearRampToValueAtTime(0.52, t + 0.003)
      .exponentialRampToValueAtTime(0.0001, t + 0.33);
    g.connect(drumBus);
    const o = new OscillatorNode(ctx, { type: 'sine', frequency: 146 });
    o.frequency.setValueAtTime(146, t)
      .exponentialRampToValueAtTime(52, t + 0.038)
      .exponentialRampToValueAtTime(38, t + 0.25);
    o.connect(g);
    o.start(t);
    o.stop(t + 0.35);

    pumpBus(ducked, t, 0.6, 0.01, 0.19);
  }

  function playPerc(t, freq, dur, level, type = 'highpass') {
    const src = new AudioBufferSourceNode(ctx, { buffer: noises.pink });
    const flt = new BiquadFilterNode(ctx, { type, frequency: freq, Q: 1.3 });
    const g = new GainNode(ctx, { gain: 0 });
    g.gain.setValueAtTime(0, t)
      .linearRampToValueAtTime(level, t + 0.002)
      .exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(flt).connect(g).connect(drumBus);
    src.start(t, 0.08, dur + 0.02);
  }

  function playBar(bar, t, nextBar) {
    playPad(bar.voicing, t, bar.energy);
    for (const n of bar.bass) playBass(n, t + n.step * stepSeconds);
    bar.arp.forEach((n, s) => {
      if (n) playGlassPluck(n, t + s * stepSeconds, s);
    });
    bar.drums.forEach((d, s) => {
      const st = t + s * stepSeconds;
      if (d.kick) playKick(st);
      if (d.hat) playPerc(st, 7400, 0.048, 0.075, 'highpass');
      if (d.shaker) playPerc(st, 5600, 0.035, 0.038, 'bandpass');
      if (d.clap) playPerc(st, 1450, 0.15, 0.14, 'bandpass');
      if (d.rim) playPerc(st, 2200, 0.032, 0.09, 'bandpass');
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
