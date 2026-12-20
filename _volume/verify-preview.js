import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';
import { chooseSessionProfile, createScore } from './engines/engine-master.js';

export async function verifyPreview(page) {
  const wait = fn => page.waitForFunction(fn, null, { polling: 25, timeout: 5000 });
  const bounds = () => page.locator('#liquid').boundingBox();
  const enter = async () => {
    await page.evaluate(() => document.querySelector('#fullscreen').click());
    await wait(() => document.querySelector('.liquid-stage').classList.contains('expanded'));
    await wait(() => window.liquidMusic?.playing);
    assert.ok(await page.getByRole('button', { name: 'Exit expanded view' }).isVisible());
    assert.ok(await page.locator('#music').isVisible());
    assert.equal(await page.locator('#music').textContent(), 'PAUSE');
  };
  await page.evaluate(() => {
    const canvas = document.querySelector('#liquid');
    const gl = canvas.getContext('webgl2');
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
  const icon = page.getByRole('button', { name: 'Expand hero with music' });
  assert.ok(await icon.locator('svg').isVisible());
  assert.equal((await icon.textContent()).trim(), '');
  assert.equal(await page.locator('#music').count(), 1);
  assert.ok(await page.locator('#music').isHidden());
  assert.equal(await page.locator('.liquid-hint').count(), 0, 'Spacebar hint should be gone');
  await enter();
  assert.ok(await page.evaluate(() => window.notes > 0), 'No automatic music on entry');
  const middle = await page.evaluate(() => window.move(45));
  assert.ok(middle > 0.4 && middle < 0.6, `Unexpected halfway depth: ${middle}`);
  const half = await bounds();
  assert.ok(half.width > original.width && half.width < viewport.width);
  assert.ok(half.y > 0 && half.y < original.y);
  await page.evaluate(() => document.querySelector('#fullscreen').click());
  const reverse = await page.evaluate(() => window.move(1));
  assert.ok(reverse > 0 && reverse < middle);
  assert.ok((await bounds()).y > half.y);
  assert.equal(await page.evaluate(() => window.move(47)), 0);
  await wait(() => !document.querySelector('.liquid-stage').classList.contains('expanded'));
  await wait(() => !window.liquidMusic.playing);
  assert.equal(await page.locator('#music').textContent(), 'PLAY');
  assert.deepEqual(await bounds(), original);

  await enter();
  assert.equal(await page.evaluate(() => window.move(95)), 1);
  assert.deepEqual(await bounds(), { x: 0, y: 0, ...viewport });
  const [musicX, musicY, musicZ] = await page.evaluate(() => window.light());
  assert.ok(musicX >= 0 && musicX <= 1.1, `Unexpected glow: ${musicX}`);
  assert.ok(musicY >= 0 && musicY <= 1.1, `Unexpected pulse: ${musicY}`);
  assert.ok(musicZ >= 0 && musicZ <= 1.1, `Unexpected swell: ${musicZ}`);
  const snapshot = await page.evaluate(() => window.liquidMusic.snapshot());
  assert.ok(snapshot.running && snapshot.audioTime >= 0);
  assert.equal(typeof snapshot.pulseStrength, 'number');
  assert.equal(typeof snapshot.bassPulse, 'number');
  assert.ok(snapshot.energy >= 0 && snapshot.energy <= 1);
  assert.ok(snapshot.movement >= 0 && snapshot.movement <= 1);

  // Spacebar is gone: pressing it must not pause or disturb playback.
  await page.keyboard.press('Space');
  assert.ok(await page.evaluate(() => window.liquidMusic.playing));

  // PLAY/PAUSE: pauses in place (expanded stays), resumes with a new composition.
  await page.evaluate(() => document.querySelector('#music').click());
  assert.equal(await page.locator('#music').textContent(), 'PLAY');
  await wait(() => !window.liquidMusic.playing);
  assert.equal(await page.evaluate(() => window.move(40)), 1);
  await page.evaluate(() => document.querySelector('#music').click());
  await wait(() => window.liquidMusic.playing);
  assert.equal(await page.locator('#music').textContent(), 'PAUSE');
  assert.ok((await page.evaluate(() => window.liquidMusic.snapshot().audioTime)) < 2.2);

  await page.evaluate(() => document.querySelector('#fullscreen').click());
  await page.evaluate(() => window.move(95));
  await wait(() => !document.querySelector('.liquid-stage').classList.contains('expanded'));
  await wait(() => !window.liquidMusic.playing);
  assert.equal(await page.locator('#music').textContent(), 'PLAY');
  assert.equal(await page.evaluate(() => window.move(1)), 0);
  // Space above scrolled the page (no fullscreen trap now); restore scroll.
  await page.evaluate(() => window.scrollTo(0, 0));
  assert.deepEqual(await bounds(), original);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await wait(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  await page.waitForTimeout(100); // let the change handler reset the flight first
  await enter();
  assert.equal(await page.evaluate(() => window.move(10)), 0);
  assert.deepEqual(await bounds(), { x: 0, y: 0, ...viewport });
  await page.evaluate(() => document.querySelector('#fullscreen').click());
  await page.evaluate(() => window.move(10));
  await wait(() => !document.querySelector('.liquid-stage').classList.contains('expanded'));
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  // Escape collapses an expanded hero and stops the music.
  await enter();
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.move(95));
  await wait(() => !document.querySelector('.liquid-stage').classList.contains('expanded'));
  await wait(() => !window.liquidMusic.playing);
  assert.ok(await page.locator('#fullscreen').isEnabled());
  console.log('Homepage: icon, automatic music on entry, PLAY/PAUSE, energy-mapped lighting, no spacebar, symmetric bounds, both exits, reduced motion verified.');
}

export async function verifyScore(browser) {
  // Fresh session diversity: different seeds pick varied keys/moods/tempos,
  // and avoidKey prevents repeating the previous start's key.
  const p1 = chooseSessionProfile(101);
  const p2 = chooseSessionProfile(101, p1.keyIdx);
  assert.notEqual(p1.keyIdx, p2.keyIdx, 'Consecutive starts should avoid the same key');
  const keys = new Set(), moods = new Set();
  for (let s = 1; s <= 40; s++) {
    const p = chooseSessionProfile(s * 7919);
    keys.add(p.key.name);
    moods.add(p.mood.id);
    assert.ok(p.bpm >= 110 && p.bpm <= 124);
  }
  assert.ok(keys.size >= 5, 'Expected key variety across sessions');
  assert.equal(moods.size, 3, 'Expected cinema, balanced, and groove moods');

  // Stream integrity across 64 bars (4 full 16-bar macro arcs)
  const score = createScore(0x44AFC0E6, p1);
  const stream = Array.from({ length: 64 }, () => score.next());
  stream.forEach((bar, i) => {
    assert.equal(bar.index, i + 1);
    assert.equal(bar.voicing.length, 5);
    assert.equal(bar.arp.length, 16);
    assert.equal(bar.drums.length, 16);
    assert.ok(bar.energy >= 0.3 && bar.energy <= 1);
    assert.ok(bar.bass.length >= 1);
  });

  // No spacebar / section machinery or noise-bed hacks in master engine
  const previewSource = readFileSync(new URL('preview.js', import.meta.url), 'utf8');
  assert.doesNotMatch(previewSource, /music\.advance|event\.key === ' '/, 'Spacebar interaction remains');
  const masterSource = readFileSync(new URL('engines/engine-master.js', import.meta.url), 'utf8');
  assert.doesNotMatch(masterSource, /makeCosmicBed|playTransitionSweep|startMoog/, 'Rejected noise bed/sweep/Moog remains');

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
    stdin: { contents: `export * from './music.js'; export * from './engines/engine-master.js';`, resolveDir: process.cwd() },
    bundle: true, globalName: 'studio', write: false
  });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const result = await page.evaluate(async () => {
    const { createMusic, createScore, createSynth, chooseSessionProfile } = window.studio;
    const profile = chooseSessionProfile(0x44AFC0E6);
    const beatSeconds = 60 / profile.bpm;
    const stepSeconds = beatSeconds / 4;
    const barSeconds = beatSeconds * 4;
    const score = createScore(0x44AFC0E6, profile);
    for (let i = 0; i < 8; i++) score.next();
    const render = async withLead => {
      const ctx = new OfflineAudioContext(2, 48000 * Math.ceil(barSeconds * 4 + 1.5), 48000);
      const synth = createSynth(ctx, { bpm: profile.bpm, beatSeconds, stepSeconds, barSeconds }, profile);
      const s = createScore(0x44AFC0E6, profile);
      for (let i = 0; i < 8; i++) s.next();
      for (let i = 0; i < 4; i++) {
        const bar = s.next();
        if (!withLead) bar.lead = [];
        synth.playBar(bar, i * barSeconds);
      }
      return ctx.startRendering();
    };
    const full = await render(true);
    const backing = await render(false);
    const left = full.getChannelData(0), right = full.getChannelData(1);
    const dry = backing.getChannelData(0);
    let peak = 0, stereo = 0, lead = 0, nans = 0;
    for (let i = 0; i < left.length; i++) {
      if (!Number.isFinite(left[i]) || !Number.isFinite(right[i])) nans++;
      peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
      stereo += Math.abs(left[i] - right[i]);
      lead += Math.abs(left[i] - dry[i]);
    }
    const player = createMusic(error => { throw error; });
    await player.start();
    await new Promise(resolve => setTimeout(resolve, 260));
    const playing = player.snapshot();
    let bassSeen = 0;
    const deadline = Date.now() + 4000;
    while (Date.now() < deadline) {
      bassSeen = Math.max(bassSeen, player.snapshot().bassPulse);
      if (bassSeen > 0.01) break;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    player.stop();
    return { peak, stereo: stereo / left.length, lead: lead / left.length, nans, playing, bassSeen, stopped: player.snapshot() };
  });
  assert.equal(result.nans, 0, 'NaN samples in master render');
  assert.ok(result.peak > 0.05 && result.peak < 1, `Mix peak out of range: ${result.peak}`);
  assert.ok(result.stereo > 0.001, 'Mix is not stereo');
  assert.ok(result.lead > 0.001, 'Felt-bell lead does not sound');
  assert.ok(result.playing.running && result.playing.audioTime > 0);
  assert.ok(result.bassSeen > 0.01, 'Generated bass did not drive the visual pulse');
  assert.ok(result.stopped.audioTime >= result.playing.audioTime);
  assert.equal(result.stopped.running, false);
  await page.close();
  console.log('ASTELLAR MASTER engine, fresh-session diversity, offline mix, stereo, felt-bell lead and transport verified.');
}
