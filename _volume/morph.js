import { createField } from './field.js';

const canvas = document.querySelector('canvas');
const play = document.querySelector('#play');
const pick = document.querySelector('#pick');
const scrub = document.querySelector('#scrub');
const status = document.querySelector('#status');
const clock = document.querySelector('#clock');
const start = document.querySelector('#start');
const end = document.querySelector('#end');

// The build inserts the homepage's time integration, including its detuned tide.
function advance(state, dt) {
  let simT = state.time, flowT = state.flow;
  const speedScale = 1;
  // @tide
  return { time: simT, flow: flowT, tide: tideGain };
}

function firstTurningPoints() {
  let state = advance({ time: 0, flow: 0 }, 0.016);
  let rising = true;
  const points = [];
  for (let i = 0; i < 3600; i++) {
    const next = advance(state, 1 / 60);
    if ((next.tide > state.tide) !== rising) {
      points.push(state);
      if (points.length === 2) return points;
      rising = !rising;
    }
    state = next;
  }
  throw new Error('Could not find two turning points in the homepage tide.');
}

function fail(message) {
  status.textContent = message;
  play.disabled = pick.disabled = scrub.disabled = true;
}

window.addEventListener('error', event => fail(event.message));
canvas.addEventListener('webglcontextlost', () => fail('WebGL context lost. Reload to review.'));

function review() {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false });
  if (!gl) return fail('WebGL2 is required for the morph.');
  const field = createField(gl, [VOLUME]);
  const { uniforms } = field;
  let [a, b] = firstTurningPoints();
  let phase = 0, direction = 1;
  let mode = 'morph';
  let live, previous, animation;
  let playing = false;

  function draw() {
    const weight = (1 - Math.cos(Math.PI * phase)) / 2;
    const mix = key => a[key] + (b[key] - a[key]) * weight;
    const state = live ?? { time: mix('time'), flow: mix('flow'), tide: mix('tide') };
    uniforms.uFlow.value = state.flow;
    uniforms.uTime.value = state.time;
    uniforms.uTide.value = state.tide;
    field.draw();
    clock.textContent = `Flow ${state.flow.toFixed(4)} · Tide ${state.tide.toFixed(4)}`;
    scrub.valueAsNumber = weight;
    if (mode === 'mark-b') pick.disabled = state.time <= a.time;
  }

  function updateControls() {
    const choosing = mode !== 'morph';
    play.disabled = scrub.disabled = choosing;
    play.textContent = playing ? 'Pause' : 'Play';
    pick.disabled = mode === 'approach';
    pick.textContent = live ? (mode === 'mark-a' ? 'Mark A' : 'Mark B') : 'Pick live frames';
    start.textContent = mode === 'mark-a' ? 'A · —' : `A · ${a.time.toFixed(3)} s`;
    end.textContent = live ? 'B · —' : `B · ${b.time.toFixed(3)} s`;
  }

  function tick(now) {
    const dt = previous === undefined ? 0 : Math.min((now - previous) / 1000, 0.05);
    previous = now;
    if (live) {
      live = advance(live, dt);
    } else {
      phase += direction * dt / (b.time - a.time);
      if (phase >= 1 || phase <= 0) {
        phase = Math.max(0, Math.min(1, phase));
        direction = phase === 1 ? -1 : 1;
        if (phase === 1 && mode === 'approach') {
          // Continue the actual simulation from B, never jump from a mixed state.
          live = b;
          mode = 'mark-a';
          status.textContent = 'Live flow. Mark A when you see the starting fold.';
          updateControls();
        }
      }
    }
    draw();
    animation = requestAnimationFrame(tick);
  }

  function setPlaying(value) {
    cancelAnimationFrame(animation);
    playing = value;
    previous = undefined;
    if (playing) animation = requestAnimationFrame(tick);
    updateControls();
  }

  play.onclick = () => setPlaying(!playing);
  scrub.oninput = () => {
    setPlaying(false);
    phase = Math.acos(1 - 2 * scrub.valueAsNumber) / Math.PI;
    if (phase === 0 || phase === 1) direction = phase === 0 ? 1 : -1;
    draw();
  };
  pick.onclick = () => {
    if (mode === 'morph') {
      mode = 'approach';
      direction = 1;
      status.textContent = 'Continuing to B, then running the live flow for selection.';
      setPlaying(true);
    } else if (mode === 'mark-a') {
      a = live;
      mode = 'mark-b';
      status.textContent = 'Mark B to morph back to A and repeat.';
    } else {
      b = live;
      live = undefined;
      phase = 1;
      direction = -1;
      mode = 'morph';
      status.textContent = 'Your two live frames. Pause or scrub to inspect the folds.';
    }
    updateControls();
    draw();
  };

  function resize() {
    // @render-scale
    field.resize(rs);
    const { x, y } = uniforms.uRes.value;
    canvas.style.width = `min(100%, 70svh * ${x / y})`;
    draw();
  }
  document.addEventListener('visibilitychange', () => { previous = undefined; });
  window.addEventListener('resize', resize);
  resize();
  setPlaying(!matchMedia('(prefers-reduced-motion: reduce)').matches);
}

review();
