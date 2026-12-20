import { buildEngineController } from './engines/dsp.js';
import { ENGINES } from './engines/index.js';

const grid = document.querySelector('#grid');
const scope = document.querySelector('#scope');
const scopeCtx = scope.getContext('2d');
const volumeSlider = document.querySelector('#volume');
const stopAllBtn = document.querySelector('#stop-all');
const statusPill = document.querySelector('#status-pill');
const statusText = document.querySelector('#status-text');
const pickSummary = document.querySelector('#pick-summary');

let activeId = null;
let favoriteId = null;

const entries = ENGINES.map(spec => {
  const controller = buildEngineController(spec, err => {
    console.error(`[${spec.meta.id}]`, err);
    statusText.textContent = `ERROR: ${err.message}`;
  });
  const card = buildCard(spec.meta);
  grid.appendChild(card.root);
  return { spec, controller, card };
});

function buildCard(meta) {
  const root = document.createElement('article');
  root.className = 'card';
  root.dataset.id = meta.id;
  root.innerHTML = `
    <div class="card-top">
      <span class="code">${meta.code}</span>
      <span class="specs">${meta.bpm} BPM · ${meta.key}</span>
    </div>
    <div>
      <h2>${meta.name}</h2>
      <p class="subtitle">${meta.subtitle}</p>
    </div>
    <p class="desc">${meta.description}</p>
    <div class="telemetry">
      <div class="metric"><span class="k">Bar</span><span class="v" data-f="bar">—</span></div>
      <div class="metric"><span class="k">Chord</span><span class="v" data-f="chord">—</span></div>
      <div class="metric"><span class="k">Phase</span><span class="v" data-f="phase">idle</span></div>
      <div class="metric"><span class="k">Seed</span><span class="v" data-f="seed">${meta.defaultSeed.toString(16).toUpperCase().slice(0, 6)}</span></div>
    </div>
    <div class="energy-bar"><div class="energy-fill" data-f="energy"></div></div>
    <div class="actions">
      <button type="button" class="primary" data-a="play">PLAY</button>
      <button type="button" data-a="skip">+8 BARS</button>
      <button type="button" data-a="reseed">RESEED</button>
      <button type="button" class="pick" data-a="pick">SELECT</button>
    </div>
  `;

  const fields = {
    bar: root.querySelector('[data-f="bar"]'),
    chord: root.querySelector('[data-f="chord"]'),
    phase: root.querySelector('[data-f="phase"]'),
    seed: root.querySelector('[data-f="seed"]'),
    energy: root.querySelector('[data-f="energy"]')
  };
  const buttons = {
    play: root.querySelector('[data-a="play"]'),
    skip: root.querySelector('[data-a="skip"]'),
    reseed: root.querySelector('[data-a="reseed"]'),
    pick: root.querySelector('[data-a="pick"]')
  };

  buttons.play.addEventListener('click', () => toggleEngine(meta.id));
  buttons.skip.addEventListener('click', () => skipEngine(meta.id));
  buttons.reseed.addEventListener('click', () => reseedEngine(meta.id));
  buttons.pick.addEventListener('click', () => selectFavorite(meta.id));

  return { root, fields, buttons };
}

function stopOthers(exceptId) {
  for (const e of entries) {
    if (e.spec.meta.id !== exceptId && e.controller.playing) e.controller.stop();
  }
}

async function toggleEngine(id) {
  const entry = entries.find(e => e.spec.meta.id === id);
  if (!entry) return;
  if (entry.controller.playing) {
    entry.controller.stop();
    activeId = null;
  } else {
    stopOthers(id);
    activeId = id;
    entry.controller.setVolume(parseFloat(volumeSlider.value));
    await entry.controller.start(true);
  }
  syncUI();
}

async function skipEngine(id) {
  const entry = entries.find(e => e.spec.meta.id === id);
  if (!entry) return;
  if (!entry.controller.playing) {
    stopOthers(id);
    activeId = id;
    entry.controller.setVolume(parseFloat(volumeSlider.value));
    await entry.controller.start(true);
  }
  entry.controller.skipBars(8);
  syncUI();
}

function reseedEngine(id) {
  const entry = entries.find(e => e.spec.meta.id === id);
  if (!entry) return;
  const newSeed = entry.controller.reseed();
  entry.card.fields.seed.textContent = newSeed.toString(16).toUpperCase().slice(0, 6);
  if (entry.controller.playing) activeId = id;
  syncUI();
}

function selectFavorite(id) {
  favoriteId = id;
  const entry = entries.find(e => e.spec.meta.id === id);
  const label = `${entry.spec.meta.code} · ${entry.spec.meta.name} (SEED 0x${entry.controller.seed.toString(16).toUpperCase()})`;
  pickSummary.textContent = label;
  navigator.clipboard?.writeText(label).catch(() => {});
  syncUI();
}

function syncUI() {
  let playingEntry = null;
  for (const e of entries) {
    const isPlaying = e.controller.playing && e.spec.meta.id === activeId;
    const isFav = e.spec.meta.id === favoriteId;
    e.card.root.classList.toggle('active', isPlaying);
    e.card.root.classList.toggle('favorite', isFav);
    e.card.buttons.play.textContent = isPlaying ? 'STOP' : 'PLAY';
    e.card.buttons.pick.textContent = isFav ? 'SELECTED' : 'SELECT';
    if (isPlaying) playingEntry = e;
  }
  statusPill.classList.toggle('live', Boolean(playingEntry));
  statusText.textContent = playingEntry
    ? `${playingEntry.spec.meta.code} · ${playingEntry.spec.meta.name}`
    : 'IDLE';
}

stopAllBtn.addEventListener('click', () => {
  stopOthers(null);
  activeId = null;
  syncUI();
});

volumeSlider.addEventListener('input', () => {
  const v = parseFloat(volumeSlider.value);
  for (const e of entries) e.controller.setVolume(v);
});

const waveBuf = new Float32Array(1024);
function drawScope(analyser) {
  const w = scope.width, h = scope.height;
  scopeCtx.clearRect(0, 0, w, h);

  scopeCtx.strokeStyle = 'rgba(255,255,255,0.08)';
  scopeCtx.lineWidth = 1;
  scopeCtx.beginPath();
  scopeCtx.moveTo(0, h / 2);
  scopeCtx.lineTo(w, h / 2);
  scopeCtx.stroke();

  if (!analyser) return;
  analyser.getFloatTimeDomainData(waveBuf);
  scopeCtx.strokeStyle = '#CE5C69';
  scopeCtx.lineWidth = 2;
  scopeCtx.beginPath();
  const slice = w / waveBuf.length;
  for (let i = 0; i < waveBuf.length; i++) {
    const x = i * slice;
    const y = (0.5 - waveBuf[i] * 0.44) * h;
    if (i === 0) scopeCtx.moveTo(x, y);
    else scopeCtx.lineTo(x, y);
  }
  scopeCtx.stroke();
}

function tick() {
  let activeAnalyser = null;
  for (const e of entries) {
    const snap = e.controller.snapshot();
    if (e.controller.playing) {
      e.card.fields.bar.textContent = String(snap.bar).padStart(2, '0');
      e.card.fields.chord.textContent = snap.chord;
      e.card.fields.phase.textContent = snap.phase;
      e.card.fields.energy.style.width = `${Math.round(snap.energy * 100)}%`;
      if (e.spec.meta.id === activeId) activeAnalyser = e.controller.analyser;
    } else {
      e.card.fields.phase.textContent = 'idle';
      e.card.fields.energy.style.width = '0%';
    }
  }
  drawScope(activeAnalyser);
  requestAnimationFrame(tick);
}

// Expose a tiny read-only handle for automated verification.
window.audioLab = {
  engines: ENGINES.map(e => e.meta.id),
  get activeId() { return activeId; },
  get favoriteId() { return favoriteId; },
  play: toggleEngine,
  stopAll: () => stopAllBtn.click(),
  snapshot: id => entries.find(e => e.spec.meta.id === id)?.controller.snapshot() ?? null
};

syncUI();
tick();
