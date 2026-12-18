import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { verifyFlight, verifyFlightCache, verifyPath } from './verify-flight.js';
import { verifyPreview, verifyScore } from './verify-preview.js';

// Run the shipped homepage with and without the fullscreen enhancement.
// Drive both pages with identical frame timestamps and normalized gestures.
const reference = '../index.html?flat';
async function capture(page, file) {
  await page.goto(new URL(file, import.meta.url).href);
  return page.evaluate(async webgl1 => {
    const liquid = document.querySelector('#liquid');
    const canvas = liquid || document.querySelector('canvas');
    const target = liquid ? document.querySelector('.hero') : canvas;
    const gl = canvas.getContext(webgl1 ? 'webgl' : 'webgl2');
    const panes = document.querySelector('#probe') ? 2 : 1;
    const width = canvas.width / panes;
    const height = canvas.height;
    function pointer(type, x, y) {
      const rect = canvas.getBoundingClientRect();
      const w = liquid ? Math.floor(target.getBoundingClientRect().width) : rect.width / panes;
      const h = liquid ? Math.floor(target.getBoundingClientRect().height) : rect.height;
      target.dispatchEvent(new PointerEvent(type, {
        clientX: rect.left + (panes - 1 + x) * w,
        clientY: rect.top + y * h
      }));
    }

    const frames = [];
    let time = 1000;
    for (let i = 0; i <= 111; i++) {
      if (i === 2) pointer('pointermove', 0.5, 0.5);
      if (i === 3) pointer('pointerdown', 0.625, 0.25);
      if (i === 5) pointer('pointerleave', 0, 0);
      window.advance(time);
      time += i < 5 ? 1000 / 60 : 50;
      // Sample the ripple in flight and again after the hero retires it at 5.2 s.
      if (i > 5 && i !== 45 && i !== 111) continue;
      frames.push(await window.frameHash(gl, (panes - 1) * width));
    }
    return { width, height, frames };
  }, file === reference);
}

async function verifyMorph(page) {
  await page.goto(new URL('stage-2.html', import.meta.url).href);
  const morph = await page.evaluate(async () => {
    const gl = document.querySelector('canvas').getContext('webgl2');
    const scrub = document.querySelector('#scrub');
    function sample(weight) {
      scrub.valueAsNumber = weight;
      scrub.dispatchEvent(new Event('input'));
      const program = gl.getParameter(gl.CURRENT_PROGRAM);
      if (gl.getUniform(program, gl.getUniformLocation(program, 'uDepth')) !== 0) {
        throw new Error('The morph left the canonical plane');
      }
      return window.frameHash(gl);
    }
    const initial = await Promise.all([sample(0), sample(0.5), sample(1)]);
    document.querySelector('#pick').click();
    window.advance(0);
    window.advance(40);
    const a = window.frameHash(gl);
    document.querySelector('#pick').click();
    for (let i = 2; i <= 11; i++) window.advance(i * 40);
    const b = window.frameHash(gl);
    document.querySelector('#pick').click();
    const marked = await Promise.all([a, b]);
    const replayed = await Promise.all([sample(0), sample(1)]);
    return { initial, marked, replayed };
  });
  assert.notEqual(morph.marked[0], morph.marked[1]);
  assert.deepEqual(morph.replayed, morph.marked, 'Live picks must survive scrubbing');

  await page.goto(new URL(reference, import.meta.url).href);
  const expected = await page.evaluate(async () => {
    const gl = document.querySelector('#liquid').getContext('webgl');
    const points = [];
    let rising = true;
    let previous;
    for (let i = 0; i < 3600; i++) {
      window.advance(1000 + i * 1000 / 60);
      const program = gl.getParameter(gl.CURRENT_PROGRAM);
      const read = name => gl.getUniform(program, gl.getUniformLocation(program, name));
      const state = { uFlow: read('uFlow'), uTime: read('uTime'), uTide: read('uTide') };
      if (previous && (state.uTide > previous.uTide) !== rising) {
        points.push(previous);
        if (points.length === 2) break;
        rising = !rising;
      }
      previous = state;
    }
    const [a, b] = points;
    // Re-evaluate the original shader, not a blend of the two endpoint images.
    const program = gl.getParameter(gl.CURRENT_PROGRAM);
    return Promise.all([0, 0.5, 1].map(weight => {
      for (const key of Object.keys(a)) {
        gl.uniform1f(gl.getUniformLocation(program, key), a[key] + weight * (b[key] - a[key]));
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return window.frameHash(gl);
    }));
  });
  assert.equal(new Set(expected).size, 3);
  assert.deepEqual(morph.initial, expected, 'Expected original field at A, interpolated uniforms and B');
}

verifyPath();
const browser = await chromium.launch({ channel: 'chrome' });
try {
  for (const [width, height, deviceScaleFactor] of [[1440, 900, 1], [390, 844, 3]]) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor });
    await page.addInitScript(() => {
      if (location.search === '?flat') Object.defineProperty(document, 'fullscreenEnabled', { value: false });
      const callbacks = new Map();
      let id = 0;
      window.requestAnimationFrame = callback => {
        callbacks.set(++id, callback);
        return id;
      };
      window.cancelAnimationFrame = key => callbacks.delete(key);
      window.advance = time => {
        const pending = [...callbacks.values()];
        callbacks.clear();
        for (const fn of pending) fn(time);
      };
      window.frameHash = async (gl, x = 0) => {
        const width = gl.drawingBufferWidth - x;
        const height = gl.drawingBufferHeight;
        const bytes = new Uint8Array(width * height * 4);
        gl.readPixels(x, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
        if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR) throw new Error('WebGL readback failed');
        return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)).toHex();
      };
    });
    const original = await capture(page, reference);
    assert.deepEqual(await capture(page, '../index.html'), original, 'Homepage changed the flat hero');
    if (width === 1440) await verifyPreview(page);
    const port = await capture(page, 'stage-1.html');
    assert.equal(new Set(original.frames).size, original.frames.length, 'Expected distinct animated frames');
    assert.deepEqual(port, original, `Canonical mismatch at ${width} × ${height}`);
    const [probe, reset] = await page.evaluate(() => [1, 0].map(() => {
      document.querySelector('#probe').click();
      return document.querySelector('#result').textContent;
    }));
    assert.match(probe, /^[1-9].*pixels differ/);
    assert.match(reset, /^0 \/ .*max RGB delta 0\/255$/);
    console.log(`${width} × ${height}, DPR ${deviceScaleFactor}: ${port.frames.length} exact WebGL1 matches; probe: ${probe}; reset: ${reset}`);
    await verifyMorph(page);
    console.log('Morph: exact original at A, midpoint and B; both live picks restored.');
    const flight = await capture(page, 'stage-3.html');
    assert.deepEqual(flight, original, 'Flight changed the flat hero');
    await verifyFlight(page);
    if (deviceScaleFactor === 1) await verifyFlightCache(page);
    await page.close();
  }
  await verifyScore(browser);
} finally {
  await browser.close();
}
