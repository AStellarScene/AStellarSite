// ENGINE 14 — KINETIC HALO (123 BPM · E Minor → G Major Lift → E Dorian)
// Pass 04 dance-floor flagship evolution of PRISM DRIVE × VELVET ARCS.
// Voice-led pumping Rhodes EP, tight octave sub, 16-bar macro key lift to
// G major before dropping back into E Dorian, call-and-response between the
// phasing 6-note FM glass cell and a soaring low-mid singing hook, bar-4
// transition sweeps, cosmic bed, and shimmer hall halo.

import {
  hz, mulberry32, createNoiseBuffers, makeMasterConsole, makeLadderLP,
  makeJunoChorus, makeTapeDelay, makeDarkReverb, makeShimmerReturn,
  voiceLead, pumpBus
} from './dsp.js';

export const meta = {
  id: 'kinetic-halo',
  code: 'ENG-14',
  name: 'KINETIC HALO',
  subtitle: 'Dance Flagship · Voice-Led EP + FM Glass + G-Major Climax Lift',
  bpm: 123,
  key: 'E Minor → G Major',
  defaultSeed: 0x44AFC0E6,
  description: 'High-momentum melodic house: voice-led pumping Rhodes EP, octave sub, call-and-response between FM glass and singing hook, soft shimmer hall tail, and a euphoric G-major macro lift.'
};

const DORIAN = [0, 2, 3, 5, 7, 9, 10, 12, 14, 15, 17, 19]; // E3 (52) .. B4 (71)
const CHORDS = {
  Em9:   { root: 28, fifth: 35, pcs: [4, 7, 11, 2, 6],  anchors: [0, 3, 7, 10], label: 'Em9' },
  Cmaj9: { root: 36, fifth: 31, pcs: [0, 4, 7, 11, 2],  anchors: [0, 3, 7, 12], label: 'Cmaj9' },
  Gmaj9: { root: 31, fifth: 38, pcs: [7, 11, 2, 6, 9],  anchors: [2, 3, 7, 10], label: 'Gmaj9' },
  Dadd9: { root: 38, fifth: 33, pcs: [2, 6, 9, 4, 11],  anchors: [2, 5, 7, 10], label: 'Dadd9' },
  Am9:   { root: 33, fifth: 40, pcs: [9, 0, 4, 7, 11],  anchors: [0, 3, 5, 7],  label: 'Am9' },
  Bm7:   { root: 35, fifth: 42, pcs: [11, 2, 6, 9, 4],  anchors: [2, 7, 9, 10], label: 'Bm7' }
};

const ARC = [
  { phase: 'intro',    energy: 0.46, prog: ['Em9', 'Cmaj9', 'Gmaj9', 'Dadd9'] },
  { phase: 'lift',     energy: 0.72, prog: ['Em9', 'Am9', 'Cmaj9', 'Bm7'] },
  { phase: 'halo-maj', energy: 0.90, prog: ['Gmaj9', 'Dadd9', 'Em9', 'Cmaj9'] },
  { phase: 'drop',     energy: 0.96, prog: ['Em9', 'Cmaj9', 'Gmaj9', 'Dadd9'] }
];

const HOOKS = [
  [[0, 1.5, 4], [1.5, 1.5, 3], [3, 1, 2], [4, 2, 4], [6, 2, 6]],
  [[0, 2, 4], [2, 1, 5], [3, 1, 4], [4, 2, 3], [6, 2, 2]],
  [[0, 1.5, 7], [1.5, 1.5, 6], [3, 1, 4], [4, 1.5, 5], [5.5, 2.5, 4]]
];

export function createScore(seed = meta.defaultSeed) {
  const rand = mulberry32(seed);
  const pick = arr => arr[Math.floor(rand() * arr.length)];

  let barIndex = 0;
  let cycle = 0;
  let prevVoicing = null;
  let hook = pick(HOOKS);
  let ostinato = [0, 4, 6, 3, 7, 5];
  let polyCursor = 0;

  function next() {
    const slot = barIndex % 4;
    if (slot === 0 && barIndex > 0) {
      cycle++;
      if (cycle % 4 === 0) hook = pick(HOOKS);
      const s = Math.floor(rand() * ostinato.length);
      ostinato = ostinato.map((v, i) => i === s ? Math.max(1, Math.min(DORIAN.length - 2, v + pick([-1, 1]))) : v);
    }
    barIndex++;

    const a = ARC[cycle % ARC.length];
    const nextA = ARC[(cycle + 1) % ARC.length];
    const chord = CHORDS[a.prog[slot]];
    const voicing = voiceLead(prevVoicing, chord.pcs, 47, 67);
    prevVoicing = voicing;
    const full = a.phase === 'halo-maj' || a.phase === 'drop';
    const isTurn = slot === 3;

    const activeSteps = a.phase === 'intro'
      ? [0, 3, 6, 9, 12, 14]
      : [0, 2, 3, 5, 6, 8, 9, 11, 12, 14, 15];

    const arp = Array.from({ length: 16 }, (_, s) => {
      if (!activeSteps.includes(s)) return null;
      const cellIdx = polyCursor++ % ostinato.length;
      let semi = DORIAN[ostinato[cellIdx]];
      if (s === 0) semi = chord.anchors[cycle % chord.anchors.length];
      return {
        pitch: 52 + semi,
        velocity: (cellIdx === 0 || cellIdx === 3 ? 0.72 : 0.46) * (0.68 + 0.32 * a.energy),
        timbre: cellIdx === 0 ? 1.35 : 0.85
      };
    });

    const bass = [];
    if (a.phase === 'intro') {
      bass.push({ step: 0, pitch: chord.root, length: 1.5, velocity: 0.92 });
      bass.push({ step: 8, pitch: chord.root, length: 1.5, velocity: 0.86 });
    } else {
      for (const step of [0, 2, 4, 6, 8, 10, 12, 14]) {
        const up = step % 4 === 2;
        bass.push({
          step,
          pitch: up ? chord.root + 12 : (step === 14 && isTurn ? chord.fifth : chord.root),
          length: 0.42,
          velocity: up ? 0.74 : 0.96
        });
      }
    }

    const lead = [];
    if (full || (a.phase === 'lift' && slot >= 2)) {
      const half = slot % 2;
      hook.forEach(([gb, dur, degIdx], idx) => {
        if (Math.floor(gb / 4) !== half) return;
        const beat = (gb % 4) + 1;
        const semi = idx === 0 ? chord.anchors[slot % chord.anchors.length] : DORIAN[Math.min(10, degIdx + (a.phase === 'drop' ? 1 : 0))];
        lead.push({
          beat,
          pitch: 52 + Math.min(14, semi),
          length: Math.min(dur, 5 - beat),
          velocity: (a.phase === 'drop' ? 0.84 : 0.74) + rand() * 0.06
        });
      });
    }

    const drums = Array.from({ length: 16 }, (_, s) => ({
      kick: s % 4 === 0,
      taiko: (full && slot === 0 && s === 0) || (a.phase === 'drop' && isTurn && s === 12),
      hat: s % 4 === 2 || (full && s % 2 === 1 && rand() < 0.35),
      openHat: full && s === 14,
      clap: (a.phase !== 'intro') && (s === 4 || s === 12),
      shaker: full && s % 2 === 1
    }));

    const sweep = isTurn && nextA.energy > a.energy + 0.14
      ? 'up'
      : (slot === 0 && a.phase === 'intro' && barIndex > 1 ? 'down' : null);

    return {
      index: barIndex,
      chord: chord.label,
      voicing,
      epSteps: full ? [0, 6, 12] : [0, 6],
      bass,
      arp,
      drums,
      lead,
      sweep,
      phase: a.phase,
      energy: a.energy,
      movement: Math.min(1, arp.filter(Boolean).length / 12 * 0.55 + (lead.length ? 0.45 : 0.1))
    };
  }

  return { next };
}

export function createSynth(ctx, { beatSeconds, stepSeconds, barSeconds }) {
  const console = makeMasterConsole(ctx, { shelfHz: 5600, shelfDb: -1.4, gainLevel: 0.78 });
  const noises = createNoiseBuffers(ctx);
  const chorus = makeJunoChorus(ctx, 0.42);
  const delay = makeTapeDelay(ctx, {
    leftTime: stepSeconds * 3,
    rightTime: stepSeconds * 6,
    feedback: 0.4,
    lowcut: 280,
    highcut: 2900,
    wet: 0.27
  });
  const reverb = makeDarkReverb(ctx, 3.9, 3200, 180);
  const shimmer = makeShimmerReturn(ctx, 0.14);

  const ducked = new GainNode(ctx, { gain: 1 });
  const drumBus = new GainNode(ctx, { gain: 0.92 });
  const epBus = new GainNode(ctx, { gain: 0.84 });
  const pluckBus = new GainNode(ctx, { gain: 0.86 });
  const bassBus = new GainNode(ctx, { gain: 0.92 });
  const leadBus = new GainNode(ctx, { gain: 0.92 });

  ducked.connect(console.input);
  drumBus.connect(console.input);
  chorus.output.connect(ducked);
  delay.output.connect(ducked);
  reverb.output.connect(console.input);
  reverb.output.connect(shimmer.input);
  shimmer.output.connect(console.input);

  epBus.connect(chorus.input);
  epBus.connect(new GainNode(ctx, { gain: 0.36 })).connect(reverb.input);
  pluckBus.connect(ducked);
  pluckBus.connect(new GainNode(ctx, { gain: 0.62 })).connect(delay.input);
  pluckBus.connect(new GainNode(ctx, { gain: 0.28 })).connect(reverb.input);
  bassBus.connect(ducked);
  leadBus.connect(chorus.input);
  leadBus.connect(new GainNode(ctx, { gain: 0.54 })).connect(delay.input);
  leadBus.connect(new GainNode(ctx, { gain: 0.36 })).connect(reverb.input);
  drumBus.connect(new GainNode(ctx, { gain: 0.08 })).connect(reverb.input);

  function playGlass(note, t, step) {
    const f = hz(note.pitch);
    const end = t + stepSeconds * 2.0 + 0.14;
    const amp = new GainNode(ctx, { gain: 0 });
    const peak = 0.115 * note.velocity;
    amp.gain.setValueAtTime(0, t).linearRampToValueAtTime(peak, t + 0.004).exponentialRampToValueAtTime(peak * 0.18, t + 0.13).exponentialRampToValueAtTime(0.0001, end);
    amp.connect(new StereoPannerNode(ctx, { pan: Math.sin(step * 1.3) * 0.5 })).connect(pluckBus);
    const c = new OscillatorNode(ctx, { type: 'sine', frequency: f });
    const m = new OscillatorNode(ctx, { type: 'sine', frequency: f * 2 });
    const mi = new GainNode(ctx, { gain: 0 });
    mi.gain.setValueAtTime(f * 1.5 * note.timbre, t).exponentialRampToValueAtTime(f * 0.08, t + 0.08).linearRampToValueAtTime(0, end);
    m.connect(mi).connect(c.frequency);
    c.connect(amp); c.start(t); m.start(t); c.stop(end + 0.02); m.stop(end + 0.02);
  }

  function playEP(voicing, t, energy) {
    const end = t + 2.1;
    const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 900 + energy * 1080, Q: 0.7 });
    const env = new GainNode(ctx, { gain: 0 });
    env.gain.setValueAtTime(0, t).linearRampToValueAtTime(0.05, t + 0.014).exponentialRampToValueAtTime(0.022, t + 0.44).exponentialRampToValueAtTime(0.0001, end);
    lp.connect(env).connect(epBus);
    for (const midi of voicing) {
      const f = hz(midi);
      const car = new OscillatorNode(ctx, { type: 'sine', frequency: f });
      const tine = new OscillatorNode(ctx, { type: 'sine', frequency: f * 3 });
      const tg = new GainNode(ctx, { gain: 0 });
      tg.gain.setValueAtTime(f * 0.22, t).exponentialRampToValueAtTime(0.01, t + 0.22);
      tine.connect(tg).connect(car.frequency);
      const warm = new OscillatorNode(ctx, { type: 'triangle', frequency: f, detune: 3 });
      const wg = new GainNode(ctx, { gain: 0.34 });
      car.connect(lp); warm.connect(wg).connect(lp);
      car.start(t); tine.start(t); warm.start(t);
      car.stop(end + 0.02); tine.stop(end + 0.02); warm.stop(end + 0.02);
    }
  }

  let leadVoice = null;
  function startLead(t) {
    const ladder = makeLadderLP(ctx, 880, 1.4, 1.5);
    const amp = new GainNode(ctx, { gain: 0 });
    ladder.output.connect(amp).connect(leadBus);
    const vib = new GainNode(ctx, { gain: 0 });
    const vibLfo = new OscillatorNode(ctx, { type: 'sine', frequency: 5.1 });
    vibLfo.connect(vib); vibLfo.start(t);
    const triL = new OscillatorNode(ctx, { type: 'triangle', detune: -6 });
    const triR = new OscillatorNode(ctx, { type: 'triangle', detune: 6 });
    const saw = new OscillatorNode(ctx, { type: 'sawtooth', detune: 0 });
    const sawG = new GainNode(ctx, { gain: 0.42 });
    const sub = new OscillatorNode(ctx, { type: 'sine' });
    const subG = new GainNode(ctx, { gain: 0.28 });
    triL.connect(ladder.input); triR.connect(ladder.input);
    saw.connect(sawG).connect(ladder.input); sub.connect(subG).connect(ladder.input);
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
    leadVoice.freq = f; leadVoice.lastLevel = level; leadVoice.lastEnd = t + dur;
  }

  function playBass(note, t, energy) {
    const dur = note.length * beatSeconds;
    const end = t + dur + 0.08;
    const f = hz(note.pitch);
    const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 320 + energy * 300, Q: 1.0 });
    const env = new GainNode(ctx, { gain: 0 });
    env.gain.setValueAtTime(0, t).linearRampToValueAtTime(0.24 * note.velocity, t + 0.01).exponentialRampToValueAtTime(0.0001, end);
    lp.connect(env).connect(bassBus);
    const sub = new OscillatorNode(ctx, { type: 'sine', frequency: f });
    const tri = new OscillatorNode(ctx, { type: 'triangle', frequency: f * 2 });
    const tg = new GainNode(ctx, { gain: 0.32 });
    sub.connect(env); tri.connect(tg).connect(lp);
    sub.start(t); tri.start(t); sub.stop(end + 0.02); tri.stop(end + 0.02);
  }

  function playKick(t) {
    const g = new GainNode(ctx, { gain: 0 });
    g.gain.setValueAtTime(0, t).linearRampToValueAtTime(0.55, t + 0.003).exponentialRampToValueAtTime(0.0001, t + 0.34);
    g.connect(drumBus);
    const o = new OscillatorNode(ctx, { type: 'sine', frequency: 148 });
    o.frequency.setValueAtTime(148, t).exponentialRampToValueAtTime(50, t + 0.036).exponentialRampToValueAtTime(38, t + 0.25);
    o.connect(g); o.start(t); o.stop(t + 0.36);
    pumpBus(ducked, t, 0.52, 0.012, 0.22);
  }

  function playTaiko(t) {
    const end = t + 0.85;
    const g = new GainNode(ctx, { gain: 0 });
    g.gain.setValueAtTime(0, t).linearRampToValueAtTime(0.36, t + 0.01).exponentialRampToValueAtTime(0.0001, end);
    g.connect(drumBus);
    const o = new OscillatorNode(ctx, { type: 'sine', frequency: 108 });
    o.frequency.setValueAtTime(108, t).exponentialRampToValueAtTime(34, t + 0.16);
    o.connect(g); o.start(t); o.stop(end + 0.03);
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
    for (const s of bar.epSteps) playEP(bar.voicing, t + s * stepSeconds, bar.energy);
    for (const n of bar.bass) playBass(n, t + n.step * stepSeconds, bar.energy);
    bar.arp.forEach((n, s) => { if (n) playGlass(n, t + s * stepSeconds, s); });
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
    shimmer.stop(t);
  }

  return { console, playBar, dispose };
}
