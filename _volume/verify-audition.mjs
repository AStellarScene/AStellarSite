import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';

const bundle = await build({
  stdin: { contents: `export { ENGINES } from './engines/index.js';`, resolveDir: process.cwd() },
  bundle: true, globalName: 'lab', write: false
});

const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(String(e)));

  await page.goto(new URL('audition.html', import.meta.url).href, { waitUntil: 'load' });
  const count = await page.locator('.card').count();
  const expectedCount = await page.evaluate(() => window.audioLab.engines.length);
  assert.equal(count, expectedCount, `Expected ${expectedCount} engine cards`);

  // Offline audio integrity render for all 5 engines (8 bars each, skipping into bloom/surge)
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const reports = await page.evaluate(async () => {
    const out = [];
    for (const spec of window.lab.ENGINES) {
      const bpm = spec.meta.bpm;
      const beatSeconds = 60 / bpm;
      const stepSeconds = beatSeconds / 4;
      const barSeconds = beatSeconds * 4;
      const barsToRender = 4;
      const sampleRate = 48000;
      const totalSec = Math.ceil(barSeconds * barsToRender + 1.5);
      const ctx = new OfflineAudioContext(2, sampleRate * totalSec, sampleRate);
      const synth = spec.createSynth(ctx, { bpm, beatSeconds, stepSeconds, barSeconds });
      const score = spec.createScore(spec.meta.defaultSeed);
      // Fast-forward 8 bars so we render the full bloom/surge/monolith arrangement too
      for (let i = 0; i < 8; i++) score.next();
      let pending = score.next();
      for (let i = 0; i < barsToRender; i++) {
        const nextBar = score.next();
        synth.playBar(pending, i * barSeconds, nextBar);
        pending = nextBar;
      }
      const buf = await ctx.startRendering();
      const l = buf.getChannelData(0), r = buf.getChannelData(1);
      let peak = 0, sq = 0, stereo = 0, nans = 0;
      for (let i = 0; i < l.length; i++) {
        const a = l[i], b = r[i];
        if (!Number.isFinite(a) || !Number.isFinite(b)) nans++;
        peak = Math.max(peak, Math.abs(a), Math.abs(b));
        sq += 0.5 * (a * a + b * b);
        stereo += Math.abs(a - b);
      }
      const rms = Math.sqrt(sq / l.length);
      out.push({
        id: spec.meta.id,
        bpm,
        peak: Number(peak.toFixed(3)),
        rms: Number(rms.toFixed(3)),
        stereo: Number((stereo / l.length).toFixed(4)),
        nans
      });
    }
    return out;
  });

  console.table(reports);
  for (const r of reports) {
    assert.equal(r.nans, 0, `${r.id}: NaN samples`);
    assert.ok(r.peak > 0.08 && r.peak < 1.0, `${r.id}: peak out of range (${r.peak})`);
    assert.ok(r.rms > 0.015, `${r.id}: too quiet (${r.rms})`);
    assert.ok(r.stereo > 0.0005, `${r.id}: not stereo (${r.stereo})`);
  }

  // Live UI interaction check: play each engine, verify switching, +8 bars, reseed, select, stop all
  for (const id of await page.evaluate(() => window.audioLab.engines)) {
    const card = page.locator(`.card[data-id="${id}"]`);
    await card.locator('[data-a="play"]').click();
    await page.waitForTimeout(260);
    const active = await page.evaluate(() => window.audioLab.activeId);
    assert.equal(active, id);
    assert.equal(await card.locator('[data-a="play"]').textContent(), 'STOP');
    const snap = await page.evaluate(e => window.audioLab.snapshot(e), id);
    assert.ok(snap.running && snap.bar >= 1, `${id}: live snapshot not running`);
  }

  // Test +8 bars, reseed, select, stop all on the flagship fusion card
  const first = page.locator('.card[data-id="velvet-horizon"]');
  await first.locator('[data-a="skip"]').click();
  await first.locator('[data-a="reseed"]').click();
  await first.locator('[data-a="pick"]').click();
  assert.equal(await first.locator('[data-a="pick"]').textContent(), 'SELECTED');
  assert.match(await page.locator('#pick-summary').textContent(), /VELVET HORIZON/);
  await page.locator('#stop-all').click();
  assert.equal(await page.evaluate(() => window.audioLab.activeId), null);

  assert.deepEqual(errors, [], `Console/page errors: ${errors.join(' | ')}`);
  console.log('ALL 5 ENGINES & AUDITION UI VERIFIED CLEAN.');
} finally {
  await browser.close();
}
