import { createField } from './field.js';
import { createMarch } from './march.js';
import { Flight } from './path.js';
import { attachSteering } from './steering.js';
import { createMusic } from './music.js';

const canvas = document.querySelector('#liquid');
const heroEl = document.querySelector('.hero');
const stage = document.querySelector('.liquid-stage');
const frame = document.querySelector('.liquid-frame');
const toggle = document.querySelector('#fullscreen');
const sound = document.querySelector('#music');
const status = document.querySelector('#liquid-status');
const fullscreen = () => document.fullscreenElement === stage;

// @morph-state

function preview(gl) {
  const field = createField(gl, [VOLUME]);
  const { uniforms } = field;
  const flight = new Flight();
  const march = createMarch(field, fail);
  const steering = attachSteering(canvas, flight);
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let reduceMotion = motion.matches;
  let previous, animation, morph;
  let resize = true, returning = false, pending = false;
  let expanded = false, insets;
  const music = createMusic(error => {
    controls();
    report(error);
  });
  window.liquidMusic = music;
  // @simulation
  // @events

  function report(error) {
    status.textContent = error.message;
    console.error(error);
  }

  function fail(error) {
    cancelAnimationFrame(animation);
    steering.enable(false);
    stopMusic();
    toggle.disabled = sound.disabled = true;
    report(error);
  }

  function simulate(now) {
    // @liquid-frame
  }

  function fit() {
    // @render-scale
    expanded = fullscreen() || flight.depth > 0;
    stage.classList.toggle('expanded', expanded);
    const home = heroEl.getBoundingClientRect();
    let rect = home;
    if (expanded) {
      const view = stage.getBoundingClientRect();
      const x = heroEl.clientLeft, y = heroEl.clientTop;
      insets = [home.top + y, view.width - home.right + x, view.height - home.bottom + y, home.left + x];
      // The shader measures both axes in units of image height. Give cover
      // enough horizontal overscan that the first frame never zooms vertically.
      const aspect = (home.width - 2 * x) / (home.height - 2 * y);
      rect = { width: Math.max(view.width, view.height * aspect), height: view.height };
      rs = Math.min(rs, Math.sqrt(1500000 / (rect.width * rect.height)));
    }
    ({ W, H } = field.resize(rs, rect));
    march.reset();
    placeFrame();
    resize = false;
  }

  // Keep the original section in flow as the landing rectangle. Move the
  // clip and content together, without reallocating GPU targets every frame.
  function placeFrame() {
    if (!expanded) {
      frame.removeAttribute('style');
      frame.classList.remove('revealing');
      return;
    }
    const edge = reduceMotion ? 0 : 0.5 + 0.5 * Math.cos(Math.PI * flight.progress);
    const chrome = Math.max(0, 1 - flight.progress * 4);
    frame.style.inset = insets.map(px => `${px * edge}px`).join(' ');
    frame.style.setProperty('--edge', edge);
    frame.style.setProperty('--chrome', reduceMotion ? 0 : chrome);
    frame.classList.toggle('revealing', !reduceMotion && chrome > 0);
  }

  // Interpolate between live-reachable states, not the review's fixed A/B
  // timestamps. The underlying simulation keeps advancing through the trip.
  function travel(active) {
    const from = { flow: uniforms.uFlow.value, time: uniforms.uTime.value, tide: uniforms.uTide.value };
    let to = { flow: flowT, time: simT, tide: uniforms.uTide.value };
    let remaining = Flight.duration * (active ? 1 - flight.progress : flight.progress);
    while (remaining > 0) {
      const dt = Math.min(remaining, 1 / 60);
      to = advance(to, dt);
      remaining -= dt;
    }
    morph = { from, to, depth: flight.depth };
    flight.setActive(active);
    steering.enable(active);
  }

  function deform() {
    if (!flight.depth || flight.depth === 1) {
      morph = null;
      return;
    }
    const { from, to, depth } = morph;
    const weight = (flight.depth - depth) / ((flight.active ? 1 : 0) - depth);
    const mix = key => from[key] + weight * (to[key] - from[key]);
    uniforms.uFlow.value = mix('flow');
    uniforms.uTide.value = mix('tide');
    uniforms.uTime.value = mix('time');
    // A tap still starts immediately, regardless of the eased material clock.
    const points = uniforms.uRipples.value;
    for (let i = 2; i < points.length; i += 4) points[i] += uniforms.uTime.value - simT;
  }

  function controls() {
    const label = fullscreen() ? 'Exit fullscreen' : window.AudioContext ? 'Enter fullscreen with music' : 'Enter fullscreen';
    toggle.setAttribute('aria-label', label);
    toggle.title = label;
    toggle.disabled = pending || returning || (!fullscreen() && flight.depth > 0);
    sound.hidden = !fullscreen() || returning || !window.AudioContext;
    sound.textContent = music.playing ? 'PAUSE' : 'PLAY';
  }

  function stopMusic() {
    music.stop();
    controls();
  }

  async function request(enter) {
    pending = true;
    controls();
    // Fullscreen consumes user activation. Unlock audio in the same gesture,
    // but don't schedule a note until the browser grants the request.
    let allowMusic;
    if (enter && window.AudioContext) {
      const permission = new Promise(resolve => { allowMusic = resolve; });
      startMusic(permission);
    }
    try {
      if (enter) await stage.requestFullscreen();
      else await document.exitFullscreen();
    } catch (error) {
      if (fullscreen() && !reduceMotion && !flight.active) travel(true);
      report(error);
    } finally {
      allowMusic?.(fullscreen() && !document.hidden);
      pending = false;
      controls();
    }
  }

  function tick(now) {
    if (document.hidden || (!heroVisible && !fullscreen() && !flight.depth)) {
      previous = undefined;
      lastTs = -1;
    } else {
      if (resize) fit();
      const dt = previous === undefined ? 0.016 : (now - previous) / 1000;
      previous = now;
      simulate(now);
      if (flight.active || flight.depth) {
        flight.update(Math.min(dt, 0.05));
        if (morph) {
          placeFrame();
          deform();
        }
        if (!flight.depth) {
          if (!fullscreen()) fit();
          controls();
        }
      }
      march.draw(flight, dt, flight.depth && music.playing ? music.snapshot() : null);
      if (returning && !flight.depth) {
        returning = false;
        if (fullscreen()) request(false);
      }
    }
    animation = requestAnimationFrame(render);
  }

  function render(now) {
    try {
      tick(now);
    } catch (error) {
      fail(error);
    }
  }

  toggle.hidden = false;
  controls();
  toggle.onclick = () => {
    status.textContent = '';
    if (!fullscreen()) return request(true);
    returning = true;
    stopMusic();
    if (flight.active) travel(false);
    if (!flight.depth) {
      returning = false;
      request(false);
    }
  };
  async function startMusic(allowed) {
    sound.disabled = true;
    try {
      await music.start(allowed);
    } catch (error) {
      report(error);
    } finally {
      sound.disabled = false;
      controls();
    }
  }
  sound.onclick = () => {
    status.textContent = '';
    if (music.playing) stopMusic();
    else startMusic();
  };
  for (const event of ['pointerdown', 'pointermove']) {
    toggle.parentElement.addEventListener(event, e => e.stopPropagation());
  }
  document.addEventListener('fullscreenchange', () => {
    resize = true;
    returning = false;
    reduceMotion = motion.matches;
    if (fullscreen()) {
      if (!reduceMotion) travel(true);
    } else {
      if (flight.active) travel(false);
      stopMusic();
    }
    controls();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && fullscreen() && !returning && !pending) toggle.click();
  });
  motion.addEventListener('change', () => {
    reduceMotion = motion.matches;
    resize = true;
    if (reduceMotion) {
      flight.setActive(false);
      flight.progress = 0;
      flight.update(0);
      steering.enable(false);
      march.reset();
      morph = null;
    } else if (fullscreen() && !returning) travel(true);
    controls();
  });
  document.addEventListener('visibilitychange', () => {
    previous = undefined;
    lastTs = -1;
    ptr.active = false;
    steering.reset();
    march.reset();
    if (document.hidden) stopMusic();
  });
  window.addEventListener('resize', () => { resize = true; });
  canvas.addEventListener('webglcontextlost', () => fail(new Error('WebGL context lost. Reload the page.')));
  fit();
  animation = requestAnimationFrame(render);
}

const gl = document.fullscreenEnabled && stage.requestFullscreen && document.exitFullscreen &&
  canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false });
if (gl) preview(gl);
