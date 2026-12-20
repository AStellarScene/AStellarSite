// ENGINE 06 — VELVET HORIZON (118 BPM · D Minor / Harmonic)
// Balanced flagship fusion of ENG-04 VELVET ARCS (seed 0x44AFC0E6) and
// ENG-03 EVENT HORIZON. Pumping Rhodes/EP harmony, octave sub groove,
// Juno chorus arp, and singing low-mid hook inside colossal bowed brass
// swells, A7(b9) harmonic tension, felt-piano echoes, and taiko space.

import {
  hz, mulberry32, createNoiseBuffers, makeMasterConsole, makeLadderLP,
  makeJunoChorus, makeTapeDelay, makeDarkReverb, makeSaturator, pumpBus
} from './dsp.js';

export const meta = {
  id: 'velvet-horizon',
  code: 'ENG-06',
  name: 'VELVET HORIZON',
  subtitle: '50/50 Fusion · Brass Swells + EP Groove · Hook + Felt Echo',
  bpm: 118,
  key: 'D Minor / Harmonic',
  defaultSeed: 0x44AFC0E6,
  description: 'Flagship blend of Velvet Arcs and Event Horizon: warm pumping EP chords, octave sub, and a singing low-mid hook suspended inside bowed brass swells, A7(b9) cinema tension, felt-piano echoes, and distant taiko impacts.'
};

const DM_SCALE = [0, 2, 3, 5, 7, 8, 10, 12, 14, 15, 17, 19]; // D3 (50) .. A4 (69)
const CHORDS = {
  Dm9:    { root: 26, fifth: 33, voicing: [50, 53, 57, 60, 64], tones: [0, 3, 7, 10, 14], label: 'Dm9' },
  Bbmaj9: { root: 34, fifth: 29, voicing: [46, 50, 53, 57, 60], tones: [0, 3, 7, 10, 12], label: 'Bbmaj9' },
  Gm9:    { root: 31, fifth: 38, voicing: [46, 50, 53, 58, 62], tones: [2, 5, 7, 10, 14], label: 'Gm9' },
  A7b9:   { root: 33, fifth: 40, voicing: [45, 49, 55, 58, 61], tones: [2, 5, 7, 8, 11],  label: 'A7(b9)' },
  C6:     { root: 36, fifth: 31, voicing: [48, 52, 55, 57, 62], tones: [2, 5, 7, 10, 12], label: 'C6/9' },
  Fmaj7:  { root: 29, fifth: 36, voicing: [48, 52, 53, 57, 60], tones: [0, 3, 7, 10, 12], label: 'Fmaj7' }
};

const PROGRESSIONS = [
  ['Dm9', 'Bbmaj9', 'Gm9', 'A7b9'],
  ['Dm9', 'C6', 'Bbmaj9', 'A7b9'],
  ['Dm9', 'Bbmaj9', 'Fmaj7', 'A7b9'],
  ['Bbmaj9', 'Gm9', 'Dm9', 'A7b9']
];

const HOOKS = [
  [[0, 1.5, 4], [1.5, 1.5, 3], [3, 1, 2], [4, 2, 4], [6, 2, 6]],
  [[0, 2, 4], [2, 1, 5], [3, 1, 4], [4, 2, 3], [6, 2, 2]],
  [[0, 1.5, 7], [1.5, 1.5, 6], [3, 1, 4], [4, 1.5, 5], [5.5, 2.5, 4]],
  [[0, 2, 2], [2, 1, 4], [3, 1, 6], [4, 3, 5], [7, 1, 4]]
];

const STAGES = ['veil', 'lift', 'horizon', 'drift', 'monolith'];

export function createScore(seed = meta.defaultSeed) {
  const rand = mulberry32(seed);
  const pick = arr => arr[Math.floor(rand() * arr.length)];

  let barIndex = 0;
  let cycle = 0;
  let prog = PROGRESSIONS[0];
  let hook = pick(HOOKS);
  let echoBeats = [0, 3, 6];

  function snap(semi, tones) {
    let best = tones[0], dist = 99;
    for (const t of tones) {
      for (const o of [0, 12]) {
        const c = t + o;
        if (c > 19) continue;
        if (Math.abs(c - semi) < dist) { dist = Math.abs(c - semi); best = c; }
      }
    }
    return best;
  }

  function next() {
    const slot = barIndex % 4;
    if (slot === 0) {
      if (cycle % 2 === 0) prog = pick(PROGRESSIONS);
      if (cycle > 0 && cycle % 4 === 0) {
        hook = pick(HOOKS);
        echoBeats = pick([[0, 3, 6], [0, 2.5, 5], [1, 4, 6.5]]);
      }
      cycle++;
    }
    barIndex++;

    const stage = STAGES[(cycle - 1) % STAGES.length];
    const energy = { veil: 0.36, lift: 0.64, horizon: 0.88, drift: 0.42, monolith: 0.94 }[stage];
    const chord = CHORDS[prog[slot]];
    const fullDrive = stage === 'horizon' || stage === 'monolith';
    const isTurn = slot === 3;

    // Warm syncopated Rhodes/EP hits
    const epSteps = stage === 'drift' || stage === 'veil' ? [0] : fullDrive ? [0, 6, 12] : [0, 6];

    // Pulsing octave sub + deep growl pedal
    const bass = [];
    if (stage === 'drift' || stage === 'veil') {
      bass.push({ step: 0, pitch: chord.root, length: 3.4, velocity: 0.86, growl: true });
      if (stage === 'veil' && slot >= 2) {
        bass.push({ step: 10, pitch: chord.fifth, length: 1.2, velocity: 0.68, growl: false });
      }
    } else {
      for (const step of [0, 2, 4, 6, 8, 10, 12, 14]) {
        const isUp = step % 4 === 2;
        bass.push({
          step,
          pitch: isUp ? chord.root + 12 : (step === 14 && isTurn ? chord.fifth : chord.root),
          length: 0.44,
          velocity: isUp ? 0.72 : 0.95,
          growl: !isUp
        });
      }
    }

    // Lush rolling Juno arp (recedes in veil/drift so brass & felt piano breathe)
    const arpOrder = [0, 1, 2, 3, 4, 3, 2, 1];
    const arp = Array.from({ length: 16 }, (_, s) => {
      if (stage === 'drift' || stage === 'veil') return s % 4 === 0 ? { pitch: chord.voicing[arpOrder[s % 8]], velocity: 0.32 } : null;
      if (!fullDrive && s % 2 !== 0) return null;
      return {
        pitch: chord.voicing[arpOrder[s % 8]] + (s >= 8 && fullDrive ? 12 : 0),
        velocity: 0.34 + energy * 0.24 + (s % 4 === 2 ? 0.08 : 0)
      };
    });

    // Felt piano echo motif in atmospheric bars (space & mystery)
    const felt = [];
    if (stage === 'veil' || stage === 'drift' || (stage === 'lift' && slot < 2)) {
      echoBeats.forEach((gb, i) => {
        if (Math.floor(gb / 4) !== (slot % 2)) return;
        const beat = (gb % 4) + 1;
        const semi = chord.tones[(i + cycle) % chord.tones.length];
        felt.push({ beat, pitch: 50 + semi, length: 2.2, velocity: 0.72 + (i === 0 ? 0.1 : 0) });
      });
    }

    // Singing low-mid Velvet Arcs hook in lift, horizon & monolith
    const lead = [];
    if (fullDrive || (stage === 'lift' && slot >= 2)) {
      const half = slot % 2;
      hook.forEach(([gb, dur, degIdx], idx) => {
        if (Math.floor(gb / 4) !== half) return;
        const beat = (gb % 4) + 1;
        const fitLen = Math.min(dur, 5 - beat);
        let semi = DM_SCALE[Math.min(DM_SCALE.length - 1, degIdx + (stage === 'monolith' ? 1 : 0))];
        if (idx === 0 || beat === 1) semi = snap(semi, chord.tones);
        if (prog[slot] === 'A7b9' && semi === 10) semi = 9; // harmonic minor leading-tone pull
        lead.push({
          beat,
          pitch: 50 + Math.min(15, semi), // D3 .. F4 warm singing register
          length: fitLen,
          velocity: (stage === 'monolith' ? 0.84 : 0.74) + rand() * 0.06
        });
      });
    }

    // Hybrid percussion: Velvet 4/4 pulse + Event Horizon taiko impacts on turns/drops
    const drums = Array.from({ length: 16 }, (_, s) => ({
      kick: stage === 'veil' || stage === 'drift' ? s === 0 : (s % 4 === 0),
      taiko: (slot === 0 && (fullDrive || stage === 'veil') && s === 0) || (fullDrive && isTurn && s === 12),
      hat: (stage === 'lift' || fullDrive) && (s % 4 === 2 || (fullDrive && s % 2 === 1 && rand() < 0.35)),
      openHat: fullDrive && s === 14,
      clap: (stage === 'lift' || fullDrive) && (s === 4 || s === 12),
      shaker: fullDrive && s % 2 === 1
    }));

    return {
      index: barIndex,
      chord: chord.label,
      voicing: chord.voicing,
      epSteps,
      bass,
      arp,
      felt,
      drums,
      lead,
      phase: stage,
      energy,
      movement: Math.min(1, arp.filter(Boolean).length / 16 * 0.45 + (lead.length ? 0.4 : 0.1) + (felt.length ? 0.15 : 0))
    };
  }

  return { next };
}

export function createSynth(ctx, { beatSeconds, stepSeconds, barSeconds }) {
  const console = makeMasterConsole(ctx, { shelfHz: 5100, shelfDb: -1.8, gainLevel: 0.78 });
  const noises = createNoiseBuffers(ctx);
  const chorus = makeJunoChorus(ctx, 0.4);
  const delay = makeTapeDelay(ctx, {
    leftTime: beatSeconds * 0.75,
    rightTime: beatSeconds * 1.0,
    feedback: 0.42,
    lowcut: 240,
    highcut: 2300,
    wet: 0.28
  });
  const reverb = makeDarkReverb(ctx, 4.8, 2800, 160);

  const ducked = new GainNode(ctx, { gain: 1 });
  const drumBus = new GainNode(ctx, { gain: 0.9 });
  const brassBus = new GainNode(ctx, { gain: 0.72 });
  const epBus = new GainNode(ctx, { gain: 0.8 });
  const bassBus = new GainNode(ctx, { gain: 0.92 });
  const arpBus = new GainNode(ctx, { gain: 0.56 });
  const feltBus = new GainNode(ctx, { gain: 0.88 });
  const leadBus = new GainNode(ctx, { gain: 0.92 });

  ducked.connect(console.input);
  drumBus.connect(console.input);
  chorus.output.connect(ducked);
  delay.output.connect(ducked);
  reverb.output.connect(console.input);

  brassBus.connect(ducked);
  brassBus.connect(new GainNode(ctx, { gain: 0.68 })).connect(reverb.input);
  epBus.connect(chorus.input);
  epBus.connect(new GainNode(ctx, { gain: 0.36 })).connect(reverb.input);
  bassBus.connect(ducked);
  arpBus.connect(ducked);
  arpBus.connect(new GainNode(ctx, { gain: 0.52 })).connect(delay.input);
  arpBus.connect(new GainNode(ctx, { gain: 0.28 })).connect(reverb.input);
  feltBus.connect(console.input);
  feltBus.connect(new GainNode(ctx, { gain: 0.72 })).connect(delay.input);
  feltBus.connect(new GainNode(ctx, { gain: 0.54 })).connect(reverb.input);
  leadBus.connect(chorus.input);
  leadBus.connect(new GainNode(ctx, { gain: 0.58 })).connect(delay.input);
  leadBus.connect(new GainNode(ctx, { gain: 0.42 })).connect(reverb.input);
  drumBus.connect(new GainNode(ctx, { gain: 0.2 })).connect(reverb.input);

  // Bowed CS-80 brass swell (kept slightly darker so EP + hook cut cleanly)
  function playBrassSwell(voicing, t, energy) {
    const end = t + barSeconds + 2.2;
    const ladder = makeLadderLP(ctx, 290, 0.95, 1.75);
    const peakCut = 380 + energy * 1250;
    for (const f of [ladder.stage1.frequency, ladder.stage2.frequency]) {
      f.setValueAtTime(210, t)
        .exponentialRampToValueAtTime(peakCut, t + barSeconds * 0.58)
        .exponentialRampToValueAtTime(260, end);
    }
    const env = new GainNode(ctx, { gain: 0 });
    const ampPeak = 0.03 + energy * 0.02;
    env.gain.setValueAtTime(0, t)
      .linearRampToValueAtTime(ampPeak, t + barSeconds * 0.4)
      .setValueAtTime(ampPeak * 0.85, t + barSeconds * 0.92)
      .linearRampToValueAtTime(0, end);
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

  // Warm Rhodes / FM electric piano hit
  function playEP(voicing, t, energy) {
    const end = t + 2.1;
    const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 880 + energy * 980, Q: 0.7 });
    const env = new GainNode(ctx, { gain: 0 });
    env.gain.setValueAtTime(0, t)
      .linearRampToValueAtTime(0.046, t + 0.014)
      .exponentialRampToValueAtTime(0.022, t + 0.44)
      .exponentialRampToValueAtTime(0.0001, end);
    lp.connect(env).connect(epBus);

    for (const midi of voicing) {
      const f = hz(midi);
      const car = new OscillatorNode(ctx, { type: 'sine', frequency: f });
      const tine = new OscillatorNode(ctx, { type: 'sine', frequency: f * 3 });
      const tineG = new GainNode(ctx, { gain: 0 });
      tineG.gain.setValueAtTime(f * 0.2, t).exponentialRampToValueAtTime(0.01, t + 0.2);
      tine.connect(tineG).connect(car.frequency);
      const warm = new OscillatorNode(ctx, { type: 'triangle', frequency: f, detune: 3 });
      const wg = new GainNode(ctx, { gain: 0.34 });
      car.connect(lp);
      warm.connect(wg).connect(lp);
      car.start(t);
      tine.start(t);
      warm.start(t);
      car.stop(end + 0.02);
      tine.stop(end + 0.02);
      warm.stop(end + 0.02);
    }
  }

  // Dark felt-piano echo voice
  function playFeltKey(note, t) {
    const f = hz(note.pitch);
    const end = t + 2.6;
    const env = new GainNode(ctx, { gain: 0 });
    const peak = 0.13 * note.velocity;
    env.gain.setValueAtTime(0, t)
      .linearRampToValueAtTime(peak, t + 0.008)
      .exponentialRampToValueAtTime(peak * 0.22, t + 0.45)
      .exponentialRampToValueAtTime(0.0001, end);
    const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 1120, Q: 0.65 });
    lp.frequency.setValueAtTime(1600, t).exponentialRampToValueAtTime(420, t + 0.85);
    lp.connect(env).connect(feltBus);

    const hammer = new AudioBufferSourceNode(ctx, { buffer: noises.pink });
    const hlp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 460, Q: 0.8 });
    const hg = new GainNode(ctx, { gain: 0 });
    hg.gain.setValueAtTime(0.075, t).exponentialRampToValueAtTime(0.0001, t + 0.032);
    hammer.connect(hlp).connect(hg).connect(env);
    hammer.start(t, 0.12, 0.05);

    const fun = new OscillatorNode(ctx, { type: 'triangle', frequency: f });
    const ov = new OscillatorNode(ctx, { type: 'sine', frequency: f * 2.002 });
    const og = new GainNode(ctx, { gain: 0.2 });
    fun.connect(lp);
    ov.connect(og).connect(lp);
    fun.start(t);
    ov.start(t);
    fun.stop(end + 0.03);
    ov.stop(end + 0.03);
  }

  // Persistent singing low-mid lead
  let leadVoice = null;
  function startLead(t) {
    const ladder = makeLadderLP(ctx, 840, 1.5, 1.65);
    const amp = new GainNode(ctx, { gain: 0 });
    ladder.output.connect(amp).connect(leadBus);

    const vib = new GainNode(ctx, { gain: 0 });
    const vibLfo = new OscillatorNode(ctx, { type: 'sine', frequency: 5.0 });
    vibLfo.connect(vib);
    vibLfo.start(t);

    const triL = new OscillatorNode(ctx, { type: 'triangle', detune: -6 });
    const triR = new OscillatorNode(ctx, { type: 'triangle', detune: 6 });
    const saw = new OscillatorNode(ctx, { type: 'sawtooth', detune: 0 });
    const sawG = new GainNode(ctx, { gain: 0.44 });
    const sub = new OscillatorNode(ctx, { type: 'sine' });
    const subG = new GainNode(ctx, { gain: 0.32 });

    triL.connect(ladder.input);
    triR.connect(ladder.input);
    saw.connect(sawG).connect(ladder.input);
    sub.connect(subG).connect(ladder.input);
    for (const o of [triL, triR, saw, sub]) {
      vib.connect(o.detune);
      o.start(t);
    }
    return { ladder, amp, vib, oscs: [triL, triR, saw], sub, vibLfo, freq: 0, lastLevel: 0, lastEnd: 0 };
  }

  function endLead(v, t) {
    const rel = 0.48;
    v.amp.gain.cancelScheduledValues(t);
    v.amp.gain.setValueAtTime(v.lastLevel, t).linearRampToValueAtTime(0, t + rel);
    for (const n of [...v.oscs, v.sub, v.vibLfo]) {
      try { n.stop(t + rel + 0.04); } catch {}
    }
    if (leadVoice === v) leadVoice = null;
  }

  function playLeadNote(note, t, energy) {
    const dur = note.length * beatSeconds;
    const f = hz(note.pitch);
    const level = 0.16 * note.velocity;
    const cut = 520 + energy * 920;

    if (!leadVoice || t > leadVoice.lastEnd + 0.04) {
      if (leadVoice) endLead(leadVoice, leadVoice.lastEnd);
      leadVoice = startLead(t);
      for (const o of leadVoice.oscs) o.frequency.setValueAtTime(f, t);
      leadVoice.sub.frequency.setValueAtTime(f * 0.5, t);
      leadVoice.amp.gain.setValueAtTime(0, t).linearRampToValueAtTime(level, t + 0.045);
      leadVoice.ladder.biteCutoff(cut, cut * 1.48, t, 0.03, 0.25);
    } else {
      for (const o of leadVoice.oscs) o.frequency.setValueAtTime(leadVoice.freq, t).exponentialRampToValueAtTime(f, t + 0.09);
      leadVoice.sub.frequency.setValueAtTime(leadVoice.freq * 0.5, t).exponentialRampToValueAtTime(f * 0.5, t + 0.09);
      leadVoice.amp.gain.setValueAtTime(leadVoice.lastLevel, t).linearRampToValueAtTime(level, t + 0.03);
      leadVoice.ladder.biteCutoff(cut, cut * 1.25, t, 0.02, 0.2);
    }
    leadVoice.vib.gain.cancelScheduledValues(t);
    if (note.length >= 1.5) {
      leadVoice.vib.gain.setValueAtTime(0, t).setValueAtTime(0, t + 0.24).linearRampToValueAtTime(5.8, t + 0.54);
    } else {
      leadVoice.vib.gain.linearRampToValueAtTime(0, t + 0.04);
    }
    leadVoice.freq = f;
    leadVoice.lastLevel = level;
    leadVoice.lastEnd = t + dur;
  }

  // Octave sub + optional warm Event Horizon growl
  function playBass(note, t, energy) {
    const dur = note.length * beatSeconds;
    const end = t + dur + 0.14;
    const f = hz(note.pitch);
    const env = new GainNode(ctx, { gain: 0 });
    env.gain.setValueAtTime(0, t)
      .linearRampToValueAtTime(0.24 * note.velocity, t + (note.growl ? 0.015 : 0.01))
      .exponentialRampToValueAtTime(0.0001, end);

    const sat = makeSaturator(ctx, 1.55 + energy * 0.5, 0.06);
    const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 240 + energy * 240, Q: 0.9 });
    sat.connect(lp).connect(env).connect(bassBus);

    const sub = new OscillatorNode(ctx, { type: 'sine', frequency: f });
    const upper = new OscillatorNode(ctx, { type: note.growl ? 'sawtooth' : 'triangle', frequency: f * 2 });
    const ug = new GainNode(ctx, { gain: note.growl ? 0.24 : 0.3 });
    sub.connect(env);
    upper.connect(ug).connect(sat);
    sub.start(t);
    upper.start(t);
    sub.stop(end + 0.02);
    upper.stop(end + 0.02);
  }

  function playArp(note, t, step, energy) {
    const f = hz(note.pitch);
    const end = t + stepSeconds * 0.72 + 0.12;
    const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 720 + energy * 980, Q: 1.15 });
    const env = new GainNode(ctx, { gain: 0 });
    env.gain.setValueAtTime(0, t)
      .linearRampToValueAtTime(0.048 * note.velocity, t + 0.004)
      .exponentialRampToValueAtTime(0.0001, end);
    const pan = new StereoPannerNode(ctx, { pan: step % 2 ? 0.4 : -0.4 });
    lp.connect(env).connect(pan).connect(arpBus);

    const tri = new OscillatorNode(ctx, { type: 'triangle', frequency: f, detune: -4 });
    const oct = new OscillatorNode(ctx, { type: 'sine', frequency: f * 2 });
    const og = new GainNode(ctx, { gain: 0.28 });
    tri.connect(lp);
    oct.connect(og).connect(lp);
    tri.start(t);
    oct.start(t);
    tri.stop(end + 0.02);
    oct.stop(end + 0.02);
  }

  function playKick(t) {
    const g = new GainNode(ctx, { gain: 0 });
    g.gain.setValueAtTime(0, t).linearRampToValueAtTime(0.54, t + 0.003).exponentialRampToValueAtTime(0.0001, t + 0.35);
    g.connect(drumBus);
    const o = new OscillatorNode(ctx, { type: 'sine', frequency: 142 });
    o.frequency.setValueAtTime(142, t).exponentialRampToValueAtTime(48, t + 0.04).exponentialRampToValueAtTime(36, t + 0.26);
    o.connect(g);
    o.start(t);
    o.stop(t + 0.37);
    pumpBus(ducked, t, 0.54, 0.012, 0.22);
  }

  function playTaiko(t) {
    const end = t + 0.85;
    const g = new GainNode(ctx, { gain: 0 });
    g.gain.setValueAtTime(0, t).linearRampToValueAtTime(0.38, t + 0.01).exponentialRampToValueAtTime(0.0001, end);
    g.connect(drumBus);
    const o = new OscillatorNode(ctx, { type: 'sine', frequency: 112 });
    o.frequency.setValueAtTime(112, t).exponentialRampToValueAtTime(34, t + 0.16);
    o.connect(g);
    o.start(t);
    o.stop(end + 0.03);

    const skin = new AudioBufferSourceNode(ctx, { buffer: noises.pink });
    const bp = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 240, Q: 0.9 });
    const sg = new GainNode(ctx, { gain: 0 });
    sg.gain.setValueAtTime(0.22, t).exponentialRampToValueAtTime(0.0001, t + 0.26);
    skin.connect(bp).connect(sg).connect(drumBus);
    skin.start(t, 0.22, 0.3);
  }

  function playPerc(t, freq, dur, level, type = 'highpass') {
    const src = new AudioBufferSourceNode(ctx, { buffer: noises.white });
    const flt = new BiquadFilterNode(ctx, { type, frequency: freq, Q: 1.0 });
    const g = new GainNode(ctx, { gain: 0 });
    g.gain.setValueAtTime(0, t).linearRampToValueAtTime(level, t + 0.002).exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(flt).connect(g).connect(drumBus);
    src.start(t, 0.06, dur + 0.02);
  }

  function playBar(bar, t, nextBar) {
    playBrassSwell(bar.voicing, t, bar.energy);
    for (const s of bar.epSteps) playEP(bar.voicing, t + s * stepSeconds, bar.energy);
    for (const n of bar.bass) playBass(n, t + n.step * stepSeconds, bar.energy);
    bar.arp.forEach((n, s) => { if (n) playArp(n, t + s * stepSeconds, s, bar.energy); });
    for (const n of bar.felt) playFeltKey(n, t + (n.beat - 1) * beatSeconds);
    bar.drums.forEach((d, s) => {
      const st = t + s * stepSeconds;
      if (d.kick) playKick(st);
      if (d.taiko) playTaiko(st);
      if (d.hat) playPerc(st, 7200, 0.048, 0.065, 'highpass');
      if (d.openHat) playPerc(st, 6400, 0.25, 0.075, 'highpass');
      if (d.shaker) playPerc(st, 5600, 0.032, 0.032, 'bandpass');
      if (d.clap) playPerc(st, 1460, 0.16, 0.14, 'bandpass');
    });
    if (bar.lead.length) {
      for (const n of bar.lead) playLeadNote(n, t + (n.beat - 1) * beatSeconds, bar.energy);
      const last = bar.lead[bar.lead.length - 1];
      const continues = nextBar?.lead.length && nextBar.lead[0].beat === 1 && last.beat + last.length >= 4.95;
      if (!continues && leadVoice) endLead(leadVoice, leadVoice.lastEnd);
    } else if (leadVoice && t >= leadVoice.lastEnd - 0.01) {
      endLead(leadVoice, leadVoice.lastEnd);
    }
  }

  function dispose(t) {
    if (leadVoice) endLead(leadVoice, Math.max(ctx.currentTime, leadVoice.lastEnd));
    chorus.stop(t);
    delay.stop(t);
  }

  return { console, playBar, dispose };
}
