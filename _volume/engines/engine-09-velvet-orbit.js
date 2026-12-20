// ENGINE 09 — VELVET ORBIT (120 BPM · F# Dorian)
// Equal 3-way fusion of VELVET ARCS (pumping EP + singing hook + 4/4 groove),
// ORBITAL POLYRHYTHM (6-note 2-op FM glass cell + Reese sub + ping-pong delay),
// and EVENT HORIZON (bowed brass swells + dark hall + taiko turn impacts).

import {
  hz, mulberry32, createNoiseBuffers, makeMasterConsole, makeLadderLP,
  makeJunoChorus, makeTapeDelay, makeDarkReverb, pumpBus
} from './dsp.js';

export const meta = {
  id: 'velvet-orbit',
  code: 'ENG-09',
  name: 'VELVET ORBIT',
  subtitle: '3-Way Fusion · FM Glass Cell + EP Groove + Brass & Taiko',
  bpm: 120,
  key: 'F# Dorian',
  defaultSeed: 0x44AFC0E6,
  description: 'Equal blend of all three favorites: Orbital Polyrhythm’s 6-note FM glass marimba & Reese sub interlock with Velvet Arcs’ pumping EP & singing hook inside Event Horizon’s bowed brass swells and taiko space.'
};

const DORIAN = [0, 2, 3, 5, 7, 9, 10, 12, 14, 15, 17, 19]; // F#3 (54) .. C#5 (73)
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

const HOOKS = [
  [[0, 1.5, 4], [1.5, 1.5, 3], [3, 1, 2], [4, 2, 4], [6, 2, 6]],
  [[0, 2, 4], [2, 1, 5], [3, 1, 4], [4, 2, 3], [6, 2, 2]],
  [[0, 1.5, 7], [1.5, 1.5, 6], [3, 1, 4], [4, 1.5, 5], [5.5, 2.5, 4]]
];

const PHASES = ['orbit', 'lift', 'bloom', 'drift', 'monolith'];

export function createScore(seed = meta.defaultSeed) {
  const rand = mulberry32(seed);
  const pick = arr => arr[Math.floor(rand() * arr.length)];

  let barIndex = 0;
  let cycle = 0;
  let prog = CYCLES[0];
  let ostinato = [0, 4, 6, 3, 7, 5];
  let polyCursor = 0;
  let hook = pick(HOOKS);

  function mutateOstinato() {
    const slot = Math.floor(rand() * ostinato.length);
    const delta = pick([-2, -1, 1, 2]);
    ostinato = ostinato.map((v, i) =>
      i === slot ? Math.max(1, Math.min(DORIAN.length - 2, v + delta)) : v
    );
    if (slot === 0) ostinato[0] = pick([0, 2, 4]);
  }

  function next() {
    const slot = barIndex % 4;
    if (slot === 0) {
      if (cycle > 0) mutateOstinato();
      if (cycle % 2 === 0) prog = pick(CYCLES);
      if (cycle > 0 && cycle % 4 === 0) hook = pick(HOOKS);
      cycle++;
    }
    barIndex++;

    const phase = PHASES[(cycle - 1) % PHASES.length];
    const energy = { orbit: 0.4, lift: 0.66, bloom: 0.88, drift: 0.44, monolith: 0.94 }[phase];
    const chord = CHORDS[prog[slot]];
    const fullDrive = phase === 'bloom' || phase === 'monolith';
    const isTurn = slot === 3;

    // 6-note phasing FM glass/marimba cell
    const activeSteps = phase === 'orbit' || phase === 'drift'
      ? [0, 3, 6, 9, 12, 14]
      : [0, 2, 3, 5, 6, 8, 9, 11, 12, 14, 15];

    const arp = Array.from({ length: 16 }, (_, s) => {
      if (!activeSteps.includes(s)) return null;
      const cellIdx = polyCursor++ % ostinato.length;
      let semi = DORIAN[ostinato[cellIdx]];
      if (s === 0) semi = chord.anchors[cycle % chord.anchors.length];
      const accent = cellIdx === 0 || cellIdx === 3;
      return {
        pitch: 54 + semi,
        velocity: (accent ? 0.72 : 0.48) * (0.68 + 0.32 * energy),
        timbre: accent ? 1.3 : 0.82
      };
    });

    // Warm syncopated EP chords
    const epSteps = phase === 'drift' || phase === 'orbit' ? [0] : fullDrive ? [0, 6, 12] : [0, 6];

    // Deep Reese + octave sub
    const bass = [];
    if (phase === 'orbit' || phase === 'drift') {
      bass.push({ step: 0, pitch: chord.root, length: 2.6, velocity: 0.9, reese: true });
      bass.push({ step: 11, pitch: chord.fifth, length: 1.1, velocity: 0.7, reese: false });
    } else {
      for (const step of [0, 2, 4, 6, 8, 10, 12, 14]) {
        const up = step % 4 === 2;
        bass.push({
          step,
          pitch: up ? chord.root + 12 : (step === 14 && isTurn ? chord.fifth : chord.root),
          length: 0.44,
          velocity: up ? 0.72 : 0.95,
          reese: step === 0 || step === 8
        });
      }
    }

    // Low-mid Velvet Arcs singing hook
    const lead = [];
    if (fullDrive || (phase === 'lift' && slot >= 2)) {
      const half = slot % 2;
      hook.forEach(([gb, dur, degIdx], idx) => {
        if (Math.floor(gb / 4) !== half) return;
        const beat = (gb % 4) + 1;
        const semi = idx === 0 ? chord.anchors[slot % chord.anchors.length] : DORIAN[Math.min(9, degIdx + (phase === 'monolith' ? 1 : 0))];
        lead.push({
          beat,
          pitch: 54 + Math.min(12, semi), // F#3 .. F#4 warm register
          length: Math.min(dur, 5 - beat),
          velocity: (phase === 'monolith' ? 0.82 : 0.72) + rand() * 0.06
        });
      });
    }

    const drums = Array.from({ length: 16 }, (_, s) => ({
      kick: phase === 'orbit' || phase === 'drift' ? (s === 0 || s === 10) : (s % 4 === 0),
      taiko: (slot === 0 && (fullDrive || phase === 'orbit') && s === 0) || (fullDrive && isTurn && s === 12),
      hat: phase !== 'orbit' && (s % 4 === 2 || (fullDrive && s % 2 === 1 && rand() < 0.35)),
      openHat: fullDrive && s === 14,
      clap: (phase === 'lift' || fullDrive) && (s === 4 || s === 12),
      shaker: fullDrive && s % 2 === 1
    }));

    return {
      index: barIndex,
      chord: chord.label,
      voicing: chord.voicing,
      epSteps,
      bass,
      arp,
      drums,
      lead,
      phase,
      energy,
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
    feedback: 0.4,
    lowcut: 260,
    highcut: 2700,
    wet: 0.27
  });
  const reverb = makeDarkReverb(ctx, 4.6, 2850, 170);

  const ducked = new GainNode(ctx, { gain: 1 });
  const drumBus = new GainNode(ctx, { gain: 0.9 });
  const brassBus = new GainNode(ctx, { gain: 0.65 });
  const epBus = new GainNode(ctx, { gain: 0.78 });
  const pluckBus = new GainNode(ctx, { gain: 0.84 });
  const bassBus = new GainNode(ctx, { gain: 0.92 });
  const leadBus = new GainNode(ctx, { gain: 0.9 });

  ducked.connect(console.input);
  drumBus.connect(console.input);
  chorus.output.connect(ducked);
  delay.output.connect(ducked);
  reverb.output.connect(console.input);

  brassBus.connect(ducked);
  brassBus.connect(new GainNode(ctx, { gain: 0.66 })).connect(reverb.input);
  epBus.connect(chorus.input);
  epBus.connect(new GainNode(ctx, { gain: 0.34 })).connect(reverb.input);
  pluckBus.connect(ducked);
  pluckBus.connect(new GainNode(ctx, { gain: 0.62 })).connect(delay.input);
  pluckBus.connect(new GainNode(ctx, { gain: 0.26 })).connect(reverb.input);
  bassBus.connect(ducked);
  leadBus.connect(chorus.input);
  leadBus.connect(new GainNode(ctx, { gain: 0.5 })).connect(delay.input);
  leadBus.connect(new GainNode(ctx, { gain: 0.42 })).connect(reverb.input);
  drumBus.connect(new GainNode(ctx, { gain: 0.16 })).connect(reverb.input);

  function playGlassPluck(note, t, step) {
    const f = hz(note.pitch);
    const end = t + stepSeconds * 2.0 + 0.14;
    const amp = new GainNode(ctx, { gain: 0 });
    const peak = 0.115 * note.velocity;
    amp.gain.setValueAtTime(0, t)
      .linearRampToValueAtTime(peak, t + 0.004)
      .exponentialRampToValueAtTime(peak * 0.18, t + 0.13)
      .exponentialRampToValueAtTime(0.0001, end);
    amp.connect(new StereoPannerNode(ctx, { pan: Math.sin(step * 1.3) * 0.48 })).connect(pluckBus);

    const carrier = new OscillatorNode(ctx, { type: 'sine', frequency: f });
    const mod = new OscillatorNode(ctx, { type: 'sine', frequency: f * 2 });
    const modIndex = new GainNode(ctx, { gain: 0 });
    modIndex.gain.setValueAtTime(f * 1.5 * note.timbre, t).exponentialRampToValueAtTime(f * 0.08, t + 0.08).linearRampToValueAtTime(0, end);
    mod.connect(modIndex).connect(carrier.frequency);
    carrier.connect(amp);
    carrier.start(t);
    mod.start(t);
    carrier.stop(end + 0.02);
    mod.stop(end + 0.02);
  }

  function playBrass(voicing, t, energy) {
    const end = t + barSeconds + 2.1;
    const ladder = makeLadderLP(ctx, 290, 0.95, 1.75);
    const peakCut = 380 + energy * 1200;
    for (const f of [ladder.stage1.frequency, ladder.stage2.frequency]) {
      f.setValueAtTime(210, t).exponentialRampToValueAtTime(peakCut, t + barSeconds * 0.56).exponentialRampToValueAtTime(260, end);
    }
    const env = new GainNode(ctx, { gain: 0 });
    const ampPeak = 0.028 + energy * 0.018;
    env.gain.setValueAtTime(0, t).linearRampToValueAtTime(ampPeak, t + barSeconds * 0.4).setValueAtTime(ampPeak * 0.82, t + barSeconds * 0.92).linearRampToValueAtTime(0, end);
    ladder.output.connect(env).connect(brassBus);
    voicing.slice(0, 4).forEach((midi, i) => {
      const f = hz(midi);
      const pan = new StereoPannerNode(ctx, { pan: ((i / 3) * 2 - 1) * 0.68 });
      pan.connect(ladder.input);
      for (const det of [-8, 8]) {
        const saw = new OscillatorNode(ctx, { type: 'sawtooth', frequency: f, detune: det });
        saw.connect(pan);
        saw.start(t);
        saw.stop(end + 0.04);
      }
    });
  }

  function playEP(voicing, t, energy) {
    const end = t + 2.0;
    const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 850 + energy * 950, Q: 0.7 });
    const env = new GainNode(ctx, { gain: 0 });
    env.gain.setValueAtTime(0, t).linearRampToValueAtTime(0.044, t + 0.014).exponentialRampToValueAtTime(0.02, t + 0.42).exponentialRampToValueAtTime(0.0001, end);
    lp.connect(env).connect(epBus);
    for (const midi of voicing) {
      const f = hz(midi);
      const car = new OscillatorNode(ctx, { type: 'sine', frequency: f });
      const tine = new OscillatorNode(ctx, { type: 'sine', frequency: f * 3 });
      const tg = new GainNode(ctx, { gain: 0 });
      tg.gain.setValueAtTime(f * 0.2, t).exponentialRampToValueAtTime(0.01, t + 0.2);
      tine.connect(tg).connect(car.frequency);
      car.connect(lp);
      car.start(t);
      tine.start(t);
      car.stop(end + 0.02);
      tine.stop(end + 0.02);
    }
  }

  // Warm glass-rhodes singing hook (no harsh saw or 5th-harmonic edge)
  function playLead(note, t, energy) {
    const dur = note.length * beatSeconds;
    const f = hz(note.pitch);
    const end = t + dur + 1.2;
    const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 900 + energy * 750, Q: 0.65 });
    lp.frequency.setValueAtTime(1350 + energy * 700, t).exponentialRampToValueAtTime(420, end);
    const amp = new GainNode(ctx, { gain: 0 });
    const peak = 0.145 * note.velocity;
    amp.gain.setValueAtTime(0, t).linearRampToValueAtTime(peak, t + 0.018).exponentialRampToValueAtTime(peak * 0.32, t + dur * 0.72).exponentialRampToValueAtTime(0.0001, end);
    lp.connect(amp).connect(leadBus);
    const fund = new OscillatorNode(ctx, { type: 'sine', frequency: f });
    const warm = new OscillatorNode(ctx, { type: 'triangle', frequency: f, detune: 3 });
    const wg = new GainNode(ctx, { gain: 0.34 });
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
    const peak = 0.23 * note.velocity;
    amp.gain.setValueAtTime(0, t).linearRampToValueAtTime(peak, t + 0.015).setValueAtTime(peak * 0.8, t + dur * 0.8).linearRampToValueAtTime(0, end);
    amp.connect(bassBus);
    const sub = new OscillatorNode(ctx, { type: 'sine', frequency: f });
    sub.connect(amp);
    sub.start(t);
    sub.stop(end + 0.02);
    if (note.reese) {
      const lp = makeLadderLP(ctx, 210, 1.1, 1.6);
      const rg = new GainNode(ctx, { gain: 0.34 });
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
    g.gain.setValueAtTime(0, t).linearRampToValueAtTime(0.54, t + 0.003).exponentialRampToValueAtTime(0.0001, t + 0.34);
    g.connect(drumBus);
    const o = new OscillatorNode(ctx, { type: 'sine', frequency: 146 });
    o.frequency.setValueAtTime(146, t).exponentialRampToValueAtTime(50, t + 0.038).exponentialRampToValueAtTime(37, t + 0.25);
    o.connect(g);
    o.start(t);
    o.stop(t + 0.36);
    pumpBus(ducked, t, 0.56, 0.012, 0.2);
  }

  function playTaiko(t) {
    const end = t + 0.85;
    const g = new GainNode(ctx, { gain: 0 });
    g.gain.setValueAtTime(0, t).linearRampToValueAtTime(0.36, t + 0.01).exponentialRampToValueAtTime(0.0001, end);
    g.connect(drumBus);
    const o = new OscillatorNode(ctx, { type: 'sine', frequency: 112 });
    o.frequency.setValueAtTime(112, t).exponentialRampToValueAtTime(34, t + 0.16);
    o.connect(g);
    o.start(t);
    o.stop(end + 0.03);
  }

  function playPerc(t, freq, dur, level, type = 'highpass') {
    const src = new AudioBufferSourceNode(ctx, { buffer: noises.pink });
    const flt = new BiquadFilterNode(ctx, { type, frequency: freq, Q: 1.1 });
    const g = new GainNode(ctx, { gain: 0 });
    g.gain.setValueAtTime(0, t).linearRampToValueAtTime(level, t + 0.002).exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(flt).connect(g).connect(drumBus);
    src.start(t, 0.08, dur + 0.02);
  }

  function playBar(bar, t, nextBar) {
    playBrass(bar.voicing, t, bar.energy);
    for (const s of bar.epSteps) playEP(bar.voicing, t + s * stepSeconds, bar.energy);
    for (const n of bar.bass) playBass(n, t + n.step * stepSeconds);
    bar.arp.forEach((n, s) => { if (n) playGlassPluck(n, t + s * stepSeconds, s); });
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
      for (const n of bar.lead) playLead(n, t + (n.beat - 1) * beatSeconds, bar.energy);
    }
  }

  function dispose(t) {
    chorus.stop(t);
    delay.stop(t);
  }

  return { console, playBar, dispose };
}
