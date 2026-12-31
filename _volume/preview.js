import { createField } from './field.js';
import { createMarch } from './march.js';
import { Flight } from './path.js';
import { attachSteering } from './steering.js';
import { createHybridEngine } from './hybrid-engine.js';
import { requestWebGL2 } from './webgl2.js';

const canvas = document.querySelector('#liquid');
const heroEl = document.querySelector('.hero');
const stage = document.querySelector('.liquid-stage');
const frame = document.querySelector('.liquid-frame');
const toggle = document.querySelector('#fullscreen');
const sound = document.querySelector('#music');
const status = document.querySelector('#liquid-status');
// Generator switch: expand + music stay in this file, and run only when
// the homepage marks the feature on and both controls are present.
const expandMusic = heroEl?.dataset.heroExpandMusic === 'on' && !!toggle && !!sound;
// No browser fullscreen: the hero expands to fill the tab via .expanded.

// @morph-state

function preview(gl, hdrDisplay = false) {
  const field = createField(gl, [VOLUME]);
  const { uniforms } = field;
  const flight = new Flight();
  const march = createMarch(field, fail, hdrDisplay);
  const steering = attachSteering(canvas, flight);
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let reduceMotion = motion.matches;
  let previous, animation, morph;
  let resize = true, returning = false;
  let expanded = false, insets, userExpanded = false;
  const music = expandMusic ? createHybridEngine(error => {
    controls();
    report(error);
  }) : null;
  if (music) window.liquidMusic = music;
  if (canvas) canvas.dataset.heroLive = '1';
  // @simulation
  // @events

  function report(error) {
    if (status) status.textContent = error.message;
    console.error(error);
  }

  function fail(error) {
    cancelAnimationFrame(animation);
    steering.enable(false);
    if (expandMusic) {
      stopMusic();
      toggle.disabled = sound.disabled = true;
    }
    report(error);
  }

  function simulate(now) {
    // @liquid-frame
  }

  function fit() {
    // @render-scale
    expanded = userExpanded || flight.depth > 0;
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
    if (!expandMusic) return;
    const label = userExpanded ? 'Exit expanded view' : window.AudioContext ? 'Expand hero with music' : 'Expand hero';
    toggle.setAttribute('aria-label', label);
    toggle.title = label;
    toggle.disabled = returning || (!userExpanded && flight.depth > 0);
    sound.hidden = !window.AudioContext || !userExpanded;
    sound.textContent = music.playing ? 'PAUSE' : 'PLAY';
  }

  function stopMusic() {
    if (!music) return;
    music.pause();
    controls();
  }

  // Expand in-tab (no browser fullscreen): the stage becomes fixed inset:0,
  // the flight travels out, and a fresh composition starts in this gesture.
  function expand() {
    userExpanded = true;
    resize = true;
    if (!reduceMotion) travel(true);
    music.start();
    fit();
    controls();
  }

  function collapse() {
    userExpanded = false;
    returning = true;
    music.pause();
    if (flight.active) travel(false);
    if (!flight.depth) {
      returning = false;
      resize = true;
      fit();
    }
    controls();
  }

  function tick(now) {
    if (document.hidden || (!heroVisible && !userExpanded && !flight.depth)) {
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
          if (!userExpanded) fit();
          controls();
        }
      }
      march.draw(flight, dt, flight.depth && music && music.playing ? music.snapshot() : null);
      if (returning && !flight.depth) {
        returning = false;
        resize = true;
        fit();
        controls();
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

  if (expandMusic) {
    toggle.hidden = false;
    controls();
    toggle.onclick = () => {
      status.textContent = '';
      if (!userExpanded) expand();
      else collapse();
    };
    sound.onclick = () => {
      status.textContent = '';
      if (music.playing) stopMusic();
      else {
        // Every play generates a new composition.
        music.start();
        controls();
      }
    };
    for (const event of ['pointerdown', 'pointermove']) {
      toggle.parentElement.addEventListener(event, e => e.stopPropagation());
    }
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && userExpanded && !returning) toggle.click();
    });
  }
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
    } else if (userExpanded && !returning) travel(true);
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

// ?flat keeps the WebGL1 fallback (used by the verification harness).
const ctx = !new URLSearchParams(location.search).has('flat') ? requestWebGL2(canvas) : null;
if (ctx) preview(ctx.gl, ctx.hdr);
