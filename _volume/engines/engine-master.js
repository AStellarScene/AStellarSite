// ASTELLAR MASTER ENGINE — Unified generative soundtrack distilled from all
// 14 audition passes. Fresh seed, key, tempo, and ensemble balance on every
// start so no two refreshes sound the same. Zero noise beds/sweeps, zero
// resonant Moog whine; pure voice-led harmony, bowed brass, warm EP, FM
// glass cells, felt piano, warm felt-bell counter-lines, Reese/octave sub,
// tight 4/4 drums, taiko drops, and dark hall + subtle shimmer space.

import {
  hz, mulberry32, createNoiseBuffers, makeMasterConsole, makeLadderLP,
  makeJunoChorus, makeTapeDelay, makeDarkReverb, makeShimmerReturn,
  voiceLead, pumpBus
} from './dsp.js';

export const meta = {
  id: 'astellar-master',
  code: 'ENG-00',
  name: 'ASTELLAR MASTER',
  subtitle: 'Unified On-The-Fly Engine · Fresh Key/Tempo/Ensemble Per Start',
  bpm: 118,
  key: 'Adaptive Minor / Dorian',
  defaultSeed: 0x44AFC0E6,
  description: 'Synthesizes all 14 passes into one living engine: chooses a fresh key, tempo (112–124 BPM), and mood balance (cinema / balanced / groove) per session, then composes voice-led 16-bar macro arcs with brass swells, Rhodes EP, FM glass, felt piano, and warm felt-bell lines.'
};

// Curated key centers (root pitch class 0..11) and matching tempo/ensemble presets
const KEY_POOL = [
  { name: 'D Minor',  tonic: 2,  bassBase: 26, leadBase: 50 },
  { name: 'E Minor',  tonic: 4,  bassBase: 28, leadBase: 52 },
  { name: 'F Minor',  tonic: 5,  bassBase: 29, leadBase: 53 },
  { name: 'F# Minor', tonic: 6,  bassBase: 30, leadBase: 54 },
  { name: 'C Minor',  tonic: 0,  bassBase: 36, leadBase: 48 },
  { name: 'A Minor',  tonic: 9,  bassBase: 33, leadBase: 57 }
];

const MOODS = [
  { id: 'cinema',   bpmRange: [110, 116], brass: 0.80, ep: 0.58, glass: 0.68, felt: 0.92, bell: 0.82, drums: 0.84, revSec: 5.2 },
  { id: 'balanced', bpmRange: [116, 121], brass: 0.66, ep: 0.78, glass: 0.84, felt: 0.86, bell: 0.88, drums: 0.90, revSec: 4.5 },
  { id: 'groove',   bpmRange: [120, 124], brass: 0.50, ep: 0.86, glass: 0.88, felt: 0.72, bell: 0.90, drums: 0.94, revSec: 3.9 }
];

// Scale degree offsets in semitones relative to tonic (Dorian/minor hybrid)
const DORIAN = [0, 2, 3, 5, 7, 9, 10, 12, 14, 15, 17, 19];

// Chord quality definitions relative to tonic (pc offsets + intervals)
const CHORD_DEFS = {
  i9:    { off: 0,  ints: [0, 3, 7, 10, 14], label: 'm9' },
  iv9:   { off: 5,  ints: [0, 3, 7, 10, 14], label: 'm9' },
  v7:    { off: 7,  ints: [0, 3, 7, 10, 14], label: 'm7' },
  V7b9:  { off: 7,  ints: [0, 4, 10, 1, 7],  label: '7(b9)' },
  VI9:   { off: 8,  ints: [0, 4, 7, 11, 14], label: 'maj9' },
  VII6:  { off: 10, ints: [0, 4, 7, 9, 14],  label: '6/9' },
  III9:  { off: 3,  ints: [0, 4, 7, 11, 14], label: 'maj9' },
  IV9:   { off: 5,  ints: [0, 4, 7, 11, 14], label: 'maj9' }, // Dorian lift
  ii9:   { off: 2,  ints: [0, 3, 7, 10, 14], label: 'm9' }
};

const NOTE_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

const MINOR_PROGS = [
  ['i9', 'VI9', 'iv9', 'V7b9'],
  ['i9', 'VII6', 'VI9', 'V7b9'],
  ['i9', 'i9', 'VI9', 'V7b9'],
  ['i9', 'iv9', 'VI9', 'v7'],
  ['i9', 'IV9', 'VII6', 'V7b9'],
  ['VI9', 'iv9', 'i9', 'V7b9']
];

const LIFT_PROGS = [
  ['III9', 'VII6', 'i9', 'IV9'],
  ['III9', 'IV9', 'VI9', 'VII6'],
  ['VI9', 'VII6', 'III9', 'iv9']
];

const HOOKS = [
  [[0, 1.5, 4], [1.5, 1.5, 3], [3, 1, 2], [4, 2, 4], [6, 2, 6]],
  [[0, 2, 4], [2, 1, 5], [3, 1, 4], [4, 2, 3], [6, 2, 2]],
  [[0, 1.5, 7], [1.5, 1.5, 6], [3, 1, 4], [4, 1.5, 5], [5.5, 2.5, 4]],
  [[0, 2, 2], [2, 1, 4], [3, 1, 6], [4, 3, 5], [7, 1, 4]]
];

function euclidean(k, n = 16, rot = 0) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const idx = (i + rot) % n;
    out.push(Math.floor((idx * k) / n) !== Math.floor(((idx - 1) * k) / n));
  }
  return out;
}

export function chooseSessionProfile(seed, avoidKey = -1) {
  const rand = mulberry32(seed);
  let keyIdx = Math.floor(rand() * KEY_POOL.length);
  if (keyIdx === avoidKey) keyIdx = (keyIdx + 1) % KEY_POOL.length;
  const key = KEY_POOL[keyIdx];
  const mood = MOODS[Math.floor(rand() * MOODS.length)];
  const bpm = Math.round(mood.bpmRange[0] + rand() * (mood.bpmRange[1] - mood.bpmRange[0]));
  return { keyIdx, key, mood, bpm };
}

export function createScore(seed = meta.defaultSeed, profileOverride) {
  const rand = mulberry32(seed);
  const pick = arr => arr[Math.floor(rand() * arr.length)];
  const profile = profileOverride || chooseSessionProfile(seed);
  const { key, mood } = profile;

  const buildChord = sym => {
    const def = CHORD_DEFS[sym];
    const rootPc = (key.tonic + def.off) % 12;
    const pcs = def.ints.map(i => (rootPc + i) % 12);
    let bassRoot = key.bassBase + def.off;
    while (bassRoot > 38) bassRoot -= 12;
    while (bassRoot < 26) bassRoot += 12;
    const anchors = def.ints.slice(0, 4).map(i => (def.off + i) % 12);
    return { sym, rootPc, pcs, root: bassRoot, fifth: bassRoot + 7, anchors, label: `${NOTE_NAMES[rootPc]}${def.label}` };
  };

  let barIndex = 0;
  let cycle = 0;
  let prevVoicing = null;
  let prog = pick(MINOR_PROGS);
  let hook = pick(HOOKS);
  let ostinato = [0, 4, 6, 3, 7, 5];
  let polyCursor = 0;
  const useEuclidean = mood.id === 'cinema' || rand() < 0.38;

  const phases = mood.id === 'cinema'
    ? ['void', 'approach', 'lift-maj', 'monolith']
    : mood.id === 'groove'
    ? ['intro', 'lift', 'halo-maj', 'drop']
    : ['orbit', 'gather', 'lift-maj', 'cathedral'];

  function mutateOstinato() {
    const s = Math.floor(rand() * ostinato.length);
    ostinato = ostinato.map((v, i) =>
      i === s ? Math.max(1, Math.min(DORIAN.length - 2, v + pick([-2, -1, 1, 2]))) : v
    );
    if (s === 0) ostinato[0] = pick([0, 2, 4]);
  }

  function next() {
    const slot = barIndex % 4;
    if (slot === 0 && barIndex > 0) {
      cycle++;
      mutateOstinato();
      const phaseNext = phases[cycle % phases.length];
      if (phaseNext.includes('maj')) prog = pick(LIFT_PROGS);
      else if (cycle % 2 === 0) prog = pick(MINOR_PROGS);
      if (cycle % 4 === 0) hook = pick(HOOKS);
    }
    barIndex++;

    const phase = phases[cycle % phases.length];
    const isPeak = phase === 'monolith' || phase === 'drop' || phase === 'cathedral';
    const isLiftMaj = phase.includes('maj');
    const isCalm = phase === 'void' || phase === 'orbit' || phase === 'intro';
    const energy = isPeak ? 0.92 : isLiftMaj ? 0.84 : isCalm ? 0.38 : 0.64;
    const isTurn = slot === 3;

    const chord = buildChord(prog[slot]);
    const voicing = voiceLead(prevVoicing, chord.pcs, 43, 67);
    prevVoicing = voicing;

    // FM glass cell: either Euclidean rotating pings or 6-note phasing ostinato
    let arp;
    if (useEuclidean) {
      const k = isCalm ? 5 : isPeak ? 9 : 7;
      const mask = euclidean(k, 16, barIndex % 16);
      arp = mask.map((on, s) => {
        if (!on) return null;
        const semi = chord.anchors[(s + barIndex) % chord.anchors.length];
        return {
          pitch: key.leadBase + semi + (s % 5 === 0 ? 12 : 0),
          velocity: (0.42 + 0.3 * energy) * (s % 4 === 0 ? 1.12 : 0.92),
          timbre: s % 4 === 0 ? 1.35 : 0.9
        };
      });
    } else {
      const activeSteps = isCalm
        ? [0, 3, 6, 10, 12]
        : [0, 2, 3, 5, 6, 8, 9, 11, 12, 14, 15];
      arp = Array.from({ length: 16 }, (_, s) => {
        if (!activeSteps.includes(s)) return null;
        const cellIdx = polyCursor++ % ostinato.length;
        let semi = DORIAN[ostinato[cellIdx]];
        if (s === 0) semi = chord.anchors[cycle % chord.anchors.length];
        const accent = cellIdx === 0 || cellIdx === 3;
        return {
          pitch: key.leadBase + semi,
          velocity: (accent ? 0.72 : 0.46) * (0.68 + 0.32 * energy),
          timbre: accent ? 1.32 : 0.85
        };
      });
    }

    // Bass: deep Reese pedal on calm, octave rolling drive on gather/peak
    const bass = [];
    if (isCalm) {
      bass.push({ step: 0, pitch: chord.root, length: 3.1, velocity: 0.88, reese: true });
      if (slot >= 2) bass.push({ step: 10, pitch: chord.fifth, length: 1.1, velocity: 0.68, reese: false });
    } else {
      for (const step of [0, 2, 4, 6, 8, 10, 12, 14]) {
        const up = step % 4 === 2;
        bass.push({
          step,
          pitch: up ? chord.root + 12 : (step === 14 && isTurn ? chord.fifth : chord.root),
          length: mood.id === 'cinema' ? 0.56 : 0.42,
          velocity: up ? 0.72 : 0.95,
          reese: !up && (step === 0 || step === 8)
        });
      }
    }

    // Warm Rhodes/FM EP comping
    const epSteps = isCalm ? [0] : isPeak ? [0, 6, 12] : [0, 6];

    // Felt-piano call & answer echoes (especially in calm & gather bars)
    const felt = [];
    if (isCalm || (!isPeak && slot % 2 === 0)) {
      if (slot % 2 === 0) {
        felt.push({ beat: 1, pitch: key.leadBase + chord.anchors[0], length: 2.2, velocity: 0.74 });
        felt.push({ beat: 3.5, pitch: key.leadBase + chord.anchors[2 % chord.anchors.length], length: 1.5, velocity: 0.64 });
      } else {
        felt.push({ beat: 1.5, pitch: key.leadBase + chord.anchors[1 % chord.anchors.length], length: 2.2, velocity: 0.7 });
      }
    }

    // Warm felt-bell singing hook on lift/major/peak (never Moog/saw)
    const lead = [];
    if (isPeak || isLiftMaj || (!isCalm && slot >= 2)) {
      const half = slot % 2;
      hook.forEach(([gb, dur, degIdx], idx) => {
        if (Math.floor(gb / 4) !== half) return;
        const beat = (gb % 4) + 1;
        const semi = idx === 0
          ? chord.anchors[slot % chord.anchors.length]
          : DORIAN[Math.min(10, degIdx + (isPeak ? 1 : 0))];
        lead.push({
          beat,
          pitch: key.leadBase + Math.min(13, semi),
          length: Math.min(dur, 5 - beat),
          velocity: (isPeak ? 0.84 : 0.74) + rand() * 0.06
        });
      });
    }

    // Drums: mood-aware 4/4 + cavernous taiko turn impacts
    const drums = Array.from({ length: 16 }, (_, s) => ({
      kick: isCalm
        ? (mood.id === 'groove' ? (s === 0 || s === 8) : (s === 0 && (slot % 2 === 0 || mood.id !== 'cinema')))
        : (s % 4 === 0),
      taiko: (slot === 0 && (isPeak || isLiftMaj || isCalm) && s === 0) || (isPeak && isTurn && s === 12),
      hat: !isCalm && (s % 4 === 2 || (isPeak && s % 2 === 1 && rand() < 0.35)),
      openHat: isPeak && mood.id !== 'cinema' && s === 14,
      clap: (isPeak || isLiftMaj || (!isCalm && mood.id !== 'cinema')) && (s === 4 || s === 12),
      shaker: isPeak && s % 2 === 1
    }));

    return {
      index: barIndex,
      chord: chord.label,
      voicing,
      epSteps,
      bass,
      arp,
      felt,
      drums,
      lead,
      phase,
      mood: mood.id,
      key: key.name,
      bpm: profile.bpm,
      energy,
      movement: Math.min(1, arp.filter(Boolean).length / 12 * 0.55 + (lead.length ? 0.38 : 0.08) + (felt.length ? 0.1 : 0))
    };
  }

  return { next, profile };
}

export function createSynth(ctx, { beatSeconds, stepSeconds, barSeconds }, profile) {
  const mood = profile?.mood || MOODS[1];
  const console = makeMasterConsole(ctx, { shelfHz: 5100, shelfDb: -1.8, gainLevel: 0.79 });
  const noises = createNoiseBuffers(ctx);
  const chorus = makeJunoChorus(ctx, 0.38);
  const delay = makeTapeDelay(ctx, {
    leftTime: stepSeconds * 3,
    rightTime: stepSeconds * 6,
    feedback: 0.41,
    lowcut: 240,
    highcut: 2600,
    wet: 0.27
  });
  const reverb = makeDarkReverb(ctx, mood.revSec, 2650, 160);
  const shimmer = makeShimmerReturn(ctx, 0.15);

  const ducked = new GainNode(ctx, { gain: 1 });
  const drumBus = new GainNode(ctx, { gain: mood.drums });
  const brassBus = new GainNode(ctx, { gain: mood.brass });
  const epBus = new GainNode(ctx, { gain: mood.ep });
  const pluckBus = new GainNode(ctx, { gain: mood.glass });
  const feltBus = new GainNode(ctx, { gain: mood.felt });
  const bassBus = new GainNode(ctx, { gain: 0.92 });
  const bellBus = new GainNode(ctx, { gain: mood.bell });

  ducked.connect(console.input);
  drumBus.connect(console.input);
  chorus.output.connect(ducked);
  delay.output.connect(ducked);
  reverb.output.connect(console.input);
  reverb.output.connect(shimmer.input);
  shimmer.output.connect(console.input);

  brassBus.connect(ducked);
  brassBus.connect(new GainNode(ctx, { gain: 0.72 })).connect(reverb.input);
  epBus.connect(chorus.input);
  epBus.connect(new GainNode(ctx, { gain: 0.38 })).connect(reverb.input);
  pluckBus.connect(ducked);
  pluckBus.connect(new GainNode(ctx, { gain: 0.64 })).connect(delay.input);
  pluckBus.connect(new GainNode(ctx, { gain: 0.32 })).connect(reverb.input);
  feltBus.connect(console.input);
  feltBus.connect(new GainNode(ctx, { gain: 0.7 })).connect(delay.input);
  feltBus.connect(new GainNode(ctx, { gain: 0.54 })).connect(reverb.input);
  bellBus.connect(chorus.input);
  bellBus.connect(new GainNode(ctx, { gain: 0.52 })).connect(delay.input);
  bellBus.connect(new GainNode(ctx, { gain: 0.44 })).connect(reverb.input);
  bassBus.connect(ducked);
  drumBus.connect(new GainNode(ctx, { gain: 0.16 })).connect(reverb.input);

  function playBrass(voicing, t, energy) {
    const end = t + barSeconds + 2.2;
    const ladder = makeLadderLP(ctx, 290, 0.95, 1.7);
    const peak = 380 + energy * 1200;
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
    const end = t + 2.1;
    const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 880 + energy * 1020, Q: 0.7 });
    const env = new GainNode(ctx, { gain: 0 });
    env.gain.setValueAtTime(0, t).linearRampToValueAtTime(0.044, t + 0.014).exponentialRampToValueAtTime(0.02, t + 0.43).exponentialRampToValueAtTime(0.0001, end);
    lp.connect(env).connect(epBus);
    for (const midi of voicing) {
      const f = hz(midi);
      const car = new OscillatorNode(ctx, { type: 'sine', frequency: f });
      const tine = new OscillatorNode(ctx, { type: 'sine', frequency: f * 3 });
      const tg = new GainNode(ctx, { gain: 0 });
      tg.gain.setValueAtTime(f * 0.2, t).exponentialRampToValueAtTime(0.01, t + 0.2);
      tine.connect(tg).connect(car.frequency);
      const warm = new OscillatorNode(ctx, { type: 'triangle', frequency: f, detune: 3 });
      const wg = new GainNode(ctx, { gain: 0.3 });
      car.connect(lp); warm.connect(wg).connect(lp);
      car.start(t); tine.start(t); warm.start(t);
      car.stop(end + 0.02); tine.stop(end + 0.02); warm.stop(end + 0.02);
    }
  }

  function playGlass(note, t, step) {
    const f = hz(note.pitch);
    const end = t + stepSeconds * 2.05 + 0.14;
    const amp = new GainNode(ctx, { gain: 0 });
    const peak = 0.11 * note.velocity;
    amp.gain.setValueAtTime(0, t).linearRampToValueAtTime(peak, t + 0.004).exponentialRampToValueAtTime(peak * 0.18, t + 0.13).exponentialRampToValueAtTime(0.0001, end);
    amp.connect(new StereoPannerNode(ctx, { pan: Math.sin(step * 1.3) * 0.5 })).connect(pluckBus);
    const c = new OscillatorNode(ctx, { type: 'sine', frequency: f });
    const m = new OscillatorNode(ctx, { type: 'sine', frequency: f * 2 });
    const mi = new GainNode(ctx, { gain: 0 });
    mi.gain.setValueAtTime(f * 1.5 * note.timbre, t).exponentialRampToValueAtTime(f * 0.08, t + 0.08).linearRampToValueAtTime(0, end);
    m.connect(mi).connect(c.frequency);
    c.connect(amp); c.start(t); m.start(t); c.stop(end + 0.02); m.stop(end + 0.02);
  }

  function playFelt(note, t) {
    const f = hz(note.pitch);
    const end = t + 2.7;
    const env = new GainNode(ctx, { gain: 0 });
    env.gain.setValueAtTime(0, t).linearRampToValueAtTime(0.13 * note.velocity, t + 0.008).exponentialRampToValueAtTime(0.026, t + 0.45).exponentialRampToValueAtTime(0.0001, end);
    const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 1100, Q: 0.65 });
    lp.frequency.setValueAtTime(1550, t).exponentialRampToValueAtTime(420, t + 0.85);
    lp.connect(env).connect(feltBus);
    const tri = new OscillatorNode(ctx, { type: 'triangle', frequency: f });
    const ov = new OscillatorNode(ctx, { type: 'sine', frequency: f * 2.002 });
    const og = new GainNode(ctx, { gain: 0.2 });
    tri.connect(lp); ov.connect(og).connect(lp);
    tri.start(t); ov.start(t); tri.stop(end + 0.03); ov.stop(end + 0.03);
  }

  function playBellLead(note, t, energy) {
    const dur = note.length * beatSeconds;
    const f = hz(note.pitch);
    const end = t + dur + 1.35;
    const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 920 + energy * 720, Q: 0.65 });
    lp.frequency.setValueAtTime(1350 + energy * 750, t).exponentialRampToValueAtTime(410, end);
    const amp = new GainNode(ctx, { gain: 0 });
    const peak = 0.14 * note.velocity;
    amp.gain.setValueAtTime(0, t).linearRampToValueAtTime(peak, t + 0.018).exponentialRampToValueAtTime(peak * 0.34, t + dur * 0.72).exponentialRampToValueAtTime(0.0001, end);
    lp.connect(amp).connect(bellBus);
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
    amp.gain.setValueAtTime(0, t).linearRampToValueAtTime(0.24 * note.velocity, t + 0.015).exponentialRampToValueAtTime(0.0001, end);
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
    for (const n of bar.felt) playFelt(n, t + (n.beat - 1) * beatSeconds);
    for (const n of bar.lead) playBellLead(n, t + (n.beat - 1) * beatSeconds, bar.energy);
    bar.drums.forEach((d, s) => {
      const st = t + s * stepSeconds;
      if (d.kick) playKick(st);
      if (d.taiko) playTaiko(st);
      if (d.hat) playPerc(st, 7400, 0.048, 0.068, 'highpass');
      if (d.openHat) playPerc(st, 6400, 0.25, 0.075, 'highpass');
      if (d.shaker) playPerc(st, 5600, 0.032, 0.034, 'bandpass');
      if (d.clap) playPerc(st, 1450, 0.16, 0.14, 'bandpass');
    });
  }

  function dispose(t) {
    chorus.stop(t);
    delay.stop(t);
    shimmer.stop(t);
  }

  return { console, playBar, dispose };
}
