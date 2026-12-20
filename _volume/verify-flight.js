import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { Flight } from './path.js';

export function verifyPath() {
  const flight = new Flight();
  const pose = () => [...flight.eye, ...flight.basis.elements, flight.lens, flight.depth];
  const poses = [pose()];
  flight.setActive(true);
  for (let i = 0; i < 175; i++) {
    flight.update(1 / 60);
    poses.push(pose());
  }
  flight.setActive(false);
  for (let i = poses.length - 2; i >= 0; i--) {
    flight.update(1 / 60);
    assert.ok(pose().every((value, j) => Math.abs(value - poses[i][j]) < 1e-8), 'Entry did not reverse');
  }

  const previous = new Vector3();
  const forward = new Vector3();
  flight.setActive(true);
  for (let i = 0; i < 36000; i++) {
    const dt = i % 4 ? 1 / 60 : 1 / 30;
    previous.copy(flight.eye);
    flight.steering.set(Math.sin(i * 0.023), Math.cos(i * 0.021));
    flight.update(dt);
    if (!flight.cruising) continue;
    assert.ok(flight.eye.length() < 2.2 && flight.eye.z > 0, 'Escaped the return envelope');
    forward.set(0, 0, 1).applyMatrix3(flight.basis);
    const displacement = previous.sub(flight.eye).negate();
    assert.ok(displacement.dot(forward) > 0 && displacement.length() < dt * 0.2, 'Stall or jump');
  }
  flight.setActive(false);
  for (let i = 0; i < 270; i++) flight.update(1 / 60);
  assert.deepEqual(pose(), poses[0]);
}

export async function verifyFlight(page) {
  const result = await page.evaluate(async () => {
    const gl = document.querySelector('canvas').getContext('webgl2');
    const enter = document.querySelector('#enter');
    const hold = document.querySelector('#hold');
    const status = document.querySelector('#status');
    let time = 7000;
    function tick(n) {
      for (let i = 0; i < n; i++) window.advance(time += 50);
    }
    const sample = () => window.frameHash(gl);
    const depth = () => {
      const program = gl.getParameter(gl.CURRENT_PROGRAM);
      return gl.getUniform(program, gl.getUniformLocation(program, 'uDepth'));
    };
    function edgeStrength() {
      const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
      const pixels = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      let sum = 0;
      for (let i = w * 4; i < pixels.length; i += 4) {
        if (i % (w * 4) === 0) continue;
        sum += (pixels[i] - pixels[i - 4]) ** 2 + (pixels[i] - pixels[i - w * 4]) ** 2;
      }
      return Math.sqrt(sum / (w * h));
    }
    hold.click();
    tick(1);
    const flat = sample();
    enter.click();
    // The old quality switch cut the render grid in one frame at 2% depth.
    for (let i = 0; i < 36; i++) window.advance(time += 1000 / 60);
    const before = edgeStrength();
    window.advance(time += 1000 / 60);
    const after = edgeStrength();
    tick(19);
    const middle = depth();
    enter.click();
    tick(34);
    const interrupted = sample();
    enter.click();
    tick(94);
    const inside = sample();
    const cruise = depth();
    tick(60);
    const moved = sample();
    if (gl.drawingBufferWidth * gl.drawingBufferHeight > 300000) {
      const grid = () => {
        const program = gl.getParameter(gl.CURRENT_PROGRAM);
        const [w, h] = gl.getUniform(program, gl.getUniformLocation(program, 'uGrid'));
        return w * h;
      };
      const overloaded = grid();
      // Recover from the simulated 20 Hz entry, even with WebKit-style jitter.
      for (let i = 0; i < 540; i++) window.advance(time += i % 3 === 0 ? 18 : 16);
      const recovered = grid();
      if (recovered < 299000 || recovered <= overloaded) throw new Error(`Stuck at ${recovered} rays`);
      tick(1);
      if (grid() !== recovered) throw new Error('Single stall demoted the ray grid');
      tick(3);
      if (grid() >= recovered) throw new Error('Sustained overload did not reduce the grid');
    }
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    tick(94);
    const back = sample();
    return {
      before, after, middle, cruise, finalDepth: depth(), status: status.textContent,
      hashes: await Promise.all([flat, interrupted, inside, moved, back])
    };
  });
  const [flat, interrupted, inside, moved, back] = result.hashes;
  assert.ok(result.after > 0.95 * result.before, `Entry lost edge contrast: ${result.before} to ${result.after}`);
  assert.ok(result.middle > 0 && result.middle < 1);
  assert.equal(result.cruise, 1);
  assert.notEqual(inside, flat);
  assert.notEqual(inside, moved, 'Holding the liquid should not stop the camera');
  assert.equal(interrupted, flat, 'Interrupted entry failed to restore the original pixels');
  assert.equal(back, flat, 'Escape failed to restore the original pixels');
  assert.equal(result.finalDepth, 0);
  assert.match(result.status, /Canonical view/);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // The harness owns requestAnimationFrame, so poll the media-change event independently.
  await page.waitForFunction(() => document.querySelector('#enter').disabled, null, { polling: 25, timeout: 3000 });
  console.log('Flight: original matched; held material moved in view, both exits restored identical pixels.');
}

export async function verifyFlightCache(page) {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 440, height: 500 });
  async function capture() {
    await page.reload();
    return page.evaluate(() => {
      const gl = document.querySelector('canvas').getContext('webgl2');
      window.advance(1000);
      document.querySelector('#enter').click();
      // Keep advancing through the first repositioning of the noise windows.
      for (let i = 1; i <= 240; i++) window.advance(1000 + i * 50);
      if (!document.querySelector('#status').textContent.includes('In flight')) throw new Error('No flight');
      const rgba = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
      gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
      if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR) throw new Error('Flight readback failed');
      return rgba.toBase64();
    });
  }
  const cached = Buffer.from(await capture(), 'base64');
  await page.addInitScript(() => {
    const proto = WebGL2RenderingContext.prototype;
    const getExtension = proto.getExtension;
    proto.getExtension = function (name) {
      return name === 'EXT_color_buffer_float' ? null : getExtension.call(this, name);
    };
  });
  const analytic = Buffer.from(await capture(), 'base64');
  assert.equal(cached.length, analytic.length);
  // Half-float interpolation and byte history differ slightly. A changed
  // lattice hash, in contrast, moves entire folds after the domain warp.
  let squared = 0;
  for (let i = 0; i < cached.length; i++) squared += (cached[i] - analytic[i]) ** 2;
  const n = (cached.length / 4) * 3;
  const rms = Math.sqrt(squared / n);
  assert.ok(rms < 2, `Cached flight diverged from analytic fallback: ${rms}/255`);
  console.log(`Flight: cached vs analytic RGB RMS ${rms.toFixed(2)}/255.`);
}
