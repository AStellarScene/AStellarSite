import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { webkit } from 'playwright-core';

// WebKit regression test for the hybrid engine: expanding the hero must
// start audio in one click (no fullscreen request), and PLAY/PAUSE must
// round-trip. Run from _volume/: node verify-music-webkit.mjs
// Requires the Playwright WebKit build: npx -y playwright@1.66.1 install webkit

const root = join(import.meta.dirname, '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.xml': 'text/xml', '.pdf': 'application/pdf' };
const server = createServer(async (req, res) => {
  try {
    const path = join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html'));
    const body = await readFile(path);
    res.writeHead(200, { 'content-type': types[extname(path)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;

const browser = await webkit.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', e => { throw e; });
  await page.addInitScript(() => {
    window.__notes = 0;
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (...args) { window.__notes++; return start.apply(this, args); };
  });
  await page.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: 'load' });
  await page.waitForTimeout(500);
  assert.ok(await page.evaluate(() => typeof window.AudioContext === 'function'), 'No AudioContext in WebKit');
  await page.locator('#fullscreen').click();
  await page.waitForFunction(() => window.liquidMusic?.playing, null, { timeout: 5000 });
  assert.equal(await page.locator('#music').textContent(), 'PAUSE');
  assert.ok((await page.evaluate(() => window.__notes)) > 0, 'No oscillators started in WebKit');
  // `playing` flips on at synth creation, before the resume() retry lands;
  // wait for the context itself to report running.
  await page.waitForFunction(() => window.liquidMusic.snapshot().running, null, { timeout: 5000 });
  const snap = await page.evaluate(() => window.liquidMusic.snapshot());
  assert.equal(snap.running, true);
  assert.ok(snap.audioTime >= 0);
  // PLAY/PAUSE must work in WebKit too (the button used to stay disabled).
  await page.locator('#music').click();
  await page.waitForFunction(() => !window.liquidMusic.playing, null, { timeout: 5000 });
  assert.equal(await page.locator('#music').textContent(), 'PLAY');
  await page.locator('#music').click();
  await page.waitForFunction(() => window.liquidMusic?.playing, null, { timeout: 5000 });
  assert.equal(await page.locator('#music').textContent(), 'PAUSE');
  assert.ok((await page.evaluate(() => Object.keys(window.liquidMusic.snapshot().buses).length)) === 14, 'Expected 14 bus meters');
  console.log('WebKit music: expand plays, snapshot running, PLAY/PAUSE round-trips, 14 buses reported.');
} finally {
  await browser.close();
  server.close();
}
