// Homepage hero music controller backed by the unified ASTELLAR MASTER engine.
// Every start rolls a fresh seed, key (never repeating the previous key),
// tempo (110–124 BPM), and mood balance (cinema / balanced / groove), then
// streams voice-led 16-bar macro arcs indefinitely with WebKit-safe lookahead.

import { outputTime } from './engines/dsp.js';
import { chooseSessionProfile, createScore, createSynth } from './engines/engine-master.js';

function freshSeed() {
  if (globalThis.crypto?.getRandomValues) {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0] || 0x44AFC0E6;
  }
  return (Date.now() ^ 0x9E3779B9) >>> 0;
}

export function createMusic(onError = err => console.error(err)) {
  let session;
  let lastKeyIdx = -1;
  let stoppedAt = 0;

  function stop() {
    if (!session) return;
    const { ctx, timer, synth, origin } = session;
    stoppedAt = synth ? Math.max(0, outputTime(ctx) - origin) : 0;
    session = undefined;
    clearInterval(timer);
    if (synth) {
      const now = ctx.currentTime;
      synth.console.volume.gain.cancelScheduledValues(now);
      synth.console.volume.gain.setTargetAtTime(0, now, 0.03);
      synth.dispose?.(now + 0.14);
    }
    setTimeout(() => ctx.close().catch(() => {}), 180);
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

      const seed = freshSeed();
      const profile = chooseSessionProfile(seed, lastKeyIdx);
      lastKeyIdx = profile.keyIdx;

      const beatSeconds = 60 / profile.bpm;
      const stepSeconds = beatSeconds / 4;
      const barSeconds = beatSeconds * 4;

      const synth = current.synth = createSynth(ctx, { bpm: profile.bpm, beatSeconds, stepSeconds, barSeconds }, profile);
      const score = current.score = createScore(seed, profile);
      current.profile = profile;
      current.seed = seed;
      current.stepSeconds = stepSeconds;
      current.origin = ctx.currentTime + 0.055;
      current.nextElapsed = 0;
      current.boundaries = [];
      current.pendingBar = score.next();

      function schedule() {
        const elapsed = ctx.currentTime - current.origin;
        // Generous 0.65 s lookahead keeps WebKit/Safari smooth across GC pauses.
        while (current.nextElapsed < elapsed + 0.65) {
          const bar = current.pendingBar;
          const nextBar = score.next();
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

  function snapshot() {
    const quiet = {
      audioTime: stoppedAt,
      running: false,
      pulseStrength: 0,
      bassPulse: 0,
      bassStrength: 0,
      energy: 0,
      movement: 0
    };
    if (!session?.synth) return quiet;
    const { ctx, origin, boundaries, stepSeconds } = session;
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
        const p = pulseAt(start + note.step * stepSeconds);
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
      movement: data?.movement ?? 0
    };
  }

  return {
    start,
    stop,
    snapshot,
    get playing() { return Boolean(session?.synth); }
  };
}
