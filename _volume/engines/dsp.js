// Shared analog/hybrid DSP building blocks and deterministic transport for
// the multi-engine audition lab and hero integration.

export const hz = midi => 440 * 2 ** ((midi - 69) / 12);

export function mulberry32(seed) {
  let state = (seed >>> 0) || 0x9E3779B9;
  return () => {
    state = (state + 0x6D2B79F5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash01(n) {
  const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453123;
  return x - Math.floor(x);
}

// Deterministic white & pink-ish noise buffers (no Math.random).
export function createNoiseBuffers(ctx) {
  const length = Math.ceil(ctx.sampleRate * 1.2);
  const white = ctx.createBuffer(1, length, ctx.sampleRate);
  const pink = ctx.createBuffer(1, length, ctx.sampleRate);
  const w = white.getChannelData(0);
  const p = pink.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < length; i++) {
    const x = hash01(i) * 2 - 1;
    w[i] = x;
    b0 = 0.99765 * b0 + x * 0.099046;
    b1 = 0.96300 * b1 + x * 0.2965164;
    b2 = 0.57000 * b2 + x * 1.0526913;
    p[i] = (b0 + b1 + b2 + x * 0.1848) * 0.22;
  }
  return { white, pink };
}

// Cache saturation curves per (drive, asymmetry) so per-note WaveShapers
// never allocate fresh 4096-sample Float32Arrays on WebKit's audio thread.
const _curveCache = new Map();
function getSaturatorCurve(drive, asymmetry) {
  const key = `${drive.toFixed(2)}:${asymmetry.toFixed(3)}`;
  let curve = _curveCache.get(key);
  if (!curve) {
    const size = 2048;
    curve = new Float32Array(size);
    const norm = Math.tanh(drive);
    for (let i = 0; i < size; i++) {
      const x = (i * 2) / (size - 1) - 1;
      const shifted = x + asymmetry * x * x * (1 - Math.abs(x));
      curve[i] = Math.tanh(drive * shifted) / norm;
    }
    curve[size >> 1] = 0;
    _curveCache.set(key, curve);
  }
  return curve;
}

// Soft saturator with optional even-harmonic tube asymmetry.
// Defaults to '2x' for low WebKit CPU; master bus passes '4x'.
export function makeSaturator(ctx, drive = 1.8, asymmetry = 0.08, oversample = '2x') {
  return new WaveShaperNode(ctx, { curve: getSaturatorCurve(drive, asymmetry), oversample });
}

// Cascaded 24 dB/oct 2-stage lowpass with gentle inter-stage saturation.
export function makeLadderLP(ctx, cutoff = 900, resonance = 1.2, drive = 1.5) {
  const stage1 = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: cutoff, Q: Math.max(0.5, resonance * 0.65) });
  const sat = makeSaturator(ctx, drive, 0.06);
  const stage2 = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: cutoff, Q: Math.max(0.5, resonance) });
  stage1.connect(sat).connect(stage2);
  return {
    input: stage1,
    output: stage2,
    stage1,
    stage2,
    setCutoff(freq, t) {
      stage1.frequency.setValueAtTime(freq, t);
      stage2.frequency.setValueAtTime(freq, t);
    },
    glideCutoff(from, to, t, dur) {
      const f0 = Math.max(30, from);
      const f1 = Math.max(30, to);
      stage1.frequency.setValueAtTime(f0, t).exponentialRampToValueAtTime(f1, t + dur);
      stage2.frequency.setValueAtTime(f0, t).exponentialRampToValueAtTime(f1, t + dur);
    },
    biteCutoff(base, peak, t, attack = 0.025, settle = 0.24) {
      const b = Math.max(40, base);
      const p = Math.max(45, peak);
      for (const f of [stage1.frequency, stage2.frequency]) {
        f.cancelScheduledValues(t);
        f.setValueAtTime(b * 0.85, t)
          .exponentialRampToValueAtTime(p, t + attack)
          .exponentialRampToValueAtTime(b, t + settle);
      }
    }
  };
}

// Vowel formant table (F1, F2, F3 in Hz) tuned for warm tenor/alto synth singing.
export const VOWELS = {
  oo: [320, 860, 2250],
  oh: [440, 980, 2350],
  ah: [680, 1180, 2500],
  eh: [520, 1680, 2550],
  ee: [310, 2050, 2700]
};

// Parallel 3-formant vocal tract bank blended with a warm body lowpass so
// the voice has chest weight as well as unmistakable vowel articulation.
export function makeFormantBank(ctx, initial = 'oh', bodyShare = 0.48) {
  const input = new GainNode(ctx, { gain: 1 });
  const output = new GainNode(ctx, { gain: 1 });
  const freqs = VOWELS[initial] || VOWELS.oh;
  const qs = [5.5, 7.0, 8.5];
  const gains = [0.62, 0.42, 0.20];
  const bands = freqs.map((frequency, i) => {
    const bp = new BiquadFilterNode(ctx, { type: 'bandpass', frequency, Q: qs[i] });
    const g = new GainNode(ctx, { gain: gains[i] });
    input.connect(bp).connect(g).connect(output);
    return bp;
  });
  const chest = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 540, Q: 0.8 });
  const chestGain = new GainNode(ctx, { gain: bodyShare });
  input.connect(chest).connect(chestGain).connect(output);

  function morph(vowelName, t, glide = 0.14, shift = 1) {
    const target = VOWELS[vowelName] || VOWELS.oh;
    bands.forEach((bp, i) => {
      const f = Math.max(120, Math.min(4200, target[i] * shift));
      bp.frequency.cancelScheduledValues(t);
      if (glide <= 0.005) {
        bp.frequency.setValueAtTime(f, t);
      } else {
        bp.frequency.setTargetAtTime(f, t, glide * 0.45);
      }
    });
  }

  return { input, output, bands, chest, morph };
}

// True stereo Juno-style dual-LFO chorus. Persistent bus — returns { input, output, stop }.
export function makeJunoChorus(ctx, wet = 0.36) {
  const input = new GainNode(ctx, { gain: 1 });
  const output = new GainNode(ctx, { gain: 1 });
  const dry = new GainNode(ctx, { gain: 1 - wet * 0.35 });
  input.connect(dry).connect(output);

  const lfos = [];
  const specs = [
    { pan: -0.78, delay: 0.0145, rate: 0.41, depth: 0.0029 },
    { pan: 0.78, delay: 0.0175, rate: 0.53, depth: 0.0031 }
  ];
  for (const s of specs) {
    const d = new DelayNode(ctx, { delayTime: s.delay, maxDelayTime: 0.05 });
    const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 4800, Q: 0.5 });
    const pan = new StereoPannerNode(ctx, { pan: s.pan });
    const g = new GainNode(ctx, { gain: wet * 0.65 });
    const lfo = new OscillatorNode(ctx, { type: 'sine', frequency: s.rate });
    const lfoGain = new GainNode(ctx, { gain: s.depth });
    lfo.connect(lfoGain).connect(d.delayTime);
    lfo.start();
    lfos.push(lfo);
    input.connect(d).connect(lp).connect(pan).connect(g).connect(output);
  }
  return {
    input,
    output,
    stop(t = ctx.currentTime) {
      for (const lfo of lfos) {
        try { lfo.stop(t); } catch {}
      }
    }
  };
}

// Stereo ping-pong tape delay with bandpass-darkened feedback & subtle wow.
export function makeTapeDelay(ctx, {
  leftTime = 0.375,
  rightTime = 0.5,
  feedback = 0.36,
  lowcut = 220,
  highcut = 2300,
  wet = 0.24
} = {}) {
  const input = new GainNode(ctx, { gain: 1 });
  const output = new GainNode(ctx, { gain: wet });
  const hp = new BiquadFilterNode(ctx, { type: 'highpass', frequency: lowcut, Q: 0.6 });
  const lpL = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: highcut, Q: 0.6 });
  const lpR = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: highcut * 0.9, Q: 0.6 });
  const dL = new DelayNode(ctx, { delayTime: leftTime, maxDelayTime: 2.0 });
  const dR = new DelayNode(ctx, { delayTime: rightTime, maxDelayTime: 2.0 });
  const fbL = new GainNode(ctx, { gain: feedback });
  const fbR = new GainNode(ctx, { gain: feedback * 0.94 });
  const panL = new StereoPannerNode(ctx, { pan: -0.72 });
  const panR = new StereoPannerNode(ctx, { pan: 0.72 });

  const wow = new OscillatorNode(ctx, { type: 'sine', frequency: 0.29 });
  const wowDepth = new GainNode(ctx, { gain: 0.00085 });
  wow.connect(wowDepth);
  wowDepth.connect(dL.delayTime);
  wowDepth.connect(dR.delayTime);
  wow.start();

  input.connect(hp);
  hp.connect(dL).connect(lpL);
  lpL.connect(panL).connect(output);
  lpL.connect(fbL).connect(dR);
  dR.connect(lpR);
  lpR.connect(panR).connect(output);
  lpR.connect(fbR).connect(dL);

  return {
    input,
    output,
    stop(t = ctx.currentTime) {
      try { wow.stop(t); } catch {}
    }
  };
}

// Decorrelated dark stereo hall/space impulse with smooth pre-delay build
// and progressive high-frequency air absorption.
export function makeDarkReverb(ctx, seconds = 3.8, lowpassHz = 2800, lowcutHz = 160) {
  const convolver = new ConvolverNode(ctx);
  const length = Math.floor(seconds * ctx.sampleRate);
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const data = impulse.getChannelData(c);
    let lpState = 0;
    const seedOffset = c * 104729;
    for (let i = 0; i < length; i++) {
      const progress = i / length;
      const attack = Math.min(1, i / (0.032 * ctx.sampleRate));
      const decay = Math.pow(1 - progress, 2.55);
      const raw = hash01(i * 1.37 + seedOffset) * 2 - 1;
      // Progressive HF damping as tail decays.
      const damp = 0.14 + 0.62 * (1 - progress);
      lpState += damp * (raw - lpState);
      data[i] = lpState * attack * decay * 0.85;
    }
  }
  convolver.buffer = impulse;
  const hp = new BiquadFilterNode(ctx, { type: 'highpass', frequency: lowcutHz, Q: 0.6 });
  const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: lowpassHz, Q: 0.6 });
  convolver.connect(hp).connect(lp);
  return { input: convolver, output: lp };
}

// Master console: DC block, warm bus saturation, high-shelf polish, glue
// compressor, brickwall safety limiter, and analyser tap for audition UI.
export function makeMasterConsole(ctx, { shelfHz = 5200, shelfDb = -2.5, gainLevel = 0.78 } = {}) {
  const input = new GainNode(ctx, { gain: gainLevel });
  const dcBlock = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 24, Q: 0.7 });
  const sat = makeSaturator(ctx, 1.35, 0.04, '4x');
  const shelf = new BiquadFilterNode(ctx, { type: 'highshelf', frequency: shelfHz });
  shelf.gain.value = shelfDb;
  const glue = new DynamicsCompressorNode(ctx, {
    threshold: -16, knee: 10, ratio: 2.5, attack: 0.018, release: 0.22
  });
  const limiter = new DynamicsCompressorNode(ctx, {
    threshold: -1.2, knee: 0, ratio: 20, attack: 0.001, release: 0.09
  });
  const volume = new GainNode(ctx, { gain: 1 });
  const analyser = new AnalyserNode(ctx, { fftSize: 1024, smoothingTimeConstant: 0.78 });

  input.connect(dcBlock).connect(sat).connect(shelf).connect(glue).connect(limiter).connect(volume);
  volume.connect(analyser);
  volume.connect(ctx.destination);

  return { input, volume, analyser };
}

// True PWM chord/pad voice helper: saw + delayed inverted saw = variable-width pulse.
export function spawnPWMNote(ctx, dest, pitchHz, startTime, stopTime, {
  detune = 0,
  pwmRate = 0.35,
  pwmDepth = 0.28,
  level = 0.5
} = {}) {
  const voiceOut = new GainNode(ctx, { gain: level });
  voiceOut.connect(dest);

  const sawA = new OscillatorNode(ctx, { type: 'sawtooth', frequency: pitchHz, detune });
  const sawB = new OscillatorNode(ctx, { type: 'sawtooth', frequency: pitchHz, detune: detune + 1.5 });
  const inv = new GainNode(ctx, { gain: -1 });
  const halfPeriod = Math.min(0.02, Math.max(0.0004, 0.5 / pitchHz));
  const widthDelay = new DelayNode(ctx, { delayTime: halfPeriod, maxDelayTime: 0.04 });
  const lfo = new OscillatorNode(ctx, { type: 'sine', frequency: pwmRate });
  const lfoDepth = new GainNode(ctx, { gain: halfPeriod * pwmDepth });

  lfo.connect(lfoDepth).connect(widthDelay.delayTime);
  sawA.connect(voiceOut);
  sawB.connect(inv).connect(widthDelay).connect(voiceOut);

  sawA.start(startTime);
  sawB.start(startTime);
  lfo.start(startTime);
  sawA.stop(stopTime);
  sawB.stop(stopTime);
  lfo.stop(stopTime);
}

// Minimal-movement voice leading: given the previous chord voicing and a new
// chord's pitch classes (0..11), choose an octave placement within [low, high]
// that minimizes total semitone motion across all voices.
export function voiceLead(prevVoicing, pitchClasses, low = 42, high = 68) {
  if (!prevVoicing || !prevVoicing.length) {
    return pitchClasses.map((pc, i) => {
      let m = 48 + pc;
      while (m < low) m += 12;
      while (m > high) m -= 12;
      return m + (i === 0 ? 0 : 0);
    }).sort((a, b) => a - b);
  }
  const used = new Set();
  const out = pitchClasses.map((pc, i) => {
    const target = prevVoicing[Math.min(i, prevVoicing.length - 1)];
    let best = 48 + pc;
    let bestDist = 999;
    for (let oct = 2; oct <= 5; oct++) {
      const cand = oct * 12 + pc;
      if (cand < low || cand > high) continue;
      const dist = Math.abs(cand - target) + (used.has(cand) ? 6 : 0);
      if (dist < bestDist) { bestDist = dist; best = cand; }
    }
    used.add(best);
    return best;
  });
  return out.sort((a, b) => a - b);
}

// Persistent cosmic air / sub-gravity bed (one stereo pink-noise loop through
// a breathing resonant bandpass). Near-zero CPU; fills quiet bars with space.
export function makeCosmicBed(ctx, pinkBuffer) {
  const srcL = new AudioBufferSourceNode(ctx, { buffer: pinkBuffer, loop: true });
  const srcR = new AudioBufferSourceNode(ctx, { buffer: pinkBuffer, loop: true });
  const fltL = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 280, Q: 0.9 });
  const fltR = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 310, Q: 0.9 });
  const panL = new StereoPannerNode(ctx, { pan: -0.78 });
  const panR = new StereoPannerNode(ctx, { pan: 0.78 });
  const level = new GainNode(ctx, { gain: 0.015 });
  const output = new GainNode(ctx, { gain: 1 });

  const lfo = new OscillatorNode(ctx, { type: 'sine', frequency: 0.07 });
  const lfoG = new GainNode(ctx, { gain: 120 });
  lfo.connect(lfoG);
  lfoG.connect(fltL.frequency);
  lfoG.connect(fltR.frequency);

  srcL.connect(fltL).connect(panL).connect(level);
  srcR.connect(fltR).connect(panR).connect(level);
  level.connect(output);

  srcL.start(0, 0.0);
  srcR.start(0, 0.43);
  lfo.start(0);

  return {
    output,
    breathe(t, dur, energy) {
      const targetGain = 0.012 + energy * 0.028;
      const targetFreq = 220 + energy * 480;
      level.gain.cancelScheduledValues(t);
      level.gain.setTargetAtTime(targetGain, t, Math.max(0.2, dur * 0.35));
      fltL.frequency.setTargetAtTime(targetFreq, t, Math.max(0.25, dur * 0.4));
      fltR.frequency.setTargetAtTime(targetFreq * 1.12, t, Math.max(0.25, dur * 0.4));
    },
    stop(t = ctx.currentTime) {
      for (const n of [srcL, srcR, lfo]) {
        try { n.stop(t); } catch {}
      }
    }
  };
}

// Soft modulated high-band shimmer return fed from the dark hall reverb.
// Uses two cross-modulated short delays + highpass for airy sci-fi halo.
export function makeShimmerReturn(ctx, wet = 0.16) {
  const input = new GainNode(ctx, { gain: 1 });
  const output = new GainNode(ctx, { gain: wet });
  const hp = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 650, Q: 0.6 });
  const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 2400, Q: 0.6 });
  const dL = new DelayNode(ctx, { delayTime: 0.067, maxDelayTime: 0.2 });
  const dR = new DelayNode(ctx, { delayTime: 0.091, maxDelayTime: 0.2 });
  const fbL = new GainNode(ctx, { gain: 0.42 });
  const fbR = new GainNode(ctx, { gain: 0.4 });
  const panL = new StereoPannerNode(ctx, { pan: -0.82 });
  const panR = new StereoPannerNode(ctx, { pan: 0.82 });
  const lfo = new OscillatorNode(ctx, { type: 'sine', frequency: 0.19 });
  const lfoG = new GainNode(ctx, { gain: 0.0042 });
  lfo.connect(lfoG);
  lfoG.connect(dL.delayTime);
  lfoG.connect(dR.delayTime);
  lfo.start();

  input.connect(hp).connect(lp);
  lp.connect(dL).connect(panL).connect(output);
  lp.connect(dR).connect(panR).connect(output);
  dL.connect(fbL).connect(dR);
  dR.connect(fbR).connect(dL);

  return {
    input,
    output,
    stop(t = ctx.currentTime) {
      try { lfo.stop(t); } catch {}
    }
  };
}

// One-shot filtered noise riser (direction='up') or exhale (direction='down').
export function playTransitionSweep(ctx, dest, pinkBuffer, t, duration, direction = 'up', level = 0.055) {
  const src = new AudioBufferSourceNode(ctx, { buffer: pinkBuffer, loop: true });
  const flt = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: direction === 'up' ? 280 : 2200, Q: 1.8 });
  const g = new GainNode(ctx, { gain: 0 });
  const fStart = direction === 'up' ? 260 : 2200;
  const fEnd = direction === 'up' ? 2400 : 260;
  flt.frequency.setValueAtTime(fStart, t).exponentialRampToValueAtTime(fEnd, t + duration);
  if (direction === 'up') {
    g.gain.setValueAtTime(0, t).linearRampToValueAtTime(level, t + duration * 0.88).linearRampToValueAtTime(0, t + duration + 0.06);
  } else {
    g.gain.setValueAtTime(level * 0.85, t).exponentialRampToValueAtTime(0.0001, t + duration);
  }
  src.connect(flt).connect(g).connect(dest);
  src.start(t, 0.12, duration + 0.08);
}

// Smooth sidechain pump on a GainNode.
export function pumpBus(busGain, t, depthLinear = 0.58, attack = 0.012, release = 0.22) {
  busGain.gain.cancelScheduledValues(t);
  busGain.gain.setValueAtTime(1, t)
    .linearRampToValueAtTime(depthLinear, t + attack)
    .exponentialRampToValueAtTime(1, t + attack + release);
}

export function outputTime(ctx) {
  const stamp = ctx.getOutputTimestamp?.();
  if (stamp?.performanceTime > 0 && Number.isFinite(stamp.contextTime)) {
    return Math.min(ctx.currentTime, stamp.contextTime + (performance.now() - stamp.performanceTime) / 1000);
  }
  return ctx.currentTime - (ctx.baseLatency ?? 0) - (ctx.outputLatency ?? 0);
}

// Shared scheduler/transport wrapper turning any { meta, createScore, createSynth }
// engine definition into a createMusic-compatible controller with live telemetry,
// instant re-seeding, +N bar fast-forward, and visualizer snapshot().
export function buildEngineController(spec, onError = err => console.error(err)) {
  const { meta, createScore, createSynth } = spec;
  const beatSeconds = 60 / meta.bpm;
  const stepSeconds = beatSeconds / 4;
  const barSeconds = beatSeconds * 4;

  let session;
  let stoppedAt = 0;
  let currentSeed = meta.defaultSeed >>> 0;
  let userVolume = 0.9;

  function stop() {
    if (!session) return;
    const { ctx, timer, synth, origin, resumeRetry } = session;
    stoppedAt = synth ? Math.max(0, outputTime(ctx) - origin) : 0;
    session = undefined;
    clearInterval(timer);
    clearInterval(resumeRetry);
    if (synth) {
      const now = ctx.currentTime;
      synth.console.volume.gain.cancelScheduledValues(now);
      synth.console.volume.gain.setTargetAtTime(0, now, 0.03);
      synth.dispose?.(now + 0.14);
    }
    setTimeout(() => ctx.close().catch(() => {}), 180);
  }

  async function start(allowed = true, seedOverride) {
    if (seedOverride !== undefined) currentSeed = seedOverride >>> 0;
    if (session) stop();
    stoppedAt = 0;
    const ctx = new AudioContext();
    const current = session = { ctx };
    let resumeTimer;
    try {
      // As in music.js: WebKit can leave the first resume() promise
      // unsettled indefinitely, so never gate startup on it. Schedule
      // while suspended and retry resume() until running.
      const resumed = ctx.resume().catch(() => {});
      ctx.resume().catch(() => {});
      const [, play] = await Promise.all([
        Promise.race([resumed, new Promise(resolve => { resumeTimer = setTimeout(resolve, 250); })]),
        allowed,
      ]);
      clearTimeout(resumeTimer);
      if (session !== current) return;
      if (!play) return stop();
      ctx.resume().catch(() => {});
      current.resumeRetry = setInterval(() => {
        if (session !== current || ctx.state === 'running') {
          clearInterval(current.resumeRetry);
          return;
        }
        ctx.resume().catch(() => {});
      }, 200);

      const synth = current.synth = createSynth(ctx, { bpm: meta.bpm, beatSeconds, stepSeconds, barSeconds });
      synth.console.volume.gain.value = userVolume;
      current.score = createScore(currentSeed);
      current.origin = ctx.currentTime + 0.05;
      current.nextElapsed = 0;
      current.boundaries = [];
      current.pendingBar = current.score.next();

      function schedule() {
        const elapsed = ctx.currentTime - current.origin;
        // Generous lookahead (0.65 s) keeps WebKit/Safari glitch-free across GC
        // pauses and heavy convolver frames without affecting stop/pause latency.
        while (current.nextElapsed < elapsed + 0.65) {
          const bar = current.pendingBar;
          const nextBar = current.score.next();
          synth.playBar(bar, current.origin + current.nextElapsed, nextBar);
          current.boundaries.push({ bar: bar.index, at: current.nextElapsed, data: bar });
          if (current.boundaries.length > 8) current.boundaries.shift();
          current.pendingBar = nextBar;
          current.nextElapsed += barSeconds;
        }
      }

      schedule();
      current.timer = setInterval(() => {
        try {
          schedule();
        } catch (error) {
          stop();
          onError(error);
        }
      }, 50);
    } catch (error) {
      if (session === current) {
        stop();
        throw error;
      }
    }
  }

  // Advance the score generator ahead by `count` bars so the listener can
  // immediately audition upcoming developments without waiting.
  function skipBars(count = 8) {
    if (!session?.score) return;
    for (let i = 0; i < Math.max(1, count - 1); i++) session.score.next();
    session.pendingBar = session.score.next();
  }

  function reseed(newSeed) {
    const next = (newSeed !== undefined ? newSeed : (Math.imul(currentSeed ^ 0x85EBCA6B, 0xC2B2AE35) + 0x27D4EB2F)) >>> 0;
    currentSeed = next || 1;
    if (session) start(true, currentSeed).catch(onError);
    return currentSeed;
  }

  function setVolume(v) {
    userVolume = Math.max(0, Math.min(1.2, v));
    if (session?.synth) {
      session.synth.console.volume.gain.setTargetAtTime(userVolume, session.ctx.currentTime, 0.02);
    }
  }

  function snapshot() {
    const quiet = {
      audioTime: stoppedAt,
      running: false,
      pulseStrength: 0,
      bassPulse: 0,
      bassStrength: 0,
      energy: 0,
      movement: 0,
      bar: 0,
      chord: '—',
      phase: 'idle',
      seed: currentSeed,
      bpm: meta.bpm
    };
    if (!session?.synth) return quiet;
    const { ctx, origin, boundaries } = session;
    const audioTime = Math.max(0, outputTime(ctx) - origin);
    if (ctx.state !== 'running' || audioTime < 0) return { ...quiet, audioTime };

    let index = boundaries.findIndex(b => b.at > audioTime);
    if (index === -1) index = boundaries.length;
    const current = boundaries[index - 1];
    const barStart = current?.at ?? 0;

    let pulseStrength = 0, bassPulse = 0, bassStrength = 0;
    const pulseAt = time => {
      const age = (audioTime - time) / stepSeconds;
      if (age < -0.4 || age > 3) return 0;
      return Math.exp(-((age / (age < 0 ? 0.32 : 1.12)) ** 2));
    };

    const check = [current, boundaries[index]].filter(Boolean)
      .map(b => ({ data: b.data, start: b.at }));
    if (!check.length && current) check.push({ data: current.data, start: barStart });

    for (const { data, start } of check) {
      if (!data) continue;
      data.drums.forEach((hit, step) => {
        if (hit.kick) pulseStrength = Math.max(pulseStrength, pulseAt(start + step * stepSeconds));
      });
      for (const note of data.bass) {
        const stepPos = note.step !== undefined ? note.step : note.index * 2;
        const p = pulseAt(start + stepPos * stepSeconds);
        if (p > bassPulse) {
          bassPulse = p;
          bassStrength = note.velocity ?? 0.85;
        }
      }
    }

    const data = current?.data;
    return {
      audioTime,
      running: true,
      pulseStrength,
      bassPulse,
      bassStrength,
      energy: data?.energy ?? 0,
      movement: data?.movement ?? 0,
      bar: data?.index ?? 1,
      chord: data?.chord ?? '—',
      phase: data?.phase ?? 'drift',
      seed: currentSeed,
      bpm: meta.bpm
    };
  }

  return {
    meta,
    start,
    stop,
    skipBars,
    reseed,
    setVolume,
    snapshot,
    get seed() { return currentSeed; },
    get playing() { return Boolean(session?.synth); },
    get analyser() { return session?.synth?.console?.analyser ?? null; }
  };
}
