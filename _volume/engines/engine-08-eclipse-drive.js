// ENGINE 08 — ECLIPSE DRIVE (122 BPM · D Minor / Harmonic)
// Groove-forward fusion (65% VELVET ARCS / 35% EVENT HORIZON). Tight melodic
// house propulsion — pumping Rhodes EP, rolling octave sub, Juno arp, soaring
// hook — infused with dark brass accents, A7(b9) tension, and cavernous taiko
// hits on phrase turns and drops.

import {
  hz, mulberry32, createNoiseBuffers, makeMasterConsole, makeLadderLP,
  makeJunoChorus, makeTapeDelay, makeDarkReverb, makeSaturator, pumpBus
} from './dsp.js';

export const meta = {
  id: 'eclipse-drive',
  code: 'ENG-08',
  name: 'ECLIPSE DRIVE',
  subtitle: '65% Groove / 35% Cinema · Dance Pulse + Dark Brass + Taiko Drops',
  bpm: 122,
  key: 'D Minor / Harmonic',
  defaultSeed: 0x44AFC0E6,
  description: 'Propulsive melodic house built on Velvet Arcs energy (0x44AFC0E6), darkened by Event Horizon bowed brass swells on chord downbeats, A7(b9) suspense, and taiko impacts.'
};

const DM_SCALE = [0, 2, 3, 5, 7, 8, 10, 12, 14, 15, 17, 19]; // D3 (50) .. A4 (69)
const CHORDS = {
  Dm9:    { root: 26, fifth: 33, voicing: [50, 53, 57, 60, 64], tones: [0, 3, 7, 10, 14], label: 'Dm9' },
  Bbmaj9: { root: 34, fifth: 29, voicing: [46, 50, 53, 57, 60], tones: [0, 3, 7, 10, 12], label: 'Bbmaj9' },
  Gm9:    { root: 31, fifth: 38, voicing: [46, 50, 53, 58, 62], tones: [2, 5, 7, 10, 14], label: 'Gm9' },
  A7b9:   { root: 33, fifth: 40, voicing: [45, 49, 55, 58, 61], tones: [2, 5, 7, 8, 11],  label: 'A7(b9)' },
  C6:     { root: 36, fifth: 31, voicing: [48, 52, 55, 57, 62], tones: [2, 5, 7, 10, 12], label: 'C6/9' }
};

const PROGRESSIONS = [
  ['Dm9', 'Bbmaj9', 'Gm9', 'A7b9'],
  ['Dm9', 'C6', 'Bbmaj9', 'A7b9'],
  ['Bbmaj9', 'Gm9', 'Dm9', 'A7b9']
];

const HOOKS = [
  [[0, 1.5, 4], [1.5, 1.5, 3], [3, 1, 2], [4, 2, 4], [6, 2, 6]],
  [[0, 2, 4], [2, 1, 5], [3, 1, 4], [4, 2, 3], [6, 2, 2]],
  [[0, 1.5, 7], [1.5, 1.5, 6], [3, 1, 4], [4, 1.5, 5], [5.5, 2.5, 4]]
];

const STAGES = ['intro', 'lift', 'anthem', 'break', 'drop'];

export function createScore(seed = meta.defaultSeed) {
  const rand = mulberry32(seed);
  const pick = arr => arr[Math.floor(rand() * arr.length)];

  let barIndex = 0;
  let cycle = 0;
  let prog = PROGRESSIONS[0];
  let hook = pick(HOOKS);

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
      if (cycle > 0 && cycle % 4 === 0) hook = pick(HOOKS);
      cycle++;
    }
    barIndex++;

    const stage = STAGES[(cycle - 1) % STAGES.length];
    const energy = { intro: 0.44, lift: 0.70, anthem: 0.92, break: 0.40, drop: 0.96 }[stage];
    const chord = CHORDS[prog[slot]];
    const fullDrive = stage === 'anthem' || stage === 'drop';
    const isTurn = slot === 3;

    const epSteps = stage === 'break' ? [0] : fullDrive ? [0, 6, 12] : [0, 6];

    const bass = [];
    if (stage === 'break') {
      bass.push({ step: 0, pitch: chord.root, length: 3.4, velocity: 0.86 });
    } else if (stage === 'intro') {
      bass.push({ step: 0, pitch: chord.root, length: 1.5, velocity: 0.92 });
      bass.push({ step: 8, pitch: chord.root, length: 1.5, velocity: 0.86 });
    } else {
      for (const step of [0, 2, 4, 6, 8, 10, 12, 14]) {
        const isUp = step % 4 === 2;
        bass.push({
          step,
          pitch: isUp ? chord.root + 12 : (step === 14 && isTurn ? chord.fifth : chord.root),
          length: 0.42,
          velocity: isUp ? 0.74 : 0.96
        });
      }
    }

    const arpOrder = [0, 1, 2, 3, 4, 3, 2, 1];
    const arp = Array.from({ length: 16 }, (_, s) => {
      if ((stage === 'intro' || stage === 'break') && s % 2 !== 0) return null;
      return {
        pitch: chord.voicing[arpOrder[s % 8]] + (s >= 8 && fullDrive ? 12 : 0),
        velocity: 0.36 + energy * 0.25 + (s % 4 === 2 ? 0.08 : 0)
      };
    });

    const lead = [];
    if (fullDrive || (stage === 'lift' && slot >= 2)) {
      const half = slot % 2;
      hook.forEach(([gb, dur, degIdx], idx) => {
        if (Math.floor(gb / 4) !== half) return;
        const beat = (gb % 4) + 1;
        const fitLen = Math.min(dur, 5 - beat);
        let semi = DM_SCALE[Math.min(DM_SCALE.length - 1, degIdx + (stage === 'drop' ? 1 : 0))];
        if (idx === 0 || beat === 1) semi = snap(semi, chord.tones);
        if (prog[slot] === 'A7b9' && semi === 10) semi = 9;
        lead.push({
          beat,
          pitch: 50 + Math.min(15, semi),
          length: fitLen,
          velocity: (stage === 'drop' ? 0.85 : 0.75) + rand() * 0.06
        });
      });
    }

    const drums = Array.from({ length: 16 }, (_, s) => ({
      kick: stage === 'break' ? s === 0 : (s % 4 === 0),
      taiko: (fullDrive && slot === 0 && s === 0) || (stage === 'drop' && isTurn && s === 12),
      hat: stage !== 'break' && (s % 4 === 2 || (fullDrive && s % 2 === 1 && rand() < 0.35)),
      openHat: fullDrive && s === 14,
      clap: (stage === 'lift' || fullDrive) && (s === 4 || s === 12),
      shaker: fullDrive && s % 2 === 1
    }));

    return {
      index: barIndex,
      chord: chord.label,
      voicing: chord.voicing,
      epSteps,
      brassBar: stage === 'break' || (slot === 0 && (fullDrive || stage === 'intro')),
      bass,
      arp,
      drums,
      lead,
      phase: stage,
      energy,
      movement: Math.min(1, arp.filter(Boolean).length / 16 * 0.55 + (lead.length ? 0.45 : 0.1))
    };
  }

  return { next };
}

export function createSynth(ctx, { beatSeconds, stepSeconds, barSeconds }) {
  const console = makeMasterConsole(ctx, { shelfHz: 5400, shelfDb: -1.6, gainLevel: 0.78 });
  const noises = createNoiseBuffers(ctx);
  const chorus = makeJunoChorus(ctx, 0.42);
  const delay = makeTapeDelay(ctx, {
    leftTime: beatSeconds * 0.75,
    rightTime: beatSeconds * 0.5,
    feedback: 0.37,
    lowcut: 260,
    highcut: 2600,
    wet: 0.25
  });
  const reverb = makeDarkReverb(ctx, 4.1, 3100, 180);

  const ducked = new GainNode(ctx, { gain: 1 });
  const drumBus = new GainNode(ctx, { gain: 0.92 });
  const brassBus = new GainNode(ctx, { gain: 0.62 });
  const epBus = new GainNode(ctx, { gain: 0.84 });
  const bassBus = new GainNode(ctx, { gain: 0.94 });
  const arpBus = new GainNode(ctx, { gain: 0.58 });
  const leadBus = new GainNode(ctx, { gain: 0.94 });

  ducked.connect(console.input);
  drumBus.connect(console.input);
  chorus.output.connect(ducked);
  delay.output.connect(ducked);
  reverb.output.connect(console.input);

  brassBus.connect(ducked);
  brassBus.connect(new GainNode(ctx, { gain: 0.6 })).connect(reverb.input);
  epBus.connect(chorus.input);
  epBus.connect(new GainNode(ctx, { gain: 0.36 })).connect(reverb.input);
  bassBus.connect(ducked);
  arpBus.connect(ducked);
  arpBus.connect(new GainNode(ctx, { gain: 0.5 })).connect(delay.input);
  arpBus.connect(new GainNode(ctx, { gain: 0.25 })).connect(reverb.input);
  leadBus.connect(chorus.input);
  leadBus.connect(new GainNode(ctx, { gain: 0.55 })).connect(delay.input);
  leadBus.connect(new GainNode(ctx, { gain: 0.38 })).connect(reverb.input);
  drumBus.connect(new GainNode(ctx, { gain: 0.1 })).connect(reverb.input);

  function playBrassAccent(voicing, t, energy) {
    const end = t + barSeconds * 1.4;
    const ladder = makeLadderLP(ctx, 280, 1.0, 1.8);
    const peak = 420 + energy * 1100;
    for (const f of [ladder.stage1.frequency, ladder.stage2.frequency]) {
      f.setValueAtTime(220, t).exponentialRampToValueAtTime(peak, t + barSeconds * 0.5).exponentialRampToValueAtTime(240, end);
    }
    const env = new GainNode(ctx, { gain: 0 });
    env.gain.setValueAtTime(0, t).linearRampToValueAtTime(0.032 + energy * 0.018, t + barSeconds * 0.35).linearRampToValueAtTime(0, end);
    ladder.output.connect(env).connect(brassBus);
    voicing.slice(0, 3).forEach((midi, i) => {
      const f = hz(midi);
      const pan = new StereoPannerNode(ctx, { pan: (i - 1) * 0.65 });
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
    const end = t + 2.2;
    const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 900 + energy * 1080, Q: 0.7 });
    const env = new GainNode(ctx, { gain: 0 });
    env.gain.setValueAtTime(0, t).linearRampToValueAtTime(0.052, t + 0.014).exponentialRampToValueAtTime(0.024, t + 0.45).exponentialRampToValueAtTime(0.0001, end);
    lp.connect(env).connect(epBus);
    for (const midi of voicing) {
      const f = hz(midi);
      const car = new OscillatorNode(ctx, { type: 'sine', frequency: f });
      const tine = new OscillatorNode(ctx, { type: 'sine', frequency: f * 3 });
      const tg = new GainNode(ctx, { gain: 0 });
      tg.gain.setValueAtTime(f * 0.22, t).exponentialRampToValueAtTime(0.01, t + 0.22);
      tine.connect(tg).connect(car.frequency);
      const warm = new OscillatorNode(ctx, { type: 'triangle', frequency: f, detune: 3 });
      const wg = new GainNode(ctx, { gain: 0.35 });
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

  let leadVoice = null;
  function startLead(t) {
    const ladder = makeLadderLP(ctx, 880, 1.45, 1.6);
    const amp = new GainNode(ctx, { gain: 0 });
    ladder.output.connect(amp).connect(leadBus);
    const vib = new GainNode(ctx, { gain: 0 });
    const vibLfo = new OscillatorNode(ctx, { type: 'sine', frequency: 5.1 });
    vibLfo.connect(vib);
    vibLfo.start(t);
    const triL = new OscillatorNode(ctx, { type: 'triangle', detune: -6 });
    const triR = new OscillatorNode(ctx, { type: 'triangle', detune: 6 });
    const saw = new OscillatorNode(ctx, { type: 'sawtooth', detune: 0 });
    const sawG = new GainNode(ctx, { gain: 0.45 });
    const sub = new OscillatorNode(ctx, { type: 'sine' });
    const subG = new GainNode(ctx, { gain: 0.3 });
    triL.connect(ladder.input);
    triR.connect(ladder.input);
    saw.connect(sawG).connect(ladder.input);
    sub.connect(subG).connect(ladder.input);
    for (const o of [triL, triR, saw, sub]) { vib.connect(o.detune); o.start(t); }
    return { ladder, amp, vib, oscs: [triL, triR, saw], sub, vibLfo, freq: 0, lastLevel: 0, lastEnd: 0 };
  }

  function endLead(v, t) {
    const rel = 0.42;
    v.amp.gain.cancelScheduledValues(t);
    v.amp.gain.setValueAtTime(v.lastLevel, t).linearRampToValueAtTime(0, t + rel);
    for (const n of [...v.oscs, v.sub, v.vibLfo]) { try { n.stop(t + rel + 0.04); } catch {} }
    if (leadVoice === v) leadVoice = null;
  }

  function playLead(note, t, energy) {
    const dur = note.length * beatSeconds;
    const f = hz(note.pitch);
    const level = 0.16 * note.velocity;
    const cut = 560 + energy * 920;
    if (!leadVoice || t > leadVoice.lastEnd + 0.04) {
      if (leadVoice) endLead(leadVoice, leadVoice.lastEnd);
      leadVoice = startLead(t);
      for (const o of leadVoice.oscs) o.frequency.setValueAtTime(f, t);
      leadVoice.sub.frequency.setValueAtTime(f * 0.5, t);
      leadVoice.amp.gain.setValueAtTime(0, t).linearRampToValueAtTime(level, t + 0.04);
      leadVoice.ladder.biteCutoff(cut, cut * 1.45, t, 0.03, 0.25);
    } else {
      for (const o of leadVoice.oscs) o.frequency.setValueAtTime(leadVoice.freq, t).exponentialRampToValueAtTime(f, t + 0.085);
      leadVoice.sub.frequency.setValueAtTime(leadVoice.freq * 0.5, t).exponentialRampToValueAtTime(f * 0.5, t + 0.085);
      leadVoice.amp.gain.setValueAtTime(leadVoice.lastLevel, t).linearRampToValueAtTime(level, t + 0.03);
      leadVoice.ladder.biteCutoff(cut, cut * 1.25, t, 0.02, 0.2);
    }
    leadVoice.vib.gain.cancelScheduledValues(t);
    if (note.length >= 1.5) leadVoice.vib.gain.setValueAtTime(0, t).setValueAtTime(0, t + 0.22).linearRampToValueAtTime(5.5, t + 0.52);
    else leadVoice.vib.gain.linearRampToValueAtTime(0, t + 0.04);
    leadVoice.freq = f;
    leadVoice.lastLevel = level;
    leadVoice.lastEnd = t + dur;
  }

  function playBass(note, t, energy) {
    const dur = note.length * beatSeconds;
    const end = t + dur + 0.08;
    const f = hz(note.pitch);
    const sat = makeSaturator(ctx, 1.45 + energy * 0.4, 0.05);
    const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 300 + energy * 300, Q: 1.0 });
    const env = new GainNode(ctx, { gain: 0 });
    env.gain.setValueAtTime(0, t).linearRampToValueAtTime(0.24 * note.velocity, t + 0.01).exponentialRampToValueAtTime(0.0001, end);
    sat.connect(lp).connect(env).connect(bassBus);
    const sub = new OscillatorNode(ctx, { type: 'sine', frequency: f });
    const tri = new OscillatorNode(ctx, { type: 'triangle', frequency: f * 2 });
    const tg = new GainNode(ctx, { gain: 0.34 });
    sub.connect(env);
    tri.connect(tg).connect(sat);
    sub.start(t);
    tri.start(t);
    sub.stop(end + 0.02);
    tri.stop(end + 0.02);
  }

  function playArp(note, t, step, energy) {
    const f = hz(note.pitch);
    const end = t + stepSeconds * 0.72 + 0.1;
    const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 750 + energy * 1050, Q: 1.2 });
    const env = new GainNode(ctx, { gain: 0 });
    env.gain.setValueAtTime(0, t).linearRampToValueAtTime(0.052 * note.velocity, t + 0.004).exponentialRampToValueAtTime(0.0001, end);
    const pan = new StereoPannerNode(ctx, { pan: step % 2 ? 0.38 : -0.38 });
    lp.connect(env).connect(pan).connect(arpBus);
    const tri = new OscillatorNode(ctx, { type: 'triangle', frequency: f, detune: -4 });
    const oct = new OscillatorNode(ctx, { type: 'sine', frequency: f * 2 });
    const og = new GainNode(ctx, { gain: 0.3 });
    tri.connect(lp);
    oct.connect(og).connect(lp);
    tri.start(t);
    oct.start(t);
    tri.stop(end + 0.02);
    oct.stop(end + 0.02);
  }

  function playKick(t) {
    const g = new GainNode(ctx, { gain: 0 });
    g.gain.setValueAtTime(0, t).linearRampToValueAtTime(0.55, t + 0.003).exponentialRampToValueAtTime(0.0001, t + 0.34);
    g.connect(drumBus);
    const o = new OscillatorNode(ctx, { type: 'sine', frequency: 148 });
    o.frequency.setValueAtTime(148, t).exponentialRampToValueAtTime(50, t + 0.036).exponentialRampToValueAtTime(38, t + 0.25);
    o.connect(g);
    o.start(t);
    o.stop(t + 0.36);
    pumpBus(ducked, t, 0.52, 0.012, 0.22);
  }

  function playTaiko(t) {
    const end = t + 0.85;
    const g = new GainNode(ctx, { gain: 0 });
    g.gain.setValueAtTime(0, t).linearRampToValueAtTime(0.36, t + 0.01).exponentialRampToValueAtTime(0.0001, end);
    g.connect(drumBus);
    const o = new OscillatorNode(ctx, { type: 'sine', frequency: 108 });
    o.frequency.setValueAtTime(108, t).exponentialRampToValueAtTime(34, t + 0.16);
    o.connect(g);
    o.start(t);
    o.stop(end + 0.03);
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
    if (bar.brassBar) playBrassAccent(bar.voicing, t, bar.energy);
    for (const s of bar.epSteps) playEP(bar.voicing, t + s * stepSeconds, bar.energy);
    for (const n of bar.bass) playBass(n, t + n.step * stepSeconds, bar.energy);
    bar.arp.forEach((n, s) => { if (n) playArp(n, t + s * stepSeconds, s, bar.energy); });
    bar.drums.forEach((d, s) => {
      const st = t + s * stepSeconds;
      if (d.kick) playKick(st);
      if (d.taiko) playTaiko(st);
      if (d.hat) playPerc(st, 7600, 0.048, 0.07, 'highpass');
      if (d.openHat) playPerc(st, 6600, 0.25, 0.08, 'highpass');
      if (d.shaker) playPerc(st, 5800, 0.032, 0.035, 'bandpass');
      if (d.clap) playPerc(st, 1500, 0.16, 0.15, 'bandpass');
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
