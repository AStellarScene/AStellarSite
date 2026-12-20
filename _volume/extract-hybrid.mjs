import { readFileSync, writeFileSync } from 'node:fs';

// Extract the engine core (constants, helpers, state, DSP, voices, scheduler)
// from the Hybrid Dance Studio v3.5 single-file page, dropping all UI.
// Result: _volume/hybrid-engine.js exporting createHybridEngine().
const src = readFileSync('/Users/adaml/Downloads/Original Hybrid Dance Studio v3.5.html', 'utf8');
const script = src.slice(src.indexOf('<script>') + '<script>'.length, src.lastIndexOf('</script>'));
// Drop the IIFE wrapper.
let body = script.replace(/^\s*\(\(\) => \{\s*"use strict";/, '').replace(/\}\)\(\);\s*$/, '');
// Drop everything from the JSON/MIDI export helpers onward (UI exports,
// then section 6 UI rendering) — the engine core ends before specJson().
const cutAt = body.indexOf('    function specJson()');
if (cutAt < 0) throw new Error('specJson marker not found');
body = body.slice(0, cutAt);
// Strip DOM calls from play()/pause()/randomizeAndPlay().
body = body
  .replace('      const b = document.getElementById("btnPlay"); b.textContent = "■ PAUSE"; b.classList.add("play-on");\n', '')
  .replace('      const b = document.getElementById("btnPlay"); b.textContent = "▶ PLAY"; b.classList.remove("play-on");\n', '')
  .replace('      const hb = document.getElementById("btnRand"); hb.classList.remove("pulse"); void hb.offsetWidth; hb.classList.add("pulse");\n', '')
  .replace('      state.stageIdx = 0; state.bar = 0; state.step = 0; state.beatAcc = 0; state.pass = 0;\n      refreshLoop(false); updateDelay(); updateSoundscape(); applyTheme(); syncUI();\n      setTimeout(play, 60);\n      toast(`New Song Seed #${state.seed}`);',
           '      state.stageIdx = 0; state.bar = 0; state.step = 0; state.beatAcc = 0; state.pass = 0;\n      refreshLoop(false); updateDelay(); updateSoundscape();\n      play();')
  .replace('      initAudio(); if (ctx.state === "suspended") ctx.resume();', '      initAudio(); resumeCtx();')
  // The engine API below defines pause(); rename the original transport fn.
  .replace('    function pause() {', '    function pausePlayback() {')
  // Pause must choke the master chain: the soundscape sources feed
  // antiClick and would otherwise keep sounding after exit.
  .replace('    function pausePlayback() {\n      state.playing = false;\n      if (sched) { clearInterval(sched); sched = null; }\n      if (ctx && buildHpf) buildHpf.frequency.setTargetAtTime(20, ctx.currentTime, 0.04);\n    }',
           '    function pausePlayback() {\n      state.playing = false;\n      if (sched) { clearInterval(sched); sched = null; }\n      if (ctx && buildHpf) buildHpf.frequency.setTargetAtTime(20, ctx.currentTime, 0.04);\n      if (ctx && antiClick) {\n        antiClick.gain.cancelScheduledValues(ctx.currentTime);\n        antiClick.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.03);\n      }\n    }')
  // Track the last lead pitch so the visualizer can shape bright areas by it.
  .replace('    function trigLead(t, m, dur, e) {', '    function trigLead(t, m, dur, e) {\n      state.lastLeadNote = m;');

const header = `// Hybrid Dance Studio v3.5 engine core, extracted from
// "Original Hybrid Dance Studio v3.5.html" (UI removed). A 14-bus, non-FM
// Web Audio engine: every play() generates a fresh seed and parameter set
// (archetype weights, key, mode, tempo, swing, sculpt, motif), so each
// start is a new composition. Bus meters feed snapshot() for the visualizer.
//
// Do not edit by hand: regenerate with extract-hybrid.mjs.

export function createHybridEngine(onError = err => console.error(err)) {
`;

const footer = `
  let resumeRetry = null;
  function resumeCtx() {
    if (!ctx) return;
    ctx.resume().catch(() => {});
    if (resumeRetry) clearInterval(resumeRetry);
    resumeRetry = setInterval(() => {
      if (!ctx || ctx.state === 'running') {
        clearInterval(resumeRetry);
        resumeRetry = null;
        return;
      }
      ctx.resume().catch(() => {});
    }, 200);
  }

  function start() {
    // Every play generates a new composition (see randomizeAndPlay).
    try {
      randomizeAndPlay();
    } catch (error) {
      onError(error);
    }
  }

  function pause() {
    if (resumeRetry) { clearInterval(resumeRetry); resumeRetry = null; }
    pausePlayback();
  }

  function toggle() {
    if (state.playing) pause();
    else start();
  }

  // Per-frame telemetry for the visualizer. Call once per frame: bus
  // meters decay here, matching the studio's own render loop.
  function snapshot() {
    BUSES.forEach(b => {
      state.busMeter[b.id] *= 0.86;
      state.busDuck[b.id] *= 0.8;
    });
    const buses = {};
    for (const b of BUSES) buses[b.id] = { meter: state.busMeter[b.id] || 0, duck: state.busDuck[b.id] || 0, vol: state.busVol[b.id] };
    let rms = 0, bass = 0, mid = 0, high = 0;
    if (ctx && anaFft) {
      const fd = new Uint8Array(anaFft.frequencyBinCount);
      anaFft.getByteFrequencyData(fd);
      const mean = range => { let s = 0; for (let i = range[0]; i < range[1]; i++) s += fd[i]; return s / Math.max(1, range[1] - range[0]) / 255; };
      bass = mean([1, 8]); mid = mean([8, 64]); high = mean([64, fd.length]);
      const td = new Float32Array(anaScope ? anaScope.fftSize : 512);
      (anaScope || anaFft).getFloatTimeDomainData(td);
      rms = Math.sqrt(td.reduce((sum, v) => sum + v * v, 0) / td.length);
    }
    const bus = id => buses[id]?.meter || 0;
    return {
      audioTime: ctx ? ctx.currentTime : 0,
      running: Boolean(state.playing && ctx && ctx.state === 'running'),
      pulseStrength: bus('kick'),
      bassPulse: Math.max(bus('sub'), bus('mid_bass')),
      bassStrength: bus('sub'),
      energy: state.energy || 0,
      movement: (bus('hats') + bus('modal_arp') + bus('lead')) / 3,
      rms, bass, mid, high,
      buses,
      seed: state.seed,
      bpm: state.bpm,
      swing: state.swing,
      key: state.key,
      mode: state.mode,
      stage: STAGES[state.stageIdx]?.id ?? null,
      stageLabel: STAGES[state.stageIdx]?.label ?? null,
      bar: state.bar,
      beat: state.beat,
      step: state.step,
      hpfHz: state.hpfHz || 20,
      inHole: Boolean(state.inHole),
      leadNote: state.lastLeadNote ?? null,
      leadNorm: state.lastLeadNote == null ? 0.5 : Math.min(1, Math.max(0, (state.lastLeadNote - 60) / 26)),
      chordRootPc: state.loop[state.chordIdx % Math.max(1, state.loop.length)]?.rootPc ?? null,
      voicing: [...state.activeV],
      weights: { ...state.weights },
      sculpt: { ...state.sculpt },
      playing: state.playing,
    };
  }

  return {
    start,
    pause,
    toggle,
    snapshot,
    get playing() { return Boolean(state.playing); },
    get state() { return state; },
  };
}
`;

const out = header + body + footer;
if (/document\.|window\.addEventListener|btnPlay|btnRand|toast\(|syncUI\(|applyTheme\(/.test(out)) {
  throw new Error('UI/DOM reference survived extraction');
}
writeFileSync(new URL('./hybrid-engine.js', import.meta.url), out);
console.log(`wrote hybrid-engine.js (${out.split('\\n').length} lines)`);
