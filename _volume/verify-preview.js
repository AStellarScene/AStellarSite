import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { bars, composeBar, keyOffset, stepSeconds } from './score.js';

export async function verifyPreview(page) {
  const wait = fn => page.waitForFunction(fn, null, { polling: 25, timeout: 5000 });
  const bounds = () => page.locator('#liquid').boundingBox();
  const enter = async () => {
    await page.evaluate(() => document.querySelector('#fullscreen').click());
    await wait(() => window.entered && !document.querySelector('#fullscreen').disabled);
    await wait(() => document.querySelector('#music').textContent === 'STOP MUSIC');
    assert.ok(await page.getByRole('button', { name: 'Exit fullscreen' }).isVisible());
  };
  await page.evaluate(() => {
    const canvas = document.querySelector('#liquid');
    const gl = canvas.getContext('webgl2');
    // The promise may settle before the fullscreenchange event starts travel.
    document.addEventListener('fullscreenchange', () => {
      window.entered = document.fullscreenElement === document.querySelector('.liquid-stage');
    });
    const start = OscillatorNode.prototype.start;
    window.notes = 0;
    OscillatorNode.prototype.start = function (...args) {
      window.notes++;
      if (window.audio !== this.context) {
        window.audio = this.context;
        window.firstBeat = args[0];
      }
      return start.apply(this, args);
    };
    window.light = () => {
      const program = gl.getParameter(gl.CURRENT_PROGRAM);
      return Array.from(gl.getUniform(program, gl.getUniformLocation(program, 'uMusic')));
    };
    let time = 7000;
    window.move = count => {
      for (let i = 0; i < count; i++) window.advance(time += 50);
      if (document.querySelector('#liquid') !== canvas || gl.getError() !== gl.NO_ERROR) {
        throw new Error('Lost the original hero canvas');
      }
      const program = gl.getParameter(gl.CURRENT_PROGRAM);
      return gl.getUniform(program, gl.getUniformLocation(program, 'uDepth'));
    };
  });
  const original = await bounds();
  const viewport = page.viewportSize();
  const icon = page.getByRole('button', { name: 'Enter fullscreen with music' });
  assert.ok(await icon.locator('svg').isVisible());
  assert.equal((await icon.textContent()).trim(), '');
  assert.ok(await page.locator('#music').isHidden());
  await enter();
  assert.ok(await page.evaluate(() => window.notes > 0), 'No automatic music on entry');
  const middle = await page.evaluate(() => window.move(45));
  assert.ok(middle > 0.4 && middle < 0.6, `Unexpected halfway depth: ${middle}`);
  const half = await bounds();
  assert.ok(half.width > original.width && half.width < viewport.width);
  assert.ok(half.y > 0 && half.y < original.y);
  await page.evaluate(() => document.exitFullscreen());
  await wait(() => !window.entered);
  const reverse = await page.evaluate(() => window.move(1));
  assert.ok(reverse > 0 && reverse < middle);
  assert.ok((await bounds()).y > half.y);
  assert.equal(await page.evaluate(() => window.move(47)), 0);
  assert.deepEqual(await bounds(), original);

  await enter();
  // Hold the output clock behind the mixer, then play the first kick and
  // offbeat through the same video frame loop at known output timestamps.
  await page.evaluate(() => {
    window.heard = 0;
    window.audio.getOutputTimestamp = () => ({ contextTime: window.heard, performanceTime: performance.now() });
  });
  await wait(() => window.audio.currentTime > window.firstBeat + 0.35);
  assert.equal(await page.evaluate(() => window.move(95)), 1);
  assert.deepEqual(await bounds(), { x: 0, y: 0, ...viewport });
  const [silent, beat, pickup] = await page.evaluate(step => {
    return [-0.04, 0, 2 * step].map(offset => {
      window.heard = window.firstBeat + offset;
      window.move(1);
      return window.light();
    });
  }, stepSeconds);
  assert.deepEqual(silent, [0, 0, 0], 'Pulse preceded audible playback');
  assert.ok(beat[0] > 0.65 && beat[0] < 0.85 && beat[1] > 0.99 && beat[2] > 0);
  assert.ok(pickup[0] > 0.15 && pickup[0] < beat[0] / 2 && pickup[1] < 0.1, 'Expected a softer offbeat halo');
  await page.evaluate(() => document.querySelector('#music').click());
  assert.equal(await page.locator('#music').textContent(), 'PLAY MUSIC');
  assert.equal(await page.evaluate(() => window.move(40)), 1);
  assert.deepEqual(await page.evaluate(() => window.light()), [0, 0, 0], 'Music lighting persisted after stop');
  await page.evaluate(() => document.querySelector('#music').click());
  await wait(() => document.querySelector('#music').textContent === 'STOP MUSIC');
  await page.evaluate(() => document.querySelector('#fullscreen').click());
  assert.ok(await page.evaluate(() => document.fullscreenElement && window.move(45) > 0));
  assert.deepEqual(await bounds(), half);
  await page.evaluate(() => window.move(60));
  await wait(() => !window.entered && !document.querySelector('#fullscreen').disabled);
  assert.equal(await page.evaluate(() => window.move(1)), 0);
  assert.deepEqual(await bounds(), original);
  assert.equal(await page.locator('#music').textContent(), 'PLAY MUSIC');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await wait(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  await enter();
  assert.equal(await page.evaluate(() => window.move(10)), 0);
  assert.deepEqual(await bounds(), { x: 0, y: 0, ...viewport });
  await page.evaluate(() => document.exitFullscreen());
  await wait(() => !window.entered);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.evaluate(() => {
    window.notes = 0;
    document.querySelector('.liquid-stage').requestFullscreen = () => Promise.reject(new Error('Denied'));
    document.querySelector('#fullscreen').click();
  });
  await wait(() => document.querySelector('#liquid-status').textContent === 'Denied');
  assert.equal(await page.evaluate(() => window.move(3)), 0);
  assert.equal(await page.evaluate(() => window.notes), 0, 'Denied entry played music');
  assert.ok(await page.locator('#fullscreen').isEnabled());
  console.log('Homepage: icon, automatic music, reactive lighting, symmetric bounds, both exits, reduced motion and denial verified.');
}

export async function verifyScore(browser) {
  const first = composeBar(0, 120);
  assert.deepEqual(composeBar(0, 120), first);
  assert.notDeepEqual(composeBar(bars, 120), first, 'The second verse must develop');
  const opening = [...first, ...composeBar(1, 120)];
  assert.equal(opening.filter(step => step.pad).length, 1, 'Opening chord should sustain across the bar line');
  assert.ok(opening.every(step => step.arp === null), 'Leave room for the opening swell');
  const hooks = new Set(), changes = new Set();
  for (let seed = 0; seed < 160; seed++) {
    const score = Array.from({ length: bars + 1 }, (_, bar) => composeBar(bar, seed));
    const chorus = score.slice(12, 20).flat();
    // At both key changes a suspended voice falls a semitone and resolves
    // back up to the tonic while the bass moves from dominant to tonic.
    for (const arrival of [12, bars]) {
      const [sus, dominant, home] = score.slice(arrival - 2, arrival + 1).map(bar => bar[0]);
      assert.equal((dominant.sub.pitch - home.sub.pitch + 12) % 12, 7);
      assert.ok(sus.pad.notes.some((pitch, i) => pitch === dominant.pad.notes[i] + 1 &&
        home.pad.notes[i] === pitch && (pitch - home.sub.pitch) % 12 === 0), 'Suspension failed to resolve');
    }
    let nextPad = 0, previous;
    for (const [bar, steps] of score.entries()) {
      const pad = steps[0].pad;
      if (!pad) continue;
      assert.equal(bar * 16, nextPad, 'Gap or overlap between chord changes');
      nextPad += pad.length;
      if (previous) assert.ok(pad.notes.every((note, i) => Math.abs(note - previous[i]) <= 5),
        'Pad voice jumped more than a fourth');
      previous = pad.notes;
    }
    const melody = [];
    let chord;
    for (const step of chorus) {
      if (step.pad) chord = step.pad.notes;
      if (!step.synth) continue;
      const { pitch, length } = step.synth;
      assert.ok(chord.some(note => (pitch - note) % 12 === 0), 'Lead left the current chord');
      melody.push([pitch - keyOffset(seed), length]);
    }
    hooks.add(JSON.stringify(melody));
    changes.add(chorus.filter(s => s.pad).map(s => (s.sub.pitch - chorus[0].sub.pitch + 12) % 12).join(','));
  }
  assert.ok(changes.has('0,7,9,5') && changes.has('0,9,5,7'), 'Expected both I-V-vi-IV and I-vi-IV-V');
  assert.ok(hooks.size > 16 && changes.size >= 5, 'Seeds must change more than the key or accents');
  for (let bar = 0; bar < bars; bar++) {
    const steps = composeBar(bar, 120);
    assert.deepEqual(steps.flatMap((step, i) => step.kick ? [i] : []), [0, 4, 8, 12]);
    assert.equal(steps.some(step => step.synth), bar >= 12 && bar < 20);
  }
  const page = await browser.newPage();
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, options) {
      return type === 'webgl2' ? null : original.call(this, type, options);
    };
  });
  await page.goto(new URL('../index.html', import.meta.url).href);
  assert.ok(await page.locator('#fullscreen').isHidden());
  assert.ok(await page.evaluate(() => Boolean(document.querySelector('#liquid').getContext('webgl'))));
  const bundle = await build({
    stdin: { contents: `export * from './music.js'; export * from './score.js';`, resolveDir: process.cwd() },
    bundle: true, globalName: 'studio', write: false
  });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const result = await page.evaluate(async () => {
    const { createMix, createMusic, composeBar, stepSeconds } = window.studio;
    const render = async withLead => {
      const ctx = new OfflineAudioContext(2, 48000 * 2, 48000);
      const mix = createMix(ctx, 120);
      composeBar(12, 120).forEach((step, i) => {
        if (!withLead) step.synth = null;
        mix.play(step, stepSeconds * i);
      });
      return ctx.startRendering();
    };
    const hook = await render(true);
    const backing = await render(false);
    const left = hook.getChannelData(0), right = hook.getChannelData(1);
    const dry = backing.getChannelData(0);
    let peak = 0, stereo = 0, lead = 0;
    for (let i = 0; i < left.length; i++) {
      peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
      stereo += Math.abs(left[i] - right[i]);
      lead += Math.abs(left[i] - dry[i]);
    }
    const player = createMusic(error => { throw error; });
    await player.start();
    await new Promise(resolve => setTimeout(resolve, 240));
    const playing = player.snapshot();
    player.stop();
    return { peak, stereo: stereo / left.length, lead: lead / left.length, playing, stopped: player.snapshot() };
  });
  assert.ok(result.peak > 0.1 && result.peak < 1 && result.stereo > 0.001 && result.lead > 0.001);
  assert.ok(result.playing.running && result.playing.audioTime > 0 && result.playing.energy > 0);
  assert.ok(result.stopped.audioTime >= result.playing.audioTime);
  assert.deepEqual(result.stopped, {
    audioTime: result.stopped.audioTime, running: false, pulseStrength: 0, bassPulse: 0, bassStrength: 0, energy: 0, movement: 0
  });
  await page.close();
  console.log('WebGL1 fallback, score development, stereo hook, mix headroom and music transport verified.');
}
