// ENGINE 12 — ASTRAL CATHEDRAL (118 BPM · F# Dorian → A Major Lift → F# Harmonic)
// Pass 04 flagship evolution of VELVET ORBIT × ORBITAL HORIZON.
// Adds true minimal-movement voice leading, a 16-bar macro harmonic arc
// (relative-major lift on climax then C#7(b9) drop home), call-and-response
// between the FM glass cell and Moog/brass voice, cosmic air bed, shimmer
// cathedral return, and phrase-boundary transition sweeps.

import {
  hz, mulberry32, createNoiseBuffers, makeMasterConsole, makeLadderLP,
  makeJunoChorus, makeTapeDelay, makeDarkReverb, makeShimmerReturn,
  voiceLead, pumpBus
} from './dsp.js';

export const meta = {
  id: 'astral-cathedral',
  code: 'ENG-12',
  name: 'ASTRAL CATHEDRAL',
  subtitle: 'Voice-Led Macro Arc · Shimmer Hall · Glass × Felt-Bell Call & Response',
  bpm: 118,
  key: 'F# Dorian → A Major',
  defaultSeed: 0x44AFC0E6,
  description: 'Pass 04 flagship: voice-led inversions glide through a 16-bar arc with a temporary A-major lift, shimmer cathedral return, and call-and-response between FM glass and a warm felt-bell lead.'
};

const DORIAN = [0, 2, 3, 5, 7, 9, 10, 12, 14, 15, 17, 19]; // F#3 (54) .. C#5 (73)
const CHORDS = {
  Fsm9:  { root: 30, fifth: 37, pcs: [6, 9, 1, 4, 8],   anchors: [0, 3, 7, 10], label: 'F#m9' },
  Dmaj9: { root: 38, fifth: 33, pcs: [2, 6, 9, 1, 4],   anchors: [3, 7, 8, 12], label: 'Dmaj9' },
  Bm9:   { root: 35, fifth: 42, pcs: [11, 2, 6, 9, 1],  anchors: [0, 5, 8, 12], label: 'Bm9' },
  Cs7b9: { root: 37, fifth: 32, pcs: [1, 5, 11, 2, 8],  anchors: [2, 7, 9, 10], label: 'C#7(b9)' },
  // Relative-major lift palette (climax cycle)
  Amaj9: { root: 33, fifth: 40, pcs: [9, 1, 4, 8, 11],  anchors: [3, 7, 10, 12], label: 'Amaj9' },
  Emaj9: { root: 28, fifth: 35, pcs: [4, 8, 11, 3, 6],  anchors: [2, 5, 10, 12], label: 'Emaj9' }
};

const MACRO_ARC = [
  { phase: 'drift',    energy: 0.36, prog: ['Fsm9', 'Dmaj9', 'Bm9', 'Fsm9'] },
  { phase: 'gather',   energy: 0.64, prog: ['Fsm9', 'Emaj9', 'Dmaj9', 'Cs7b9'] },
  { phase: 'lift-maj', energy: 0.86, prog: ['Amaj9', 'Emaj9', 'Dmaj9', 'Bm9'] },
  { phase: 'cathedral',energy: 0.94, prog: ['Fsm9', 'Dmaj9', 'Bm9', 'Cs7b9'] }
];

export function createScore(seed = meta.defaultSeed) {
  const rand = mulberry32(seed);
  const pick = arr => arr[Math.floor(rand() * arr.length)];

  let barIndex = 0;
  let cycle = 0;
  let prevVoicing = null;
  let ostinato = [0, 4, 6, 3, 7, 5];
  let polyCursor = 0;

  function next() {
    const slot = barIndex % 4;
    if (slot === 0 && barIndex > 0) {
      cycle++;
      const s = Math.floor(rand() * ostinato.length);
      ostinato = ostinato.map((v, i) => i === s ? Math.max(1, Math.min(DORIAN.length - 2, v + pick([-1, 1]))) : v);
    }
    barIndex++;

    const arc = MACRO_ARC[cycle % MACRO_ARC.length];
    const nextArc = MACRO_ARC[(cycle + 1) % MACRO_ARC.length];
    const chord = CHORDS[arc.prog[slot]];
    const voicing = voiceLead(prevVoicing, chord.pcs, 44, 67);
    prevVoicing = voicing;

    const full = arc.phase === 'lift-maj' || arc.phase === 'cathedral';
    const isTurn = slot === 3;

    // Call & response: bars 0 & 2 feature FM glass call, bars 1 & 3 let Moog answer
    const activeSteps = arc.phase === 'drift'
      ? [0, 3, 6, 10, 12]
      : slot % 2 === 0
      ? [0, 2, 3, 5, 6, 8, 9, 11, 12, 14, 15]
      : [0, 3, 6, 9, 12, 15];

    const arp = Array.from({ length: 16 }, (_, s) => {
      if (!activeSteps.includes(s)) return null;
      const cellIdx = polyCursor++ % ostinato.length;
      let semi = DORIAN[ostinato[cellIdx]];
      if (s === 0) semi = chord.anchors[cycle % chord.anchors.length];
      return {
        pitch: 54 + semi,
        velocity: (cellIdx === 0 || cellIdx === 3 ? 0.72 : 0.46) * (0.68 + 0.32 * arc.energy),
        timbre: cellIdx === 0 ? 1.35 : 0.85
      };
    });

    const bass = [];
    if (arc.phase === 'drift') {
      bass.push({ step: 0, pitch: chord.root, length: 2.8, velocity: 0.88, reese: true });
      bass.push({ step: 11, pitch: chord.fifth, length: 1.0, velocity: 0.68, reese: false });
    } else {
      for (const step of [0, 2, 4, 6, 8, 10, 12, 14]) {
        const up = step % 4 === 2;
        bass.push({
          step,
          pitch: up ? chord.root + 12 : (step === 14 && isTurn ? chord.fifth : chord.root),
          length: 0.44,
          velocity: up ? 0.72 : 0.94,
          reese: step === 0 || step === 8
        });
      }
    }

    // Moog answers the glass cell on odd bars, and sings full phrases on climax
    const lead = [];
    if (full || (arc.phase === 'gather' && slot % 2 === 1)) {
      const a = chord.anchors[slot % chord.anchors.length];
      const b = chord.anchors[(slot + 2) % chord.anchors.length];
      if (slot % 2 === 1 || arc.phase === 'cathedral') {
        lead.push({ beat: 1, pitch: 54 + Math.min(11, a), length: 2.2, velocity: 0.78 });
        lead.push({ beat: 3.25, pitch: 54 + Math.min(11, b), length: 1.75, velocity: 0.74 });
      }
    }

    const drums = Array.from({ length: 16 }, (_, s) => ({
      kick: arc.phase === 'drift' ? (s === 0 || s === 10) : (s % 4 === 0),
      taiko: (slot === 0 && s === 0) || (full && isTurn && s === 12),
      hat: arc.phase !== 'drift' && (s % 4 === 2 || (full && s % 2 === 1 && rand() < 0.35)),
      openHat: full && s === 14,
      clap: (arc.phase !== 'drift') && (s === 4 || s === 12),
      shaker: full && s % 2 === 1
    }));

    const sweep = isTurn && nextArc.energy > arc.energy + 0.15
      ? 'up'
      : (slot === 0 && arc.phase === 'drift' && barIndex > 1 ? 'down' : null);

    return {
      index: barIndex,
      chord: chord.label,
      voicing,
      bass,
      arp,
      drums,
      lead,
      epSteps: arc.phase === 'drift' ? [0] : full ? [0, 6, 12] : [0, 6],
      sweep,
      phase: arc.phase,
      energy: arc.energy,
      movement: Math.min(1, arp.filter(Boolean).length / 12 * 0.55 + (lead.length ? 0.4 : 0.1))
    };
  }

  return { next };
}

export function createSynth(ctx, { beatSeconds, stepSeconds, barSeconds }) {
  const console = makeMasterConsole(ctx, { shelfHz: 5200, shelfDb: -1.8, gainLevel: 0.78 });
  const noises = createNoiseBuffers(ctx);
  const chorus = makeJunoChorus(ctx, 0.38);
  const delay = makeTapeDelay(ctx, {
    leftTime: stepSeconds * 3,
    rightTime: stepSeconds * 6,
    feedback: 0.42,
    lowcut: 250,
    highcut: 2700,
    wet: 0.28
  });
  const reverb = makeDarkReverb(ctx, 4.9, 2750, 160);
  const shimmer = makeShimmerReturn(ctx, 0.16);

  const ducked = new GainNode(ctx, { gain: 1 });
  const drumBus = new GainNode(ctx, { gain: 0.9 });
  const brassBus = new GainNode(ctx, { gain: 0.68 });
  const epBus = new GainNode(ctx, { gain: 0.76 });
  const pluckBus = new GainNode(ctx, { gain: 0.86 });
  const bassBus = new GainNode(ctx, { gain: 0.92 });
  const leadBus = new GainNode(ctx, { gain: 0.88 });

  ducked.connect(console.input);
  drumBus.connect(console.input);
  chorus.output.connect(ducked);
  delay.output.connect(ducked);
  reverb.output.connect(console.input);
  reverb.output.connect(shimmer.input);
  shimmer.output.connect(console.input);

  brassBus.connect(ducked);
  brassBus.connect(new GainNode(ctx, { gain: 0.7 })).connect(reverb.input);
  epBus.connect(chorus.input);
  epBus.connect(new GainNode(ctx, { gain: 0.38 })).connect(reverb.input);
  pluckBus.connect(ducked);
  pluckBus.connect(new GainNode(ctx, { gain: 0.62 })).connect(delay.input);
  pluckBus.connect(new GainNode(ctx, { gain: 0.32 })).connect(reverb.input);
  bassBus.connect(ducked);
  leadBus.connect(chorus.input);
  leadBus.connect(new GainNode(ctx, { gain: 0.48 })).connect(delay.input);
  leadBus.connect(new GainNode(ctx, { gain: 0.44 })).connect(reverb.input);
  drumBus.connect(new GainNode(ctx, { gain: 0.18 })).connect(reverb.input);

  function playGlass(note, t, step) {
    const f = hz(note.pitch);
    const end = t + stepSeconds * 2.0 + 0.14;
    const amp = new GainNode(ctx, { gain: 0 });
    const peak = 0.115 * note.velocity;
    amp.gain.setValueAtTime(0, t).linearRampToValueAtTime(peak, t + 0.004).exponentialRampToValueAtTime(peak * 0.18, t + 0.13).exponentialRampToValueAtTime(0.0001, end);
    amp.connect(new StereoPannerNode(ctx, { pan: Math.sin(step * 1.3) * 0.52 })).connect(pluckBus);
    const c = new OscillatorNode(ctx, { type: 'sine', frequency: f });
    const m = new OscillatorNode(ctx, { type: 'sine', frequency: f * 2 });
    const mi = new GainNode(ctx, { gain: 0 });
    mi.gain.setValueAtTime(f * 1.55 * note.timbre, t).exponentialRampToValueAtTime(f * 0.08, t + 0.08).linearRampToValueAtTime(0, end);
    m.connect(mi).connect(c.frequency);
    c.connect(amp);
    c.start(t); m.start(t); c.stop(end + 0.02); m.stop(end + 0.02);
  }

  function playBrass(voicing, t, energy) {
    const end = t + barSeconds + 2.2;
    const ladder = makeLadderLP(ctx, 290, 0.95, 1.7);
    const peak = 380 + energy * 1250;
    for (const f of [ladder.stage1.frequency, ladder.stage2.frequency]) {
      f.setValueAtTime(210, t).exponentialRampToValueAtTime(peak, t + barSeconds * 0.58).exponentialRampToValueAtTime(260, end);
    }
    const env = new GainNode(ctx, { gain: 0 });
    env.gain.setValueAtTime(0, t).linearRampToValueAtTime(0.028 + energy * 0.018, t + barSeconds * 0.42).setValueAtTime(0.024 + energy * 0.015, t + barSeconds * 0.92).linearRampToValueAtTime(0, end);
    ladder.output.connect(env).connect(brassBus);
    voicing.slice(0, 4).forEach((midi, i) => {
      const f = hz(midi);
      const pan = new StereoPannerNode(ctx, { pan: ((i / 3) * 2 - 1) * 0.72 });
      pan.connect(ladder.input);
      for (const det of [-8, 8]) {
        const saw = new OscillatorNode(ctx, { type: 'sawtooth', frequency: f, detune: det });
        saw.connect(pan); saw.start(t); saw.stop(end + 0.04);
      }
    });
  }

  function playEP(voicing, t, energy) {
    const end = t + 2.0;
    const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 850 + energy * 950, Q: 0.7 });
    const env = new GainNode(ctx, { gain: 0 });
    env.gain.setValueAtTime(0, t).linearRampToValueAtTime(0.042, t + 0.014).exponentialRampToValueAtTime(0.019, t + 0.42).exponentialRampToValueAtTime(0.0001, end);
    lp.connect(env).connect(epBus);
    for (const midi of voicing) {
      const f = hz(midi);
      const car = new OscillatorNode(ctx, { type: 'sine', frequency: f });
      const tine = new OscillatorNode(ctx, { type: 'sine', frequency: f * 3 });
      const tg = new GainNode(ctx, { gain: 0 });
      tg.gain.setValueAtTime(f * 0.2, t).exponentialRampToValueAtTime(0.01, t + 0.2);
      tine.connect(tg).connect(car.frequency);
      car.connect(lp); car.start(t); tine.start(t); car.stop(end + 0.02); tine.stop(end + 0.02);
    }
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
    const end = t + dur + 0.12;
    const f = hz(note.pitch);
    const amp = new GainNode(ctx, { gain: 0 });
    amp.gain.setValueAtTime(0, t).linearRampToValueAtTime(0.23 * note.velocity, t + 0.015).exponentialRampToValueAtTime(0.0001, end);
    amp.connect(bassBus);
    const sub = new OscillatorNode(ctx, { type: 'sine', frequency: f });
    sub.connect(amp); sub.start(t); sub.stop(end + 0.02);
    if (note.reese) {
      const lp = makeLadderLP(ctx, 210, 1.1, 1.5);
      const rg = new GainNode(ctx, { gain: 0.34 });
      lp.output.connect(rg).connect(amp);
      for (const det of [-11, 11]) {
        const saw = new OscillatorNode(ctx, { type: 'sawtooth', frequency: f * 2, detune: det });
        saw.connect(lp.input); saw.start(t); saw.stop(end + 0.02);
      }
    }
  }

  function playKick(t) {
    const g = new GainNode(ctx, { gain: 0 });
    g.gain.setValueAtTime(0, t).linearRampToValueAtTime(0.54, t + 0.003).exponentialRampToValueAtTime(0.0001, t + 0.34);
    g.connect(drumBus);
    const o = new OscillatorNode(ctx, { type: 'sine', frequency: 146 });
    o.frequency.setValueAtTime(146, t).exponentialRampToValueAtTime(50, t + 0.038).exponentialRampToValueAtTime(37, t + 0.25);
    o.connect(g); o.start(t); o.stop(t + 0.36);
    pumpBus(ducked, t, 0.56, 0.012, 0.21);
  }

  function playTaiko(t) {
    const end = t + 0.85;
    const g = new GainNode(ctx, { gain: 0 });
    g.gain.setValueAtTime(0, t).linearRampToValueAtTime(0.36, t + 0.01).exponentialRampToValueAtTime(0.0001, end);
    g.connect(drumBus);
    const o = new OscillatorNode(ctx, { type: 'sine', frequency: 110 });
    o.frequency.setValueAtTime(110, t).exponentialRampToValueAtTime(34, t + 0.16);
    o.connect(g); o.start(t); o.stop(end + 0.03);
  }

  function playPerc(t, freq, dur, level, type = 'highpass') {
    const src = new AudioBufferSourceNode(ctx, { buffer: noises.pink });
    const flt = new BiquadFilterNode(ctx, { type, frequency: freq, Q: 1.1 });
    const g = new GainNode(ctx, { gain: 0 });
    g.gain.setValueAtTime(0, t).linearRampToValueAtTime(level, t + 0.002).exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(flt).connect(g).connect(drumBus);
    src.start(t, 0.08, dur + 0.02);
  }

  function playBar(bar, t) {
    playBrass(bar.voicing, t, bar.energy);
    for (const s of bar.epSteps) playEP(bar.voicing, t + s * stepSeconds, bar.energy);
    for (const n of bar.bass) playBass(n, t + n.step * stepSeconds);
    bar.arp.forEach((n, s) => { if (n) playGlass(n, t + s * stepSeconds, s); });
    bar.drums.forEach((d, s) => {
      const st = t + s * stepSeconds;
      if (d.kick) playKick(st);
      if (d.taiko) playTaiko(st);
      if (d.hat) playPerc(st, 7400, 0.048, 0.068, 'highpass');
      if (d.openHat) playPerc(st, 6400, 0.25, 0.075, 'highpass');
      if (d.shaker) playPerc(st, 5600, 0.032, 0.034, 'bandpass');
      if (d.clap) playPerc(st, 1450, 0.16, 0.14, 'bandpass');
    });
    if (bar.lead.length) {
      for (const n of bar.lead) playCounterBell(n, t + (n.beat - 1) * beatSeconds, bar.energy);
    }
  }

  function dispose(t) {
    chorus.stop(t);
    delay.stop(t);
    shimmer.stop(t);
  }

  return { console, playBar, dispose };
}
