// ENGINE 01 — NOCTURNE VOX (118 BPM · C Minor / Phrygian Dominant)
// Kasablanca × Vangelis dark progressive drive. A low baritone/tenor formant
// synth sings legato vocal hooks over a Sub-37 rolling 16th bassline and
// CS-80 PWM ribbon pads.

import {
  hz, mulberry32, createNoiseBuffers, makeMasterConsole, makeLadderLP,
  makeFormantBank, makeJunoChorus, makeTapeDelay, makeDarkReverb,
  spawnPWMNote, pumpBus
} from './dsp.js';

export const meta = {
  id: 'nocturne-vox',
  code: 'ENG-01',
  name: 'NOCTURNE VOX',
  subtitle: 'Formant Vocal Lead · Rolling Ladder Bass · CS-80 PWM Pad',
  bpm: 118,
  key: 'C Minor / Phrygian',
  defaultSeed: 0x4E4F4354,
  description: 'A monophonic formant-filtered analog voice sings in the warm C3–G4 register over a hypnotic 16th Sub-37 pedal that opens into Abmaj9 – Fm9 – G7(b9) cinema harmony.'
};

const SCALE = [0, 2, 3, 5, 7, 8, 10, 12, 14, 15, 17, 19]; // C3 (48) .. G4 (67)
const CHORDS = {
  Cm9:   { root: 36, fifth: 43, voicing: [48, 55, 58, 62, 63], tones: [0, 3, 7, 10, 14], label: 'Cm9' },
  Gm7:   { root: 31, fifth: 38, voicing: [46, 53, 55, 58, 62], tones: [2, 5, 7, 10, 14], label: 'Gm7/D' },
  Abmaj9:{ root: 32, fifth: 39, voicing: [44, 51, 55, 58, 60], tones: [0, 3, 7, 8, 12], label: 'Abmaj9' },
  Fm9:   { root: 29, fifth: 36, voicing: [41, 48, 51, 55, 56], tones: [0, 3, 5, 8, 12], label: 'Fm9' },
  G7b9:  { root: 31, fifth: 38, voicing: [43, 47, 53, 56, 59], tones: [2, 5, 7, 8, 11], label: 'G7(b9)' },
  Dbmaj7:{ root: 37, fifth: 44, voicing: [49, 53, 56, 60, 65], tones: [0, 1, 5, 8, 12], label: 'Dbmaj7' }
};

const PROGRESSIONS = [
  ['Cm9', 'Cm9', 'Abmaj9', 'G7b9'],
  ['Cm9', 'Abmaj9', 'Fm9', 'G7b9'],
  ['Cm9', 'Gm7', 'Abmaj9', 'Fm9'],
  ['Cm9', 'Abmaj9', 'Dbmaj7', 'G7b9']
];

// Syncopated 2-bar dance-vocal cells (beat start 0-based across 8 beats, duration, vowel).
const CELLS = [
  [[0, 1.5, 'oh'], [1.5, 1.5, 'ah'], [3, 1, 'eh'], [4, 2.5, 'oh'], [6.5, 1.5, 'oo']],
  [[0, 2, 'oh'], [2, 1, 'ah'], [3, 1.5, 'eh'], [4.5, 1.5, 'ah'], [6, 2, 'oo']],
  [[0.5, 1.5, 'ah'], [2, 2, 'oh'], [4, 1.5, 'eh'], [5.5, 2.5, 'oo']],
  [[0, 1, 'oh'], [1, 1.5, 'ah'], [2.5, 1.5, 'eh'], [4, 3, 'oh'], [7, 1, 'oo']]
];

const PHASES = ['veil', 'pulse', 'surge', 'afterglow'];

export function createScore(seed = meta.defaultSeed) {
  const rand = mulberry32(seed);
  const pick = arr => arr[Math.floor(rand() * arr.length)];

  let barIndex = 0;
  let cycle = 0;
  let hookCell = pick(CELLS);
  let hookContour = [2, 4, 5, 3, 2];
  let block = null;

  function snapTone(semi, chord) {
    let best = chord.tones[0];
    let bestDist = 99;
    for (const base of chord.tones) {
      for (const oct of [0, 12]) {
        const cand = base + oct;
        if (cand > 19) continue;
        const d = Math.abs(cand - semi);
        if (d < bestDist) { bestDist = d; best = cand; }
      }
    }
    return best;
  }

  function mutateHook() {
    if (rand() < 0.35) hookCell = pick(CELLS);
    const idx = Math.floor(rand() * hookContour.length);
    hookContour = hookContour.map((d, i) =>
      i === idx ? Math.max(0, Math.min(SCALE.length - 2, d + pick([-2, -1, 1, 2]))) : d
    );
  }

  function buildBlock() {
    const phase = PHASES[cycle % PHASES.length];
    if (cycle > 0 && cycle % 2 === 0) mutateHook();
    const prog = phase === 'veil' ? ['Cm9', 'Cm9', 'Abmaj9', 'Fm9'] : pick(PROGRESSIONS);

    const leadBars = [[], [], [], []];
    // Statement (bars 0-1) + Answer (bars 2-3 with raised/resolved tail)
    if (phase !== 'veil' || cycle > 0) {
      for (const half of [0, 1]) {
        const shift = half === 1 ? (phase === 'surge' ? 2 : -1) : 0;
        hookCell.forEach(([startBeat, dur, vowel], nIdx) => {
          const globalBeat = startBeat + half * 8;
          const barSlot = Math.floor(globalBeat / 4);
          const beatInBar = (globalBeat % 4) + 1;
          const fitLen = Math.min(dur, 5 - beatInBar);
          const chord = CHORDS[prog[barSlot]];
          const degIdx = Math.max(0, Math.min(SCALE.length - 1, (hookContour[nIdx % hookContour.length] ?? 2) + shift));
          let semi = SCALE[degIdx];
          if (nIdx === 0 || nIdx === hookCell.length - 1 || beatInBar === 1) {
            semi = snapTone(semi, chord);
          }
          // Phrygian spice on G7b9
          if (prog[barSlot] === 'G7b9' && semi === 9) semi = 8;
          leadBars[barSlot].push({
            beat: beatInBar,
            pitch: 48 + semi, // C3..G4 warm singing range
            length: fitLen,
            velocity: (phase === 'surge' ? 0.82 : 0.68) + rand() * 0.08,
            vowel
          });
        });
      }
    }

    block = { phase, prog, leadBars };
    cycle++;
  }

  function next() {
    if (!block || barIndex % 4 === 0) buildBlock();
    const slot = barIndex % 4;
    barIndex++;
    const { phase, prog, leadBars } = block;
    const chordKey = prog[slot];
    const chord = CHORDS[chordKey];
    const energy = { veil: 0.36, pulse: 0.64, surge: 0.90, afterglow: 0.50 }[phase];
    const isTurn = slot === 3;

    // Rolling 16th Sub-37 bassline
    const bass = [];
    const r = chord.root;
    const oct = r + 12;
    const fifth = chord.fifth;
    if (phase === 'veil') {
      bass.push({ step: 0, pitch: r, length: 1.8, velocity: 0.92, accent: false });
      bass.push({ step: 10, pitch: fifth, length: 1.2, velocity: 0.72, accent: false });
    } else {
      const groove = phase === 'afterglow'
        ? [0, 3, 6, 8, 10, 14]
        : [0, 2, 3, 4, 6, 7, 8, 10, 11, 12, 14, 15];
      for (const step of groove) {
        const onBeat = step % 4 === 0;
        const pitch = onBeat ? r : (step === 14 && isTurn ? fifth : (step % 3 === 0 ? oct : r));
        bass.push({
          step,
          pitch,
          length: phase === 'afterglow' ? 0.45 : 0.23,
          velocity: onBeat ? 0.95 : (step % 2 === 0 ? 0.76 : 0.62),
          accent: step === 6 || step === 14
        });
      }
    }

    // Subtle percolating mid-arp
    const arpPool = [...chord.voicing.slice(1), chord.voicing[0] + 12];
    const arp = Array.from({ length: 16 }, (_, s) => {
      if (phase === 'veil' && s % 4 !== 0) return null;
      if (phase === 'afterglow' && s % 2 !== 0) return null;
      if (s % 4 === 0 && phase === 'surge') return null; // breathe on kick
      const p = arpPool[(s * 2 + slot) % arpPool.length];
      return { pitch: p, velocity: 0.34 + 0.24 * energy + (s % 3 === 0 ? 0.1 : 0) };
    });

    // Drums: deep progressive 4/4 in pulse & surge, atmospheric in veil/afterglow
    const drums = Array.from({ length: 16 }, (_, s) => ({
      kick: phase === 'surge' || phase === 'pulse'
        ? (s % 4 === 0 || (isTurn && phase === 'surge' && s === 14))
        : (s === 0 || (phase === 'afterglow' && s === 10)),
      hat: phase !== 'veil' && (s % 4 === 2 || (phase === 'surge' && s % 2 === 1 && rand() < 0.45)),
      openHat: phase === 'surge' && s === 14,
      clap: (phase === 'pulse' || phase === 'surge') && (s === 4 || s === 12)
    }));

    const lead = leadBars[slot];
    return {
      index: barIndex,
      chord: chord.label,
      voicing: chord.voicing,
      bass,
      arp,
      drums,
      lead,
      phase,
      energy,
      movement: Math.min(1, arp.filter(Boolean).length / 16 * 0.55 + (lead.length ? 0.4 : 0.1))
    };
  }

  return { next };
}

export function createSynth(ctx, { beatSeconds, stepSeconds, barSeconds }) {
  const console = makeMasterConsole(ctx, { shelfHz: 4800, shelfDb: -2.2, gainLevel: 0.8 });
  const noises = createNoiseBuffers(ctx);
  const chorus = makeJunoChorus(ctx, 0.38);
  const delay = makeTapeDelay(ctx, {
    leftTime: beatSeconds * 0.75,
    rightTime: beatSeconds * 1.0,
    feedback: 0.38,
    lowcut: 240,
    highcut: 2100,
    wet: 0.25
  });
  const reverb = makeDarkReverb(ctx, 4.2, 2600, 170);

  const ducked = new GainNode(ctx, { gain: 1 });
  const padBus = new GainNode(ctx, { gain: 0.85 });
  const bassBus = new GainNode(ctx, { gain: 0.92 });
  const arpBus = new GainNode(ctx, { gain: 0.65 });
  const leadBus = new GainNode(ctx, { gain: 0.95 });
  const drumBus = new GainNode(ctx, { gain: 0.9 });

  ducked.connect(console.input);
  drumBus.connect(console.input);
  chorus.output.connect(ducked);
  delay.output.connect(ducked);
  reverb.output.connect(console.input);

  padBus.connect(chorus.input);
  padBus.connect(new GainNode(ctx, { gain: 0.45 })).connect(reverb.input);

  bassBus.connect(ducked);

  arpBus.connect(ducked);
  arpBus.connect(new GainNode(ctx, { gain: 0.55 })).connect(delay.input);
  arpBus.connect(new GainNode(ctx, { gain: 0.24 })).connect(reverb.input);

  leadBus.connect(chorus.input);
  leadBus.connect(new GainNode(ctx, { gain: 0.6 })).connect(delay.input);
  leadBus.connect(new GainNode(ctx, { gain: 0.42 })).connect(reverb.input);

  drumBus.connect(new GainNode(ctx, { gain: 0.07 })).connect(reverb.input);

  // Persistent monophonic vocal-formant lead voice
  let vox = null;

  function startVox(t) {
    const ladder = makeLadderLP(ctx, 1100, 1.8, 1.7);
    const formant = makeFormantBank(ctx, 'oh', 0.52);
    const amp = new GainNode(ctx, { gain: 0 });
    ladder.output.connect(formant.input);
    formant.output.connect(amp).connect(leadBus);

    const vib = new GainNode(ctx, { gain: 0 });
    const vibLfo = new OscillatorNode(ctx, { type: 'sine', frequency: 5.2 });
    vibLfo.connect(vib);
    vibLfo.start(t);

    const drift = new GainNode(ctx, { gain: 3.5 });
    const driftLfo = new OscillatorNode(ctx, { type: 'sine', frequency: 0.13 });
    driftLfo.connect(drift);
    driftLfo.start(t);

    const sawL = new OscillatorNode(ctx, { type: 'sawtooth', detune: -7 });
    const sawR = new OscillatorNode(ctx, { type: 'sawtooth', detune: 7 });
    const sub = new OscillatorNode(ctx, { type: 'sine' });
    const subGain = new GainNode(ctx, { gain: 0.38 });

    for (const o of [sawL, sawR]) {
      o.connect(ladder.input);
      vib.connect(o.detune);
      drift.connect(o.detune);
      o.start(t);
    }
    sub.connect(subGain).connect(ladder.input);
    vib.connect(sub.detune);
    sub.start(t);

    return {
      ladder, formant, amp, vib, oscs: [sawL, sawR], sub, lfos: [vibLfo, driftLfo],
      freq: 0, lastEnd: 0, lastLevel: 0, lastPitch: 0
    };
  }

  function endVox(v, t) {
    const rel = 0.48;
    v.amp.gain.cancelScheduledValues(t);
    v.amp.gain.setValueAtTime(v.lastLevel, t).linearRampToValueAtTime(0, t + rel);
    const stopAt = t + rel + 0.05;
    for (const n of [...v.oscs, v.sub, ...v.lfos]) {
      try { n.stop(stopAt); } catch {}
    }
    if (vox === v) vox = null;
  }

  function playVoxNote(note, t) {
    const dur = note.length * beatSeconds;
    const f = hz(note.pitch);
    const cutoff = Math.min(1850, 520 + (note.pitch - 48) * 58);
    const level = 0.24 * note.velocity;
    const shift = 0.92 + (note.pitch - 48) * 0.012;

    if (!vox || t > vox.lastEnd + 0.04) {
      if (vox) endVox(vox, vox.lastEnd);
      vox = startVox(t);
      for (const o of vox.oscs) o.frequency.setValueAtTime(f, t);
      vox.sub.frequency.setValueAtTime(f * 0.5, t);
      vox.amp.gain.setValueAtTime(0, t).linearRampToValueAtTime(level, t + 0.045);
      vox.ladder.biteCutoff(cutoff, cutoff * 1.55, t, 0.035, 0.26);
      vox.formant.morph(note.vowel || 'oh', t, 0.04, shift);
    } else {
      const glide = Math.min(0.16, 0.055 + Math.abs(note.pitch - vox.lastPitch) * 0.011);
      for (const o of vox.oscs) {
        o.frequency.setValueAtTime(vox.freq, t).exponentialRampToValueAtTime(f, t + glide);
      }
      vox.sub.frequency.setValueAtTime(vox.freq * 0.5, t).exponentialRampToValueAtTime(f * 0.5, t + glide);
      vox.amp.gain.setValueAtTime(vox.lastLevel, t).linearRampToValueAtTime(level, t + 0.035);
      vox.ladder.biteCutoff(cutoff, cutoff * 1.3, t, 0.025, 0.22);
      vox.formant.morph(note.vowel || 'ah', t, glide, shift);
    }

    if (note.length >= 1.5) {
      vox.vib.gain.cancelScheduledValues(t);
      vox.vib.gain.setValueAtTime(0, t)
        .setValueAtTime(0, t + 0.22)
        .linearRampToValueAtTime(6.5, t + 0.52);
    } else {
      vox.vib.gain.cancelScheduledValues(t);
      vox.vib.gain.linearRampToValueAtTime(0, t + 0.05);
    }

    vox.freq = f;
    vox.lastPitch = note.pitch;
    vox.lastLevel = level;
    vox.lastEnd = t + dur;
  }

  function playPad(voicing, t, energy) {
    const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 580 + energy * 420, Q: 0.75 });
    const env = new GainNode(ctx, { gain: 0 });
    const end = t + barSeconds + 1.8;
    env.gain.setValueAtTime(0, t)
      .linearRampToValueAtTime(0.055, t + 0.75)
      .setValueAtTime(0.055, t + barSeconds)
      .linearRampToValueAtTime(0, end);
    lp.connect(env).connect(padBus);

    voicing.forEach((midi, i) => {
      spawnPWMNote(ctx, lp, hz(midi), t, end + 0.04, {
        detune: (i % 2 ? 5 : -5),
        pwmRate: 0.28 + i * 0.07,
        pwmDepth: 0.26,
        level: 0.42
      });
    });
  }

  function playBass(note, t, energy) {
    const dur = note.length * beatSeconds;
    const f = hz(note.pitch);
    const ladder = makeLadderLP(ctx, 240, 1.5, 1.9);
    const amp = new GainNode(ctx, { gain: 0 });
    const end = t + dur + 0.09;
    const peak = 0.25 * note.velocity;

    amp.gain.setValueAtTime(0, t)
      .linearRampToValueAtTime(peak, t + 0.008)
      .exponentialRampToValueAtTime(peak * 0.45, t + dur)
      .linearRampToValueAtTime(0, end);

    const baseCut = 180 + energy * 190;
    const envPeak = note.accent ? baseCut * 3.1 : baseCut * 2.1;
    ladder.biteCutoff(baseCut, envPeak, t, 0.009, Math.min(0.16, dur * 0.85));
    ladder.output.connect(amp).connect(bassBus);

    const saw = new OscillatorNode(ctx, { type: 'sawtooth', frequency: f });
    const sub = new OscillatorNode(ctx, { type: 'sine', frequency: f });
    const subG = new GainNode(ctx, { gain: 0.75 });
    saw.connect(ladder.input);
    sub.connect(subG).connect(amp);
    saw.start(t);
    sub.start(t);
    saw.stop(end + 0.02);
    sub.stop(end + 0.02);
  }

  function playArp(note, t, step, energy) {
    const f = hz(note.pitch);
    const dur = stepSeconds * 0.75;
    const end = t + dur + 0.12;
    const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 650 + energy * 950, Q: 1.4 });
    lp.frequency.setValueAtTime(900 + energy * 1300, t).exponentialRampToValueAtTime(360, end);
    const env = new GainNode(ctx, { gain: 0 });
    env.gain.setValueAtTime(0, t)
      .linearRampToValueAtTime(0.055 * note.velocity, t + 0.005)
      .exponentialRampToValueAtTime(0.0001, end);
    const pan = new StereoPannerNode(ctx, { pan: (step % 2 ? 0.42 : -0.42) });
    lp.connect(env).connect(pan).connect(arpBus);

    const tri = new OscillatorNode(ctx, { type: 'triangle', frequency: f, detune: -4 });
    const saw = new OscillatorNode(ctx, { type: 'sawtooth', frequency: f, detune: 4 });
    const sawG = new GainNode(ctx, { gain: 0.32 });
    tri.connect(lp);
    saw.connect(sawG).connect(lp);
    tri.start(t);
    saw.start(t);
    tri.stop(end + 0.02);
    saw.stop(end + 0.02);
  }

  function playKick(t) {
    const body = new GainNode(ctx, { gain: 0 });
    body.gain.setValueAtTime(0, t)
      .linearRampToValueAtTime(0.54, t + 0.003)
      .exponentialRampToValueAtTime(0.0001, t + 0.36);
    body.connect(drumBus);
    const osc = new OscillatorNode(ctx, { type: 'sine', frequency: 138 });
    osc.frequency.setValueAtTime(138, t)
      .exponentialRampToValueAtTime(49, t + 0.042)
      .exponentialRampToValueAtTime(36, t + 0.28);
    osc.connect(body);
    osc.start(t);
    osc.stop(t + 0.38);

    // Soft transient click
    const click = new AudioBufferSourceNode(ctx, { buffer: noises.pink });
    const bp = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 2100, Q: 1.4 });
    const cg = new GainNode(ctx, { gain: 0 });
    cg.gain.setValueAtTime(0.11, t).exponentialRampToValueAtTime(0.0001, t + 0.022);
    click.connect(bp).connect(cg).connect(drumBus);
    click.start(t, 0.05, 0.03);

    pumpBus(ducked, t, 0.56, 0.012, 0.21);
  }

  function playHat(t, open) {
    const dur = open ? 0.28 : 0.052;
    const src = new AudioBufferSourceNode(ctx, { buffer: noises.white });
    const hp = new BiquadFilterNode(ctx, { type: 'highpass', frequency: open ? 6200 : 7200, Q: 0.9 });
    const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 11500, Q: 0.6 });
    const g = new GainNode(ctx, { gain: 0 });
    g.gain.setValueAtTime(0, t)
      .linearRampToValueAtTime(open ? 0.085 : 0.065, t + 0.002)
      .exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(hp).connect(lp).connect(g).connect(drumBus);
    src.start(t, open ? 0.2 : 0.04, dur + 0.02);
  }

  function playClap(t) {
    for (const off of [0, 0.011, 0.021]) {
      const src = new AudioBufferSourceNode(ctx, { buffer: noises.pink });
      const bp = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 1380, Q: 1.2 });
      const g = new GainNode(ctx, { gain: 0 });
      g.gain.setValueAtTime(0.16, t + off).exponentialRampToValueAtTime(0.0001, t + off + 0.038);
      src.connect(bp).connect(g).connect(drumBus);
      src.start(t + off, 0.1 + off, 0.05);
    }
    const tail = new AudioBufferSourceNode(ctx, { buffer: noises.pink });
    const bp = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 1220, Q: 0.9 });
    const g = new GainNode(ctx, { gain: 0 });
    g.gain.setValueAtTime(0.14, t + 0.026).exponentialRampToValueAtTime(0.0001, t + 0.19);
    tail.connect(bp).connect(g).connect(drumBus);
    tail.start(t + 0.026, 0.35, 0.2);
  }

  function playBar(bar, t, nextBar) {
    playPad(bar.voicing, t, bar.energy);
    for (const note of bar.bass) playBass(note, t + note.step * stepSeconds, bar.energy);
    bar.arp.forEach((note, s) => {
      if (note) playArp(note, t + s * stepSeconds, s, bar.energy);
    });
    bar.drums.forEach((d, s) => {
      const st = t + s * stepSeconds;
      if (d.kick) playKick(st);
      if (d.hat) playHat(st, false);
      if (d.openHat) playHat(st, true);
      if (d.clap) playClap(st);
    });
    if (bar.lead.length) {
      for (const note of bar.lead) playVoxNote(note, t + (note.beat - 1) * beatSeconds);
      const last = bar.lead[bar.lead.length - 1];
      const continues = nextBar?.lead.length && nextBar.lead[0].beat === 1 && last.beat + last.length >= 4.95;
      if (!continues && vox) endVox(vox, vox.lastEnd);
    } else if (vox && t >= vox.lastEnd - 0.01) {
      endVox(vox, vox.lastEnd);
    }
  }

  function dispose(t) {
    if (vox) endVox(vox, Math.max(ctx.currentTime, vox.lastEnd));
    chorus.stop(t);
    delay.stop(t);
  }

  return { console, playBar, dispose };
}
