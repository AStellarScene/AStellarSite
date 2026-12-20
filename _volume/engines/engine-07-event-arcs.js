// ENGINE 07 — EVENT ARCS (112 BPM · E Minor / Harmonic)
// Cinema-forward fusion (65% EVENT HORIZON / 35% VELVET ARCS). Vast bowed
// brass swells, pulsing sub growl, cavernous taiko, and felt-piano echoes
// carry the weight; warm Rhodes comping and a restrained low-mid synth hook
// rise out of the haze.

import {
  hz, mulberry32, createNoiseBuffers, makeMasterConsole, makeLadderLP,
  makeJunoChorus, makeTapeDelay, makeDarkReverb, makeSaturator, pumpBus
} from './dsp.js';

export const meta = {
  id: 'event-arcs',
  code: 'ENG-07',
  name: 'EVENT ARCS',
  subtitle: '65% Cinema / 35% Groove · Vast Brass + Felt Echo + Warm Hook',
  bpm: 112,
  key: 'E Minor / Harmonic',
  defaultSeed: 0x44AFC0E6,
  description: 'A slower, heavier fusion leaning into Event Horizon scale: massive bowed brass swells, pulsing sub-drone, and distant taiko anchored by Velvet Arcs Rhodes chords and a singing low-mid hook.'
};

const EM_SCALE = [0, 2, 3, 5, 7, 8, 10, 12, 14, 15, 17, 19]; // E3 (52) .. B4 (71)
const CHORDS = {
  Em9:   { root: 28, fifth: 35, voicing: [40, 47, 52, 55, 59, 66], tones: [0, 3, 7, 10, 14], label: 'Em9' },
  Cmaj9: { root: 36, fifth: 31, voicing: [48, 52, 55, 59, 62],     tones: [0, 3, 7, 10, 12], label: 'Cmaj9' },
  Am9:   { root: 33, fifth: 40, voicing: [45, 52, 55, 59, 64],     tones: [0, 3, 5, 7, 12],  label: 'Am9' },
  B7b9:  { root: 35, fifth: 42, voicing: [47, 51, 57, 60, 63],     tones: [2, 5, 7, 8, 11],  label: 'B7(b9)' },
  G6:    { root: 31, fifth: 38, voicing: [43, 50, 52, 55, 59],     tones: [2, 3, 7, 10, 12], label: 'G6' }
};

const PROGRESSIONS = [
  ['Em9', 'Em9', 'Cmaj9', 'B7b9'],
  ['Em9', 'Am9', 'Cmaj9', 'B7b9'],
  ['Em9', 'G6', 'Cmaj9', 'Am9']
];

const HOOKS = [
  [[0, 2.5, 4], [2.5, 1.5, 3], [4, 3, 2], [7, 1, 4]],
  [[0, 2, 2], [2, 2, 4], [4, 2.5, 5], [6.5, 1.5, 4]],
  [[0, 3, 6], [3, 1, 4], [4, 2, 3], [6, 2, 2]]
];

const PHASES = ['void', 'approach', 'horizon', 'ember'];

export function createScore(seed = meta.defaultSeed) {
  const rand = mulberry32(seed);
  const pick = arr => arr[Math.floor(rand() * arr.length)];

  let barIndex = 0;
  let cycle = 0;
  let prog = PROGRESSIONS[0];
  let hook = pick(HOOKS);
  let echoBeats = [0, 3, 6];

  function next() {
    const slot = barIndex % 4;
    if (slot === 0) {
      if (cycle % 2 === 0) prog = pick(PROGRESSIONS);
      if (cycle > 0 && cycle % 3 === 0) {
        hook = pick(HOOKS);
        echoBeats = pick([[0, 3, 6], [0, 2.5, 5], [1, 4, 6.5]]);
      }
      cycle++;
    }
    barIndex++;

    const phase = PHASES[(cycle - 1) % PHASES.length];
    const energy = { void: 0.34, approach: 0.58, horizon: 0.88, ember: 0.44 }[phase];
    const chord = CHORDS[prog[slot]];

    // Pulsing analog sub-bass (8ths in horizon, quarter/pedal elsewhere)
    const bass = [];
    if (phase === 'void' || phase === 'ember') {
      bass.push({ step: 0, pitch: chord.root, length: 3.7, velocity: 0.88, pulse: false });
    } else {
      const steps = phase === 'horizon' ? [0, 2, 4, 6, 8, 10, 12, 14] : [0, 4, 8, 12];
      for (const s of steps) {
        bass.push({
          step: s,
          pitch: s === 14 && slot === 3 ? chord.fifth : (s % 4 === 2 ? chord.root + 12 : chord.root),
          length: phase === 'horizon' ? 0.4 : 0.78,
          velocity: s % 4 === 0 ? 0.94 : 0.7,
          pulse: true
        });
      }
    }

    // Sparse felt-piano echo motif
    const felt = [];
    echoBeats.forEach((gb, i) => {
      if (Math.floor(gb / 4) !== (slot % 2)) return;
      if (phase === 'horizon' && i > 0) return;
      const beat = (gb % 4) + 1;
      const semi = chord.tones[(i + cycle) % chord.tones.length];
      felt.push({ beat, pitch: 52 + semi, length: 2.4, velocity: 0.7 + (i === 0 ? 0.12 : 0) });
    });

    // Warm Rhodes comping enters in approach & horizon
    const epSteps = phase === 'void' ? [] : phase === 'horizon' ? [0, 6] : [0];

    // Singing low-mid hook rises in horizon
    const lead = [];
    if (phase === 'horizon' || (phase === 'approach' && slot >= 2)) {
      const half = slot % 2;
      hook.forEach(([gb, dur, degIdx]) => {
        if (Math.floor(gb / 4) !== half) return;
        const beat = (gb % 4) + 1;
        const semi = EM_SCALE[Math.min(14, degIdx)];
        lead.push({ beat, pitch: 52 + semi, length: Math.min(dur, 5 - beat), velocity: 0.76 + rand() * 0.08 });
      });
    }

    const drums = Array.from({ length: 16 }, (_, s) => ({
      kick: phase === 'horizon' ? (s % 4 === 0) : phase === 'approach' ? (s === 0 || s === 8) : (s === 0 && slot % 2 === 0),
      taiko: (phase === 'horizon' && (s === 0 || (slot === 3 && s === 12))) || (phase === 'void' && slot === 0 && s === 0),
      hat: phase === 'horizon' && (s % 4 === 2),
      clap: phase === 'horizon' && (s === 4 || s === 12)
    }));

    return {
      index: barIndex,
      chord: chord.label,
      voicing: chord.voicing,
      epSteps,
      bass,
      arp: Array(16).fill(null),
      felt,
      drums,
      lead,
      phase,
      energy,
      movement: Math.min(1, energy * 0.65 + (lead.length ? 0.3 : 0) + (felt.length ? 0.1 : 0))
    };
  }

  return { next };
}

export function createSynth(ctx, { beatSeconds, stepSeconds, barSeconds }) {
  const console = makeMasterConsole(ctx, { shelfHz: 4600, shelfDb: -2.2, gainLevel: 0.8 });
  const noises = createNoiseBuffers(ctx);
  const chorus = makeJunoChorus(ctx, 0.36);
  const reverb = makeDarkReverb(ctx, 5.6, 2350, 140);
  const delay = makeTapeDelay(ctx, {
    leftTime: beatSeconds * 1.5,
    rightTime: beatSeconds * 1.0,
    feedback: 0.45,
    lowcut: 200,
    highcut: 1900,
    wet: 0.32
  });

  const ducked = new GainNode(ctx, { gain: 1 });
  const brassBus = new GainNode(ctx, { gain: 0.82 });
  const subBus = new GainNode(ctx, { gain: 0.9 });
  const epBus = new GainNode(ctx, { gain: 0.72 });
  const feltBus = new GainNode(ctx, { gain: 0.92 });
  const leadBus = new GainNode(ctx, { gain: 0.88 });
  const drumBus = new GainNode(ctx, { gain: 0.88 });

  ducked.connect(console.input);
  drumBus.connect(console.input);
  chorus.output.connect(ducked);
  delay.output.connect(console.input);
  reverb.output.connect(console.input);

  brassBus.connect(ducked);
  brassBus.connect(new GainNode(ctx, { gain: 0.76 })).connect(reverb.input);
  subBus.connect(ducked);
  epBus.connect(chorus.input);
  epBus.connect(new GainNode(ctx, { gain: 0.4 })).connect(reverb.input);
  feltBus.connect(console.input);
  feltBus.connect(new GainNode(ctx, { gain: 0.78 })).connect(delay.input);
  feltBus.connect(new GainNode(ctx, { gain: 0.56 })).connect(reverb.input);
  leadBus.connect(chorus.input);
  leadBus.connect(new GainNode(ctx, { gain: 0.55 })).connect(delay.input);
  leadBus.connect(new GainNode(ctx, { gain: 0.48 })).connect(reverb.input);
  drumBus.connect(new GainNode(ctx, { gain: 0.46 })).connect(reverb.input);

  function playBrass(voicing, t, energy) {
    const end = t + barSeconds + 2.5;
    const ladder = makeLadderLP(ctx, 300, 1.0, 1.85);
    const peakCut = 400 + energy * 1450;
    for (const f of [ladder.stage1.frequency, ladder.stage2.frequency]) {
      f.setValueAtTime(210, t)
        .exponentialRampToValueAtTime(peakCut, t + barSeconds * 0.6)
        .exponentialRampToValueAtTime(260, end);
    }
    const env = new GainNode(ctx, { gain: 0 });
    const peak = 0.042 + energy * 0.028;
    env.gain.setValueAtTime(0, t)
      .linearRampToValueAtTime(peak, t + barSeconds * 0.42)
      .setValueAtTime(peak * 0.85, t + barSeconds * 0.9)
      .linearRampToValueAtTime(0, end);
    ladder.output.connect(env).connect(brassBus);

    voicing.forEach((midi, i) => {
      const f = hz(midi);
      const pan = new StereoPannerNode(ctx, { pan: ((i / (voicing.length - 1)) * 2 - 1) * 0.74 });
      pan.connect(ladder.input);
      for (const det of [-9, 0, 9]) {
        const saw = new OscillatorNode(ctx, { type: 'sawtooth', frequency: f, detune: det });
        saw.connect(pan);
        saw.start(t);
        saw.stop(end + 0.05);
      }
    });
  }

  function playEP(voicing, t, energy) {
    const end = t + 2.4;
    const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 820 + energy * 850, Q: 0.7 });
    const env = new GainNode(ctx, { gain: 0 });
    env.gain.setValueAtTime(0, t).linearRampToValueAtTime(0.042, t + 0.02).exponentialRampToValueAtTime(0.0001, end);
    lp.connect(env).connect(epBus);
    for (const midi of voicing.slice(1)) {
      const f = hz(midi);
      const car = new OscillatorNode(ctx, { type: 'sine', frequency: f });
      const tine = new OscillatorNode(ctx, { type: 'sine', frequency: f * 3 });
      const tg = new GainNode(ctx, { gain: 0 });
      tg.gain.setValueAtTime(f * 0.18, t).exponentialRampToValueAtTime(0.01, t + 0.22);
      tine.connect(tg).connect(car.frequency);
      car.connect(lp);
      car.start(t);
      tine.start(t);
      car.stop(end + 0.02);
      tine.stop(end + 0.02);
    }
  }

  function playFelt(note, t) {
    const f = hz(note.pitch);
    const end = t + 2.9;
    const env = new GainNode(ctx, { gain: 0 });
    env.gain.setValueAtTime(0, t)
      .linearRampToValueAtTime(0.14 * note.velocity, t + 0.008)
      .exponentialRampToValueAtTime(0.03, t + 0.45)
      .exponentialRampToValueAtTime(0.0001, end);
    const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 1100, Q: 0.65 });
    lp.frequency.setValueAtTime(1650, t).exponentialRampToValueAtTime(420, t + 0.9);
    lp.connect(env).connect(feltBus);
    const tri = new OscillatorNode(ctx, { type: 'triangle', frequency: f });
    const ov = new OscillatorNode(ctx, { type: 'sine', frequency: f * 2.002 });
    const og = new GainNode(ctx, { gain: 0.22 });
    tri.connect(lp);
    ov.connect(og).connect(lp);
    tri.start(t);
    ov.start(t);
    tri.stop(end + 0.03);
    ov.stop(end + 0.03);
  }

  let leadVoice = null;
  function startLead(t) {
    const ladder = makeLadderLP(ctx, 760, 1.35, 1.55);
    const amp = new GainNode(ctx, { gain: 0 });
    ladder.output.connect(amp).connect(leadBus);
    const vib = new GainNode(ctx, { gain: 0 });
    const vibLfo = new OscillatorNode(ctx, { type: 'sine', frequency: 4.9 });
    vibLfo.connect(vib);
    vibLfo.start(t);
    const triL = new OscillatorNode(ctx, { type: 'triangle', detune: -6 });
    const triR = new OscillatorNode(ctx, { type: 'triangle', detune: 6 });
    const saw = new OscillatorNode(ctx, { type: 'sawtooth', detune: 0 });
    const sawG = new GainNode(ctx, { gain: 0.36 });
    triL.connect(ladder.input);
    triR.connect(ladder.input);
    saw.connect(sawG).connect(ladder.input);
    for (const o of [triL, triR, saw]) { vib.connect(o.detune); o.start(t); }
    return { ladder, amp, vib, oscs: [triL, triR, saw], vibLfo, freq: 0, lastLevel: 0, lastEnd: 0 };
  }

  function endLead(v, t) {
    const rel = 0.55;
    v.amp.gain.cancelScheduledValues(t);
    v.amp.gain.setValueAtTime(v.lastLevel, t).linearRampToValueAtTime(0, t + rel);
    for (const n of [...v.oscs, v.vibLfo]) { try { n.stop(t + rel + 0.04); } catch {} }
    if (leadVoice === v) leadVoice = null;
  }

  function playLead(note, t, energy) {
    const dur = note.length * beatSeconds;
    const f = hz(note.pitch);
    const level = 0.15 * note.velocity;
    const cut = 480 + energy * 840;
    if (!leadVoice || t > leadVoice.lastEnd + 0.04) {
      if (leadVoice) endLead(leadVoice, leadVoice.lastEnd);
      leadVoice = startLead(t);
      for (const o of leadVoice.oscs) o.frequency.setValueAtTime(f, t);
      leadVoice.amp.gain.setValueAtTime(0, t).linearRampToValueAtTime(level, t + 0.06);
      leadVoice.ladder.biteCutoff(cut, cut * 1.4, t, 0.04, 0.3);
    } else {
      for (const o of leadVoice.oscs) o.frequency.setValueAtTime(leadVoice.freq, t).exponentialRampToValueAtTime(f, t + 0.12);
      leadVoice.amp.gain.setValueAtTime(leadVoice.lastLevel, t).linearRampToValueAtTime(level, t + 0.04);
      leadVoice.ladder.biteCutoff(cut, cut * 1.2, t, 0.03, 0.24);
    }
    leadVoice.vib.gain.cancelScheduledValues(t);
    leadVoice.vib.gain.setValueAtTime(0, t).setValueAtTime(0, t + 0.28).linearRampToValueAtTime(5.5, t + 0.62);
    leadVoice.freq = f;
    leadVoice.lastLevel = level;
    leadVoice.lastEnd = t + dur;
  }

  function playSub(note, t, energy) {
    const dur = note.length * beatSeconds;
    const end = t + dur + 0.22;
    const f = hz(note.pitch);
    const env = new GainNode(ctx, { gain: 0 });
    env.gain.setValueAtTime(0, t)
      .linearRampToValueAtTime(0.25 * note.velocity, t + (note.pulse ? 0.018 : 0.25))
      .exponentialRampToValueAtTime(0.0001, end);
    const sat = makeSaturator(ctx, 1.7 + energy * 0.6, 0.08);
    const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 190 + energy * 220, Q: 0.9 });
    sat.connect(lp).connect(env).connect(subBus);
    const sub = new OscillatorNode(ctx, { type: 'sine', frequency: f });
    const saw = new OscillatorNode(ctx, { type: 'sawtooth', frequency: f * 2, detune: -4 });
    const sg = new GainNode(ctx, { gain: 0.25 });
    sub.connect(sat);
    saw.connect(sg).connect(sat);
    sub.start(t);
    saw.start(t);
    sub.stop(end + 0.03);
    saw.stop(end + 0.03);
  }

  function playTaiko(t, level = 0.48) {
    const end = t + 0.9;
    const g = new GainNode(ctx, { gain: 0 });
    g.gain.setValueAtTime(0, t).linearRampToValueAtTime(level, t + 0.01).exponentialRampToValueAtTime(0.0001, end);
    g.connect(drumBus);
    const o = new OscillatorNode(ctx, { type: 'sine', frequency: 112 });
    o.frequency.setValueAtTime(112, t).exponentialRampToValueAtTime(34, t + 0.16);
    o.connect(g);
    o.start(t);
    o.stop(end + 0.03);
    pumpBus(ducked, t, 0.64, 0.015, 0.28);
  }

  function playPerc(t, freq, dur, level, type = 'highpass') {
    const src = new AudioBufferSourceNode(ctx, { buffer: noises.pink });
    const flt = new BiquadFilterNode(ctx, { type, frequency: freq, Q: 1.0 });
    const g = new GainNode(ctx, { gain: 0 });
    g.gain.setValueAtTime(0, t).linearRampToValueAtTime(level, t + 0.002).exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(flt).connect(g).connect(drumBus);
    src.start(t, 0.08, dur + 0.02);
  }

  function playBar(bar, t, nextBar) {
    playBrass(bar.voicing, t, bar.energy);
    for (const s of bar.epSteps) playEP(bar.voicing, t + s * stepSeconds, bar.energy);
    for (const n of bar.bass) playSub(n, t + n.step * stepSeconds, bar.energy);
    for (const n of bar.felt) playFelt(n, t + (n.beat - 1) * beatSeconds);
    bar.drums.forEach((d, s) => {
      const st = t + s * stepSeconds;
      if (d.taiko) playTaiko(st, 0.44);
      else if (d.kick) playTaiko(st, 0.34);
      if (d.hat) playPerc(st, 6800, 0.048, 0.055, 'highpass');
      if (d.clap) playPerc(st, 1380, 0.17, 0.12, 'bandpass');
    });
    if (bar.lead.length) {
      for (const n of bar.lead) playLead(n, t + (n.beat - 1) * beatSeconds, bar.energy);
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
