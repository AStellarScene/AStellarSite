import { composeBar, energyAt, keyOffset, stepSeconds } from './score.js';

const hz = note => 440 * 2 ** ((note - 69) / 12);

// Both live playback and offline listening tests schedule the same instruments.
export function createMix(ctx, seed) {
  const kickTail = hz(26 + keyOffset(seed));
  const gain = value => new GainNode(ctx, { gain: value });
  const filter = (type, frequency, Q = 0.7) => new BiquadFilterNode(ctx, { type, frequency, Q });
  const pan = value => new StereoPannerNode(ctx, { pan: value });
  const output = gain(0.76);
  const master = gain(1);
  const air = filter('highshelf', 3100);
  air.gain.value = 1.5;
  master.connect(filter('highpass', 26)).connect(air).connect(new DynamicsCompressorNode(ctx, {
    threshold: -10, knee: 8, ratio: 3, attack: 0.004, release: 0.14
  })).connect(output).connect(ctx.destination);

  let state = seed;
  function noise() {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 2147483648 - 1;
  }
  const room = new ConvolverNode(ctx);
  const impulse = ctx.createBuffer(2, Math.floor(4.8 * ctx.sampleRate), ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const data = impulse.getChannelData(c);
    for (let i = 0; i < data.length; i++) {
      const rise = Math.min(1, i / (0.075 * ctx.sampleRate));
      data[i] = noise() * rise * (1 - i / data.length) ** 3;
    }
  }
  room.buffer = impulse;
  room.connect(filter('highpass', 230)).connect(filter('lowpass', 4600)).connect(gain(0.44)).connect(master);
  const echo = filter('highpass', 290);
  for (const side of [-1, 1]) {
    const delay = new DelayNode(ctx, { delayTime: (4 + side) * stepSeconds });
    const tap = filter('lowpass', 2400);
    echo.connect(delay).connect(tap);
    tap.connect(gain(0.36)).connect(delay);
    tap.connect(pan(side * 0.85)).connect(gain(0.21)).connect(master);
    tap.connect(gain(0.45)).connect(room);
  }

  const pads = gain(1), bass = gain(1), lead = gain(1), synths = gain(1);
  pads.connect(filter('highpass', 125)).connect(synths);
  pads.connect(room);
  lead.connect(synths);
  synths.connect(master);
  lead.connect(echo);
  lead.connect(room);
  bass.connect(master);
  const hiss = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.4), ctx.sampleRate);
  const samples = hiss.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = noise();

  function envelope(bus, t, level, attack, duration) {
    const node = gain(0);
    node.gain.setValueAtTime(0, t).linearRampToValueAtTime(level, t + attack)
      .exponentialRampToValueAtTime(0.0001, t + duration);
    node.connect(bus);
    return node;
  }

  function osc(bus, t, type, frequency, duration, detune = 0) {
    const node = new OscillatorNode(ctx, { type, frequency, detune });
    node.connect(bus);
    node.start(t);
    node.stop(t + duration);
    return node;
  }

  function burst(bus, t, level, duration, cutoff, type) {
    const source = new AudioBufferSourceNode(ctx, { buffer: hiss });
    source.connect(filter(type, cutoff, 0.9)).connect(envelope(bus, t, level, 0.001, duration));
    source.start(t, 0.06 * (noise() + 1), duration);
  }

  function drums(step, t) {
    if (step.kick) {
      const kick = osc(envelope(master, t, 0.48 + 0.4 * step.energy, 0.003, 0.46), t, 'sine', 160, 0.47);
      kick.frequency.setValueAtTime(160, t).exponentialRampToValueAtTime(58, t + 0.038)
        .exponentialRampToValueAtTime(kickTail, t + 0.27);
      burst(master, t, 0.19 * step.energy, 0.026, 3400, 'bandpass');
      for (const bus of [pads, bass, lead]) {
        const floor = bus === bass ? 0.18 : bus === pads ? 0.48 : 0.75;
        bus.gain.setValueAtTime(1, t).linearRampToValueAtTime(floor, t + 0.012)
          .exponentialRampToValueAtTime(1, t + stepSeconds * 1.92);
      }
    }
    if (step.hat) {
      const side = pan(noise() * 0.22);
      side.connect(master);
      burst(side, t + 0.006, 0.19 * step.energy, 0.18, 7900, 'highpass');
    }
    if (step.clap) {
      for (const offset of [0, 0.011, 0.022]) burst(master, t + offset, 0.24, 0.04, 1700, 'bandpass');
      burst(master, t + 0.029, 0.25, 0.25, 1350, 'bandpass');
      burst(room, t + 0.027, 0.24, 0.22, 1900, 'bandpass');
    }
  }

  function harmony({ notes, length }, t, energy) {
    const duration = stepSeconds * length;
    const tail = duration + (length === 32 ? 0.94 : 0.32);
    const swell = gain(0);
    swell.gain.setValueAtTime(0, t).linearRampToValueAtTime(0.048 + energy * 0.018, t + 0.52)
      .linearRampToValueAtTime(0.042 + energy * 0.015, t + duration - 0.12)
      .linearRampToValueAtTime(0, t + tail);
    const warmth = filter('lowpass', 390);
    warmth.frequency.setValueAtTime(390, t).exponentialRampToValueAtTime(620 + 1740 * energy, t + duration * 0.68)
      .exponentialRampToValueAtTime(460, t + tail);
    swell.connect(warmth).connect(pads);
    for (const side of [-1, 1]) {
      const channel = pan(side * 0.86);
      channel.connect(swell);
      for (const note of notes) {
        const detune = side * (5 + noise() * 3);
        const voice = osc(channel, t, 'sawtooth', hz(note), tail, detune);
        voice.detune.setValueAtTime(detune, t).linearRampToValueAtTime(detune + noise() * 4, t + duration);
      }
      const shimmer = gain(0);
      shimmer.gain.setValueAtTime(0, t).linearRampToValueAtTime(0.42, t + duration * 0.8)
        .linearRampToValueAtTime(0, t + tail);
      shimmer.connect(channel);
      osc(shimmer, t, 'triangle', hz(notes[2] + 12), tail, side * 9);
    }
  }

  function synthHook({ pitch, length }, t) {
    const duration = length * stepSeconds;
    const frequency = hz(pitch);
    const level = gain(0);
    level.gain.setValueAtTime(0, t).linearRampToValueAtTime(0.11, t + 0.12)
      .linearRampToValueAtTime(0.08, t + duration * 0.78).linearRampToValueAtTime(0, t + duration + 0.4);
    const cutoff = filter('lowpass', 720, 0.85);
    cutoff.frequency.setValueAtTime(720, t).exponentialRampToValueAtTime(2700, t + duration * 0.43)
      .exponentialRampToValueAtTime(820, t + duration + 0.39);
    cutoff.connect(level).connect(lead);
    const vibrato = gain(0);
    vibrato.gain.setValueAtTime(0, t).linearRampToValueAtTime(6, t + 0.58);
    osc(vibrato, t, 'sine', 4.7, duration + 0.41);
    for (const side of [-1, 1]) {
      const channel = pan(side * 0.76);
      channel.connect(cutoff);
      const voice = osc(channel, t, 'sawtooth', frequency, duration + 0.41);
      voice.detune.setValueAtTime(side * 7 - 26, t).linearRampToValueAtTime(side * 7, t + 0.1);
      vibrato.connect(voice.detune);
    }
    const octave = gain(0.58);
    octave.connect(cutoff);
    osc(octave, t, 'triangle', frequency / 2, duration + 0.41);
  }

  function play(step, t) {
    drums(step, t);
    if (step.pad) harmony(step.pad, t, step.energy);
    if (step.sub !== null) {
      const freq = hz(step.sub.pitch);
      const duration = step.sub.length * stepSeconds * 0.92;
      const body = gain(0);
      const level = 0.17 + 0.16 * step.energy;
      body.gain.setValueAtTime(0, t).linearRampToValueAtTime(level, t + 0.016)
        .linearRampToValueAtTime(level * 0.6, t + duration * 0.63).linearRampToValueAtTime(0, t + duration);
      body.connect(bass);
      osc(body, t, 'sine', freq, duration);
      const bite = filter('lowpass', 240);
      bite.frequency.setValueAtTime(210 + step.energy * 165, t).exponentialRampToValueAtTime(100, t + duration);
      bite.connect(gain(0.44)).connect(body);
      osc(bite, t, 'sawtooth', freq * 2, duration);
    }
    if (step.arp !== null) {
      const t0 = t + (noise() + 1) * 0.0015;
      const color = filter('lowpass', 450, 0.8);
      color.frequency.setValueAtTime(450, t0)
        .exponentialRampToValueAtTime(550 + step.energy * step.accent * 1350, t0 + 0.04)
        .exponentialRampToValueAtTime(320, t0 + 0.28);
      const level = step.accent * (step.section === 'chorus' ? 0.038 : 0.066);
      color.connect(envelope(lead, t0, level, 0.032, 0.54));
      osc(color, t0, 'sawtooth', hz(step.arp), 0.55, -5);
      osc(color, t0, 'triangle', hz(step.arp), 0.55, 5);
    }
    if (step.synth) synthHook(step.synth, t);
  }

  return { play, output, bass, synths };
}

// Measure the actual ducked instruments separately from the kick.
function meter(bus, fullScale) {
  const analyser = new AnalyserNode(bus.context, { fftSize: 2048 });
  const samples = new Float32Array(analyser.fftSize);
  bus.connect(analyser);
  return () => {
    analyser.getFloatTimeDomainData(samples);
    let power = 0;
    for (const sample of samples) power += sample * sample;
    return Math.min(1, Math.sqrt(power / samples.length) / fullScale);
  };
}

// currentTime is the head of the render queue, not the sample at the speakers.
function outputTime(ctx) {
  const stamp = ctx.getOutputTimestamp?.();
  if (stamp?.performanceTime > 0 && Number.isFinite(stamp.contextTime)) {
    return Math.min(ctx.currentTime, stamp.contextTime + (performance.now() - stamp.performanceTime) / 1000);
  }
  return ctx.currentTime - (ctx.baseLatency ?? 0) - (ctx.outputLatency ?? 0);
}

export function createMusic(onError) {
  let session, previousKey;
  let stoppedAt = 0;
  function stop() {
    if (!session) return;
    const { ctx, timer, mix, origin } = session;
    stoppedAt = mix ? Math.max(0, outputTime(ctx) - origin) : 0;
    session = undefined;
    clearInterval(timer);
    if (mix) mix.output.gain.setTargetAtTime(0, ctx.currentTime, 0.025);
    setTimeout(() => ctx.close().catch(onError), 160);
  }

  async function start(allowed = true) {
    if (session) return;
    stoppedAt = 0;
    const ctx = new AudioContext();
    const current = session = { ctx };
    try {
      const [, play] = await Promise.all([ctx.resume(), allowed]);
      if (session !== current) return;
      if (!play) return stop();
      let seed = crypto.getRandomValues(new Uint32Array(1))[0];
      if (keyOffset(seed) === previousKey) seed = (seed + 1) >>> 0;
      previousKey = keyOffset(seed);
      const mix = current.mix = createMix(ctx, seed);
      const origin = current.origin = ctx.currentTime + 0.055;
      current.bass = meter(mix.bass, 0.22);
      current.synths = meter(mix.synths, 0.11);
      const hits = current.hits = [];
      let next = 0, bar = -1, steps;
      function schedule() {
        const elapsed = ctx.currentTime - origin;
        // Retire events on the output clock, not when the next note is queued.
        const cutoff = outputTime(ctx) - origin - 4 * stepSeconds;
        while (hits.length && hits[0].time < cutoff) hits.shift();
        next = Math.max(next, Math.ceil(elapsed / stepSeconds));
        while (next * stepSeconds < elapsed + 0.22) {
          if (bar !== Math.floor(next / 16)) {
            bar = Math.floor(next / 16);
            steps = composeBar(bar, seed);
          }
          const step = steps[next % 16];
          const time = next * stepSeconds;
          mix.play(step, origin + time);
          if (step.kick || step.sub) hits.push({ time, kick: step.kick, sub: step.sub !== null });
          next++;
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
      }, 35);
    } catch (error) {
      if (session === current) {
        stop();
        throw error;
      }
    }
  }

  function snapshot() {
    const quiet = { audioTime: stoppedAt, running: false, pulseStrength: 0, bassPulse: 0, bassStrength: 0, energy: 0, movement: 0 };
    if (!session?.mix) return quiet;
    const { ctx, origin, bass, synths, hits } = session;
    const elapsed = outputTime(ctx) - origin;
    const audioTime = Math.max(0, elapsed);
    if (ctx.state !== 'running' || elapsed < 0) return { ...quiet, audioTime };
    const energy = energyAt(Math.floor(audioTime / (16 * stepSeconds)));
    // Center the peak on the sounding transient. The scheduled lookahead
    // supplies a short lead-in without a second, frame-rate-dependent attack.
    let pulseStrength = 0, bassPulse = 0;
    for (const hit of hits) {
      const age = (audioTime - hit.time) / stepSeconds;
      const phase = age / (age < 0 ? 0.32 : 1.12);
      const pulse = Math.exp(-phase * phase);
      if (hit.kick) pulseStrength = Math.max(pulseStrength, pulse);
      if (hit.sub) bassPulse = Math.max(bassPulse, pulse);
    }
    return { audioTime, running: true, pulseStrength, bassPulse, bassStrength: bass(), energy, movement: synths() };
  }

  return { start, stop, snapshot, get playing() { return Boolean(session?.mix); } };
}
