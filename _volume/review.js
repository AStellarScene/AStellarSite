import { createField } from './field.js';

const canvas = document.querySelector('canvas');
const play = document.querySelector('#play');
const step = document.querySelector('#step');
const probe = document.querySelector('#probe');
const result = document.querySelector('#result');
const clock = document.querySelector('#clock');
const label = document.querySelector('#label');

function fail(message) {
  result.textContent = message;
  play.disabled = step.disabled = probe.disabled = true;
}

window.addEventListener('error', event => fail(event.message));
canvas.addEventListener('webglcontextlost', () => fail('WebGL context lost. Reload to compare.'));

function compare(gl, width, height) {
  const pixels = new Uint8Array(2 * width * height * 4);
  gl.readPixels(0, 0, 2 * width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR) throw new Error('Pixel readback failed.');
  const stride = width * 4;
  let changed = 0, max = 0, minRed = 255, maxRed = 0;
  for (let row = 0; row < pixels.length; row += 2 * stride) {
    for (let i = row; i < row + stride; i += 4) {
      minRed = Math.min(minRed, pixels[i]);
      maxRed = Math.max(maxRed, pixels[i]);
      const delta = Math.max(
        Math.abs(pixels[i] - pixels[i + stride]),
        Math.abs(pixels[i + 1] - pixels[i + stride + 1]),
        Math.abs(pixels[i + 2] - pixels[i + stride + 2])
      );
      if (delta) changed++;
      max = Math.max(max, delta);
    }
  }
  if (minRed === maxRed) throw new Error('No variation in reference. Cannot compare.');
  return `${changed.toLocaleString()} / ${(width * height).toLocaleString()} pixels differ · max RGB delta ${max}/255`;
}

function review() {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false });
  if (!gl) return fail('WebGL2 is required for the comparison.');
  const field = createField(gl, [FLAT, VOLUME]);
  const { uniforms } = field;

  const heroEl = canvas;
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let paused = reduceMotion;
  let animation;
  // @simulation
  // @events

  function resize() {
    // @render-scale
    ({ W, H } = field.resize(rs));
    document.querySelector('#size').textContent = `${uniforms.uRes.value.x} × ${uniforms.uRes.value.y} per view`;
  }

  function render() {
    const { x: width, y: height } = uniforms.uRes.value;
    field.draw();
    clock.textContent = `t ${simT.toFixed(3)} s · flow ${flowT.toFixed(4)}`;
    if (paused) result.textContent = compare(gl, width, height);
  }

  function frame(now) {
    // @advance
    uniforms.uFlow.value = flowT;
    uniforms.uTime.value = simT;
    uniforms.uTide.value = tideGain;
    uniforms.uFade.value = fade;
    uniforms.uMouse.value.set(toFlowX(ptr.x), toFlowY(ptr.y));
    uniforms.uVel.value.set(vx, vy);
    uniforms.uOn.value = presence;
    uniforms.uWake.value.set(toFlowX(wake.x), toFlowY(wake.y));
    uniforms.uWakeStr.value = wake.str;
    uniforms.uPool.value = pool;
    for (let i = 0; i < ripples.length; i++) {
      const rp = ripples[i];
      if (rp.live && simT - rp.t0 > 5.2) rp.live = 0;
      uniforms.uRipples.value.set([rp.x, rp.y, rp.t0, rp.live], 4 * i);
    }
    render();
  }

  function tick(now) {
    frame(now);
    if (!paused) animation = requestAnimationFrame(tick);
  }

  function setPaused(value) {
    paused = value;
    cancelAnimationFrame(animation);
    play.textContent = paused ? 'Play' : 'Pause & compare';
    if (!paused) {
      result.textContent = 'Shared clock and pointer · move or tap either pane';
      lastTs = -1;
      animation = requestAnimationFrame(tick);
    }
  }

  function setDepth(depth) {
    uniforms.uDepth.value = depth;
    label.textContent = depth ? 'Depth probe · 0 → 1' : '3D field · z = 0';
    probe.textContent = depth ? 'Return to z = 0' : 'Probe depth';
  }

  play.onclick = () => {
    setDepth(0);
    setPaused(!paused);
    if (paused) render();
  };
  step.onclick = () => {
    setPaused(true);
    setDepth(0);
    frame(lastTs + 1000 / 60);
  };
  probe.onclick = () => {
    setPaused(true);
    setDepth(1 - uniforms.uDepth.value);
    render();
  };
  window.addEventListener('resize', () => {
    resize();
    render();
  });
  resize();
  setPaused(paused);
  if (paused) frame(performance.now());
}

review();
