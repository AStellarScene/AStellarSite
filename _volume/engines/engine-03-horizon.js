// ENGINE 03 — EVENT HORIZON (104 BPM · D Minor / Harmonic Minor)
// Blade Runner 2049 × Hans Zimmer × Trent Reznor. Colossal bowed brass swells,
// resonant pulsing sub-drones, sparse low piano/harp echoes, and deep distant
// taiko impacts.

import {
  hz, mulberry32, createNoiseBuffers, makeMasterConsole, makeLadderLP,
  makeTapeDelay, makeDarkReverb, makeSaturator
} from './dsp.js';

export const meta = {
  id: 'event-horizon',
  code: 'ENG-03',
  name: 'EVENT HORIZON',
  subtitle: 'Bowed Brass Swells · Sub Pulse Drone · Distant Taiko & Echo Keys',
  bpm: 104,
  key: 'D Minor / Harmonic',
  defaultSeed: 0x45564E54,
  description: 'A vast sci-fi score engine: slow detuned brass chords bloom out of darkness, grounded by a deep 8th-note pulsing sub and haunting low felt-piano motifs.'
};

const CHORDS = {
  Dm:    { root: 26, fifth: 33, voicing: [38, 45, 50, 53, 57, 64], tones: [50, 53, 57, 62, 64], label: 'Dm(add9)' },
  Bbmaj7:{ root: 34, fifth: 29, voicing: [46, 53, 57, 62, 65],     tones: [46, 50, 53, 57, 62], label: 'Bbmaj7' },
  Gm9:   { root: 31, fifth: 38, voicing: [43, 50, 53, 58, 62],     tones: [46, 50, 55, 57, 58], label: 'Gm9' },
  A7b9:  { root: 33, fifth: 40, voicing: [45, 49, 55, 58, 61],     tones: [49, 52, 55, 58, 61], label: 'A7(b9)' },
  C6:    { root: 36, fifth: 31, voicing: [48, 52, 55, 57, 62],     tones: [48, 52, 55, 57, 62], label: 'C6/9' }
};

const PROGRESSIONS = [
  ['Dm', 'Dm', 'Bbmaj7', 'A7b9'],
  ['Dm', 'Gm9', 'Bbmaj7', 'A7b9'],
  ['Dm', 'C6', 'Bbmaj7', 'Gm9'],
  ['Dm', 'Bbmaj7', 'Gm9', 'A7b9']
];

const PHASES = ['void', 'approach', 'monolith', 'drift'];

export function createScore(seed = meta.defaultSeed) {
  const rand = mulberry32(seed);
  const pick = arr => arr[Math.floor(rand() * arr.length)];

  let barIndex = 0;
  let cycle = 0;
  let prog = PROGRESSIONS[0];
  let motifBeats = [0, 3, 6]; // sparse 2-bar felt-piano echo motif

  function next() {
    const slot = barIndex % 4;
    if (slot === 0) {
      if (cycle % 2 === 0) prog = pick(PROGRESSIONS);
      if (cycle > 0 && cycle % 2 === 1) motifBeats = pick([[0, 3, 6], [0, 2.5, 5], [1, 4, 6.5], [0, 4, 7]]);
      cycle++;
    }
    barIndex++;

    const phase = PHASES[(cycle - 1) % PHASES.length];
    const energy = { void: 0.34, approach: 0.58, monolith: 0.88, drift: 0.45 }[phase];
    const chord = CHORDS[prog[slot]];

    // Pulsing analog sub-bass (8ths in approach/monolith, sustained pedal in void/drift)
    const bass = [];
    if (phase === 'void' || phase === 'drift') {
      bass.push({ step: 0, pitch: chord.root, length: 3.8, velocity: 0.86, pulse: false });
    } else {
      const steps = phase === 'monolith' ? [0, 2, 4, 6, 8, 10, 12, 14] : [0, 4, 8, 12];
      for (const s of steps) {
        bass.push({
          step: s,
          pitch: s === 14 && slot === 3 ? chord.fifth : chord.root,
          length: phase === 'monolith' ? 0.38 : 0.72,
          velocity: s % 4 === 0 ? 0.92 : 0.68,
          pulse: true
        });
      }
    }

    // Haunting low felt-piano/harp echo motif
    const lead = [];
    if (phase !== 'void' || slot >= 2) {
      motifBeats.forEach((gb, i) => {
        if (Math.floor(gb / 4) !== (slot % 2)) return;
        const beat = (gb % 4) + 1;
        const pitch = chord.tones[(i + cycle) % chord.tones.length];
        lead.push({ beat, pitch, length: 2.0, velocity: 0.68 + (i === 0 ? 0.14 : 0) });
      });
    }

    // Distant taiko/sub impacts (never a generic hi-hat club beat)
    const drums = Array.from({ length: 16 }, (_, s) => ({
      kick: phase === 'monolith'
        ? (s === 0 || s === 6 || s === 8 || (slot === 3 && s === 14))
        : (phase === 'approach' ? (s === 0 || s === 8) : (s === 0 && slot % 2 === 0)),
      tom: phase === 'monolith' && (s === 12 || (slot === 3 && s === 15)),
      shimmer: phase !== 'void' && s === 0 && slot === 0
    }));

    return {
      index: barIndex,
      chord: chord.label,
      voicing: chord.voicing,
      bass,
      arp: Array(16).fill(null),
      drums,
      lead,
      phase,
      energy,
      movement: Math.min(1, energy * 0.7 + (lead.length ? 0.25 : 0.05))
    };
  }

  return { next };
}

export function createSynth(ctx, { beatSeconds, stepSeconds, barSeconds }) {
  const console = makeMasterConsole(ctx, { shelfHz: 4600, shelfDb: -2.0, gainLevel: 0.82 });
  const noises = createNoiseBuffers(ctx);
  const reverb = makeDarkReverb(ctx, 5.4, 2400, 140);
  const delay = makeTapeDelay(ctx, {
    leftTime: beatSeconds * 1.5, // dotted-quarter echo cavern
    rightTime: beatSeconds * 1.0,
    feedback: 0.46,
    lowcut: 200,
    highcut: 1850,
    wet: 0.34
  });

  const brassBus = new GainNode(ctx, { gain: 0.78 });
  const subBus = new GainNode(ctx, { gain: 0.9 });
  const keysBus = new GainNode(ctx, { gain: 0.92 });
  const drumBus = new GainNode(ctx, { gain: 0.9 });

  brassBus.connect(console.input);
  brassBus.connect(new GainNode(ctx, { gain: 0.72 })).connect(reverb.input);
  subBus.connect(console.input);
  keysBus.connect(console.input);
  keysBus.connect(new GainNode(ctx, { gain: 0.78 })).connect(delay.input);
  keysBus.connect(new GainNode(ctx, { gain: 0.58 })).connect(reverb.input);
  drumBus.connect(console.input);
  drumBus.connect(new GainNode(ctx, { gain: 0.52 })).connect(reverb.input);

  delay.output.connect(console.input);
  reverb.output.connect(console.input);

  // Colossal CS-80 / Hans Zimmer bowed brass swell
  function playBrassSwell(voicing, t, energy) {
    const end = t + barSeconds + 2.4;
    const ladder = makeLadderLP(ctx, 320, 1.0, 1.85);
    const peakCut = 420 + energy * 1450;
    ladder.stage1.frequency.setValueAtTime(220, t)
      .exponentialRampToValueAtTime(peakCut, t + barSeconds * 0.62)
      .exponentialRampToValueAtTime(280, end);
    ladder.stage2.frequency.setValueAtTime(220, t)
      .exponentialRampToValueAtTime(peakCut, t + barSeconds * 0.62)
      .exponentialRampToValueAtTime(280, end);

    const env = new GainNode(ctx, { gain: 0 });
    const ampPeak = 0.042 + energy * 0.028;
    env.gain.setValueAtTime(0, t)
      .linearRampToValueAtTime(ampPeak, t + barSeconds * 0.42)
      .setValueAtTime(ampPeak * 0.85, t + barSeconds * 0.9)
      .linearRampToValueAtTime(0, end);

    ladder.output.connect(env).connect(brassBus);

    voicing.forEach((midi, i) => {
      const f = hz(midi);
      const pan = new StereoPannerNode(ctx, { pan: ((i / (voicing.length - 1)) * 2 - 1) * 0.72 });
      pan.connect(ladder.input);
      for (const det of [-9, 0, 9]) {
        const saw = new OscillatorNode(ctx, { type: 'sawtooth', frequency: f, detune: det });
        saw.connect(pan);
        saw.start(t);
        saw.stop(end + 0.05);
      }
    });
  }

  // Deep pulsing analog sub drone with subtle warm harmonic growl
  function playSub(note, t, energy) {
    const dur = note.length * beatSeconds;
    const end = t + dur + 0.2;
    const f = hz(note.pitch);
    const env = new GainNode(ctx, { gain: 0 });
    const peak = 0.26 * note.velocity;
    env.gain.setValueAtTime(0, t)
      .linearRampToValueAtTime(peak, t + (note.pulse ? 0.018 : 0.25))
      .exponentialRampToValueAtTime(0.0001, end);

    const sat = makeSaturator(ctx, 1.7 + energy * 0.7, 0.08);
    const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 190 + energy * 220, Q: 0.9 });
    sat.connect(lp).connect(env).connect(subBus);

    const sub = new OscillatorNode(ctx, { type: 'sine', frequency: f });
    const saw = new OscillatorNode(ctx, { type: 'sawtooth', frequency: f * 2, detune: -4 });
    const sawG = new GainNode(ctx, { gain: 0.24 });
    sub.connect(sat);
    saw.connect(sawG).connect(sat);
    sub.start(t);
    saw.start(t);
    sub.stop(end + 0.03);
    saw.stop(end + 0.03);
  }

  // Warm dark felt-piano / muted harp echo voice
  function playFeltKey(note, t) {
    const f = hz(note.pitch);
    const end = t + 2.8;
    const env = new GainNode(ctx, { gain: 0 });
    const peak = 0.14 * note.velocity;
    env.gain.setValueAtTime(0, t)
      .linearRampToValueAtTime(peak, t + 0.008)
      .exponentialRampToValueAtTime(peak * 0.24, t + 0.45)
      .exponentialRampToValueAtTime(0.0001, end);

    const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 1100, Q: 0.65 });
    lp.frequency.setValueAtTime(1650, t).exponentialRampToValueAtTime(420, t + 0.9);
    lp.connect(env).connect(keysBus);

    // Hammer thump
    const hammer = new AudioBufferSourceNode(ctx, { buffer: noises.pink });
    const hlp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 480, Q: 0.8 });
    const hg = new GainNode(ctx, { gain: 0 });
    hg.gain.setValueAtTime(0.08, t).exponentialRampToValueAtTime(0.0001, t + 0.035);
    hammer.connect(hlp).connect(hg).connect(env);
    hammer.start(t, 0.12, 0.05);

    const fundamental = new OscillatorNode(ctx, { type: 'triangle', frequency: f });
    const overtone = new OscillatorNode(ctx, { type: 'sine', frequency: f * 2.002 });
    const og = new GainNode(ctx, { gain: 0.22 });
    const det = new OscillatorNode(ctx, { type: 'sine', frequency: f, detune: 3.5 });
    const dg = new GainNode(ctx, { gain: 0.45 });

    fundamental.connect(lp);
    overtone.connect(og).connect(lp);
    det.connect(dg).connect(lp);
    fundamental.start(t);
    overtone.start(t);
    det.start(t);
    fundamental.stop(end + 0.03);
    overtone.stop(end + 0.03);
    det.stop(end + 0.03);
  }

  // Deep cavernous taiko / cinema impact
  function playTaiko(t, pitchStart = 112, pitchEnd = 36, level = 0.56) {
    const end = t + 0.85;
    const g = new GainNode(ctx, { gain: 0 });
    g.gain.setValueAtTime(0, t)
      .linearRampToValueAtTime(level, t + 0.01)
      .exponentialRampToValueAtTime(0.0001, end);
    g.connect(drumBus);

    const o = new OscillatorNode(ctx, { type: 'sine', frequency: pitchStart });
    o.frequency.setValueAtTime(pitchStart, t).exponentialRampToValueAtTime(pitchEnd, t + 0.16);
    o.connect(g);
    o.start(t);
    o.stop(end + 0.03);

    const skin = new AudioBufferSourceNode(ctx, { buffer: noises.pink });
    const bp = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 240, Q: 0.9 });
    const sg = new GainNode(ctx, { gain: 0 });
    sg.gain.setValueAtTime(level * 0.45, t).exponentialRampToValueAtTime(0.0001, t + 0.26);
    skin.connect(bp).connect(sg).connect(drumBus);
    skin.start(t, 0.22, 0.3);
  }

  function playBar(bar, t) {
    playBrassSwell(bar.voicing, t, bar.energy);
    for (const n of bar.bass) playSub(n, t + n.step * stepSeconds, bar.energy);
    for (const n of bar.lead) playFeltKey(n, t + (n.beat - 1) * beatSeconds);
    bar.drums.forEach((d, s) => {
      const st = t + s * stepSeconds;
      if (d.kick) playTaiko(st, 112, 34, 0.54);
      if (d.tom) playTaiko(st, 148, 62, 0.34);
    });
  }

  function dispose(t) {
    delay.stop(t);
  }

  return { console, playBar, dispose };
}
