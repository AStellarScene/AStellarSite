// MOTIF: a seeded, rule-based generative engine. It composes in phrases,
// not bars: a 4-bar chord template, a lead motif stated over two bars and
// varied over the next two, and a form cycle (drift -> gather -> bloom ->
// release) that drives bass, arp and drums. Seeded, so the stream is
// reproducible, but it never loops a fixed cycle.

export const bpm = 120;
export const beatSeconds = 60 / bpm;
export const stepSeconds = beatSeconds / 4;
export const barSeconds = 4 * beatSeconds;

// A minor, one octave of degrees: A3 .. A4. The lead never leaves it.
const DEGREES = [0, 2, 3, 5, 7, 8, 10, 12];
const NAMES = { 0: 'Am', 2: 'Bm', 3: 'C', 5: 'Dm', 7: 'E', 8: 'F', 10: 'G' };

// 4-bar chord templates (pitch classes). Descending, Andalusian-leaning.
const TEMPLATES = [
  [0, 10, 8, 7],
  [0, 10, 5, 7],
  [0, 8, 5, 7],
  [0, 3, 10, 7],
  [0, 10, 8, 5],
  [5, 3, 10, 7]
];

// Motif rhythms over two bars: durations summing to 8 beats. A small set
// of signature cells, so motifs share a danceable DNA across phrases.
const RHYTHMS = [
  [1, 1, 2, 1, 1, 2],
  [2, 1, 1, 2, 2],
  [1, 2, 3, 2],
  [1, 1, 2, 2, 2],
  [2, 2, 2, 2],
  [1, 3, 2, 2]
];

const FORMS = ['drift', 'gather', 'bloom', 'release'];
const FORM_ENERGY = { drift: 0.35, gather: 0.6, bloom: 0.9, release: 0.5 };

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6D2B79F5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createGenerator(seed = 0xD11F) {
  const rand = mulberry32(seed);
  const pick = options => options[Math.floor(rand() * options.length)];
  let barIndex = 0;
  let phraseCounter = 0;
  let lastTemplate = null;
  let phrase = null; // { chords, lead: [bar1, bar2, bar3, bar4], form }
  let arpIndex = 2;
  let hookMotif = null;

  function buildChord(pc, colorMode) {
    const third = [0, 2, 5].includes(pc) ? 3 : 4;
    let intervals;
    if (pc === 7 && rand() < 0.35) intervals = [0, 1, 4, 7]; // E7(b9): tension before home.
    else if (colorMode === 'add11') intervals = [0, third, 7, 11];
    else if (colorMode === 'sus') intervals = [0, 5, 7, 9];
    else intervals = [0, third, 7, 9]; // add9
    const bassRoot = 33 + pc > 38 ? 33 + pc - 12 : 33 + pc;
    return { pc, bassRoot, intervals, voicing: intervals.map(i => bassRoot + 12 + i), name: NAMES[pc] };
  }

  function chordToneDegrees(chord) {
    return DEGREES.map((degree, i) => i).filter(i =>
      chord.intervals.includes(((DEGREES[i] % 12) + 12) % 12));
  }

  function snapToChord(degree, chord) {
    const tones = chordToneDegrees(chord);
    return tones.reduce((best, i) => Math.abs(i - degree) < Math.abs(best - degree) ? i : best, tones[0]);
  }

  function generateMotif() {
    const rhythm = pick(RHYTHMS);
    // Contour arc: rise toward a peak near the middle, then fall home.
    let degree = pick([1, 2, 3]);
    const peak = Math.min(DEGREES.length - 1, degree + pick([2, 3, 4]));
    const degrees = [];
    rhythm.forEach((length, i) => {
      if (i > 0) {
        const target = i < rhythm.length - 1 ? peak : degree - pick([1, 2]);
        degree += Math.sign(target - degree) * pick([1, 1, 2]);
        if (degree === degrees[i - 1]) degree += degree > 3 ? -1 : 1;
        degree = Math.max(0, Math.min(DEGREES.length - 1, degree));
      }
      degrees.push(degree);
    });
    return { rhythm, degrees };
  }

  // Lay a motif across two bars, snapping bar-start notes to the chord.
  function placeMotif({ rhythm, degrees }, chords, velocityBase) {
    const bars = [[], []];
    let beat = 1;
    rhythm.forEach((length, i) => {
      let degree = degrees[i];
      if (beat === 1) degree = snapToChord(degree, chords[0]);
      if (beat === 5) degree = snapToChord(degree, chords[1]);
      const target = beat <= 4 ? bars[0] : bars[1];
      // Never cross a barline: a note ending past beat 5 truncates there.
      const fitLength = beat <= 4 ? Math.min(length, 5 - beat) : length;
      target.push({
        beat: beat <= 4 ? beat : beat - 4,
        pitch: 57 + DEGREES[degree],
        length: fitLength,
        velocity: Math.min(0.82, velocityBase + rand() * 0.08)
      });
      beat += fitLength;
    });
    return bars;
  }

  function generatePhrase() {
    const form = FORMS[phraseCounter++ % FORMS.length];
    const template = lastTemplate && rand() < 0.25 ? lastTemplate : pick(TEMPLATES);
    lastTemplate = template;
    const colorMode = pick(['add9', 'add9', 'add9', 'add11', 'sus']);
    const chords = template.map(pc => buildChord(pc, colorMode));
    const velocityBase = { drift: 0.62, gather: 0.7, bloom: 0.78, release: 0.58 }[form];
    // The opening motif is the hook: it returns every fourth phrase.
    const motif = (phraseCounter > 1 && (phraseCounter - 1) % 4 === 0 && hookMotif)
      ? hookMotif : generateMotif();
    if (!hookMotif) hookMotif = motif;
    const statement = placeMotif(motif, chords.slice(0, 2), velocityBase);
    // Variation: same opening anchor, contour shifted a degree.
    const shift = Math.max(...motif.degrees) >= DEGREES.length - 1 ? -1 : 1;
    const varied = {
      rhythm: motif.rhythm,
      degrees: motif.degrees.map((degree, i) => i === 0 ? degree : Math.max(0, Math.min(DEGREES.length - 1, degree + shift)))
    };
    const answer = placeMotif(varied, chords.slice(2, 4), velocityBase);
    phrase = { chords, lead: [...statement, ...answer], form };
  }

  function generateBass(chord, form) {
    const root = chord.bassRoot;
    const fifth = root + 7;
    const patterns = {
      drift: [[0, root, 0.95], [2, root + 12, 0.7], [4, fifth, 0.85]],
      gather: [[0, root, 0.95], [2, root + 12, 0.7], [4, fifth, 0.85], [6, root + 12, 0.7]],
      bloom: [[0, root, 1.0], [1, root, 0.7], [2, root + 12, 0.85], [3, root, 0.7], [4, fifth, 0.9], [5, root, 0.7], [6, root + 12, 0.85], [7, root - 5, 0.75]],
      release: [[0, root, 0.9], [2, root + 12, 0.65], [4, fifth, 0.8], [6, root + 12, 0.65]]
    };
    return patterns[form].map(([index, pitch, velocity]) => ({ index, pitch, velocity, length: 0.85 }));
  }

  function generateArp(chord, form) {
    const pitches = [...chord.voicing, chord.voicing[0] + 24, chord.voicing[1] + 12];
    const masks = {
      drift: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
      gather: [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0],
      bloom: [1, 1, 0, 1, 1, 1, 0, 1, 1, 0, 1, 1, 1, 0, 1, 1],
      release: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]
    };
    const velocity = { drift: 0.35, gather: 0.45, bloom: 0.55, release: 0.35 }[form];
    return masks[form].map(on => {
      if (!on) return null;
      arpIndex = Math.max(0, Math.min(pitches.length - 1, arpIndex + pick([-1, 1])));
      return { pitch: pitches[arpIndex], velocity };
    });
  }

  function generateDrums(form) {
    const drums = Array.from({ length: 16 }, () => ({
      kick: false, hat: false, openHat: false, clap: false, shaker: false
    }));
    if (form === 'drift') {
      if (rand() < 0.6) drums[0].kick = true;
      drums[2].hat = true;
      drums[10].hat = true;
    } else if (form === 'gather') {
      drums[0].kick = true;
      drums[8].kick = true;
      for (const step of [2, 6, 10, 14]) drums[step].hat = true;
    } else if (form === 'bloom') {
      for (const step of [0, 4, 8, 12]) drums[step].kick = true;
      for (let step = 0; step < 16; step += 2) drums[step].hat = true;
      drums[14].openHat = true;
      drums[4].clap = true;
      drums[12].clap = true;
      for (const step of [0, 2, 3, 5, 6, 8, 9, 11, 12, 14, 15]) drums[step].shaker = true;
    } else {
      if (rand() < 0.7) drums[0].kick = true;
      for (const step of [2, 6, 10, 14]) drums[step].hat = true;
    }
    return drums;
  }

  function next() {
    if (!phrase) generatePhrase();
    const position = barIndex % 4;
    const chord = phrase.chords[position];
    const form = phrase.form;
    const energy = FORM_ENERGY[form] + 0.05 * Math.sin(barIndex * 0.3);
    const bar = {
      index: ++barIndex,
      bar: barIndex,
      chord: chord.name,
      voicing: chord.voicing,
      lead: phrase.lead[position],
      bass: generateBass(chord, form),
      arp: generateArp(chord, form),
      drums: generateDrums(form),
      arpCutoff: 1800,
      energy,
      phase: form,
      visual: {
        speed: 0.45 + energy * 0.6,
        light: 0.65 + energy * 0.4,
        flow: 0.7 + energy * 0.35
      }
    };
    if (position === 3) phrase = null;
    return bar;
  }

  return { next };
}
