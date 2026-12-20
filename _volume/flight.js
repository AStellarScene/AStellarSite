import { createField } from './field.js';
import { createMarch } from './march.js';
import { Flight } from './path.js';
import { attachSteering } from './steering.js';
import { requestWebGL2 } from './webgl2.js';

const canvas = document.querySelector('canvas');
const enter = document.querySelector('#enter');
const hold = document.querySelector('#hold');
const pause = document.querySelector('#pause');
const status = document.querySelector('#status');
const meter = document.querySelector('#meter');
let animation;

function fail(error) {
  cancelAnimationFrame(animation);
  status.textContent = error.message;
  enter.disabled = hold.disabled = pause.disabled = true;
  console.error(error);
}

window.addEventListener('error', event => fail(event.error || new Error(event.message)));
canvas.addEventListener('webglcontextlost', () => fail(new Error('WebGL context lost. Reload the study.')));

function review() {
  const ctx = requestWebGL2(canvas);
  if (!ctx) return fail(new Error('WebGL2 is required for the flight study.'));
  const gl = ctx.gl;
  const field = createField(gl, [VOLUME]);
  const { uniforms } = field;
  const flight = new Flight();
  const march = createMarch(field, fail, ctx.hdr);
  const heroEl = canvas;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let reduceMotion = motion.matches;
  let held = false, paused = false, previous, frames = 0, elapsed = 0;
  // @simulation
  // @events
  const steering = attachSteering(canvas, flight);

  function advance(now) {
    // @liquid-frame
  }

  function resize() {
    // @render-scale
    ({ W, H } = field.resize(rs));
    const { x, y } = uniforms.uRes.value;
    canvas.style.width = `min(100%, 74svh * ${x / y})`;
    march.reset();
    if (paused) march.draw(flight, 0);
  }

  function controls() {
    enter.disabled = reduceMotion;
    enter.textContent = flight.active ? 'Return' : 'Enter volume';
    pause.textContent = paused ? 'Play' : 'Pause';
    hold.textContent = held ? 'Release liquid' : 'Hold liquid';
    hold.setAttribute('aria-pressed', String(held));
    status.textContent = reduceMotion ? 'Reduced motion · Flat view only.'
      : flight.cruising ? 'In flight · Move or drag to steer. Esc returns.'
      : flight.active ? 'Entering the folds…'
      : flight.depth ? 'Returning to the front…'
      : 'Canonical view · Enter to travel automatically.';
  }

  function tick(now) {
    if (!document.hidden && heroVisible) {
      const dt = previous === undefined ? 0.016 : (now - previous) / 1000;
      previous = now;
      if (!held || simT === 0) advance(now);
      const wasCruising = flight.cruising;
      const wasMoving = flight.depth > 0;
      if (flight.active || wasMoving) flight.update(Math.min(dt, 0.05));
      if (wasCruising !== flight.cruising || (wasMoving && !flight.depth)) controls();
      march.draw(flight, dt);
      elapsed += dt;
      frames++;
      if (elapsed >= 0.5) {
        meter.textContent = `${Math.round(frames / elapsed)} fps · Depth ${flight.depth.toFixed(2)}`;
        elapsed = frames = 0;
      }
    } else {
      previous = undefined;
      lastTs = -1;
    }
    animation = requestAnimationFrame(tick);
  }

  function resume() {
    cancelAnimationFrame(animation);
    previous = undefined;
    lastTs = -1;
    paused = false;
    controls();
    animation = requestAnimationFrame(tick);
  }

  function travel(enabled) {
    flight.setActive(enabled);
    steering.enable(enabled);
    resume();
  }

  enter.onclick = () => travel(!flight.active);
  pause.onclick = () => {
    if (paused) return resume();
    paused = true;
    cancelAnimationFrame(animation);
    controls();
  };
  hold.onclick = () => {
    held = !held;
    lastTs = -1;
    controls();
  };
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && flight.active) travel(false);
  });
  document.addEventListener('visibilitychange', () => {
    previous = undefined;
    lastTs = -1;
    ptr.active = false;
    steering.reset();
    march.reset();
  });
  motion.addEventListener('change', () => {
    reduceMotion = motion.matches;
    if (reduceMotion) {
      flight.progress = 0;
      flight.setActive(false);
      flight.update(0);
      steering.enable(false);
      march.reset();
      march.draw(flight, 0);
    }
    controls();
  });
  window.addEventListener('resize', resize);
  resize();
  resume();
}

review();
