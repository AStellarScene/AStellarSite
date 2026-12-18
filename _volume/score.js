export const bpm = 122;
export const stepSeconds = 60 / bpm / 4;
export const bars = 24;

// Write in D minor / F major, then transpose the entire band together.
const keys = [0, -2, 2, 3];
export const keyOffset = seed => keys[seed % keys.length];

// Bass and five pad voices in MIDI pitches. Keep common tones in place
// while the bass moves underneath them.
const voicings = {
  Dm9:      [26, 48, 53, 57, 62, 64],
  'Dm(add9)': [26, 50, 53, 57, 62, 64],
  Dm11:     [26, 50, 53, 57, 60, 67],
  Bbmaj9:   [34, 46, 53, 57, 60, 62],
  'Bbmaj7#11': [34, 46, 53, 57, 62, 64],
  Gm9:      [31, 46, 53, 57, 62, 65],
  Am7:      [33, 48, 52, 55, 60, 64],
  Cadd9:    [36, 48, 52, 55, 62, 67],
  'C6/9':   [36, 48, 55, 57, 62, 64],
  'C6/9/E': [28, 48, 55, 57, 62, 64],
  C9sus4:   [36, 48, 55, 58, 62, 65],
  C9:       [36, 48, 55, 58, 62, 64],
  Fadd9:    [29, 48, 55, 57, 60, 65],
  Fmaj9:    [29, 48, 53, 57, 64, 67],
  'Fmaj9/A': [33, 48, 53, 57, 64, 67],
  'F6/9':   [29, 48, 53, 57, 62, 67],
  Em7b5:    [28, 46, 52, 55, 62, 64],
  A7sus4:   [33, 45, 52, 55, 62, 64],
  A7:       [33, 45, 52, 55, 61, 64],
  A7b9:     [33, 46, 52, 55, 61, 64]
};
const verses = [
  ['Dm', 'Bb', 'F', 'C'],
  ['Dm', 'C', 'Bb', 'A7'],
  ['Dm', 'Gm9', 'Bb', 'Am7'],
  ['Dm', 'C', 'Bb', 'C'],
  ['Dm', 'Bb', 'Gm9', 'A7']
];
const choruses = [
  ['Fadd9', 'C', 'Dm', 'Bb'],
  ['Fadd9', 'Dm', 'Bb', 'C'],
  ['Fadd9', 'Dm', 'Gm9', 'C'],
  ['Fadd9', 'Bb', 'Dm', 'C'],
  ['Fadd9', 'Am7', 'Dm', 'Bb']
];
const patterns = [
  [1, 2, 3, 2, 1, 2, 4, 3],
  [2, 1, 2, 3, 2, 3, 4, 3],
  [3, 2, 1, 2, 3, 4, 3, 2]
];
// Sixteenth and duration across two bars. Leave air between answers.
const rhythms = [
  [[2, 10], [13, 8], [22, 9]],
  [[1, 11], [13, 6], [20, 11]],
  [[2, 13], [16, 9], [25, 6]],
  [[1, 12], [14, 7], [22, 10]]
];

function randomFor(seed) {
  let state = seed;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function harmony(position, seed, cycle) {
  const verse = verses[((seed >>> 2) + cycle) % verses.length];
  const chorus = choruses[(seed >>> 5) % choruses.length];
  const phrase = Math.floor(position / 2);
  const random = randomFor(Math.imul(seed ^ (phrase + 1), 0x9e3779b1));
  const choose = (a, b) => random() < 0.5 ? a : b;

  // Each slot holds for two bars, or splits into a one-bar tension and
  // resolution. Honor a closing dominant before pivoting to the next key.
  const slots = [
    ...verse,
    verse[3] === 'A7' ? ['Dm(add9)', 'Gm9'] : 'Gm9',
    ['C9sus4', 'C9'],
    ...chorus,
    chorus[3] === 'C' ? ['Fmaj9/A', 'Em7b5'] : choose('Gm9', 'Em7b5'),
    ['A7sus4', choose('A7', 'A7b9')]
  ];
  const slot = slots[phrase];
  const split = Array.isArray(slot);
  let name = split ? slot[position % 2] : slot;
  if (name === 'Dm') name = choose('Dm9', phrase === 0 ? 'Dm(add9)' : 'Dm11');
  if (name === 'Bb') name = choose('Bbmaj9', 'Bbmaj7#11');
  if (name === 'F') name = choose('Fmaj9', 'F6/9');
  if (name === 'C') {
    // F -> C/E -> Dm gives the bass a descending line under the hook.
    name = choose('Cadd9', slots[phrase + 1] === 'Dm' ? 'C6/9/E' : 'C6/9');
  }
  const [root, ...notes] = voicings[name];
  // Start low, then lift D an octave to walk down through C and Bb to A.
  const bass = position === 1 && verse[3] === 'A7' && verse[1] === 'C' ? root + 12 : root;
  return { bass, notes, length: split ? 16 : 32 };
}

function hook(notes, phrase, seed) {
  // Reuse the call and answer over the next pair of chords. Adjacent
  // chord tones keep the generated contour singable in a single register.
  const random = randomFor(Math.imul(seed + phrase % 2, 0x9e3779b1));
  const rhythm = rhythms[Math.floor(random() * rhythms.length)];
  const tones = [...new Set(notes.map(note => 60 + note % 12))].sort((a, b) => a - b);
  if (tones[0] <= 62) tones.push(tones[0] + 12);
  const anchor = 1 + Math.floor(random() * (tones.length - 2));
  const direction = random() < 0.5 ? -1 : 1;
  const contour = [anchor, anchor + direction, random() < 0.5 ? anchor : anchor - direction];
  return rhythm.map(([start, length], i) => [start, tones[contour[i]], length]);
}

export function energyAt(bar) {
  const position = bar % bars;
  return position < 12 ? 0.32 + 0.05 * position : position < 20 ? 0.94 : 0.68 - 0.1 * (position - 20);
}

export function composeBar(bar, seed) {
  const position = bar % bars;
  const cycle = Math.floor(bar / bars);
  const random = randomFor(seed ^ Math.imul(bar + 1, 0x9e3779b1));

  const section = position < 8 ? 'verse' : position < 12 ? 'lift' : position < 20 ? 'chorus' : 'turn';
  const transpose = keyOffset(seed);
  const phrase = Math.floor(position / 2);
  const { bass, notes, length } = harmony(position, seed, cycle);
  const pitches = notes.map(note => note + transpose);
  const change = position % 2 === 0 || length === 16;
  const energy = energyAt(bar);
  const major = section === 'chorus';
  const pattern = patterns[((seed >>> 7) + cycle + phrase) % patterns.length];
  const groove = position % 2 && random() < 0.65 ? [0, 2, 5, 7, 10, 14] : [0, 2, 6, 8, 10, 14];
  const melody = major ? hook(notes, phrase, seed) : [];
  const steps = [];
  for (let i = 0; i < 16; i++) {
    const beat = i % 4;
    const kick = beat === 0;
    const accent = kick ? 1 : beat === 2 ? 0.78 : 0.57;
    const hit = groove.indexOf(i);
    const pickup = bass < 38 && (i === 7 || (i === 14 && position % 4 === 3));
    const breathe = position === 11 && i >= 12;
    const sub = hit < 0 || breathe ? null : {
      pitch: bass + transpose + (pickup ? 12 : 0), length: (groove[hit + 1] ?? 16) - i
    };
    // The pulse emerges from the pad in short runs, then recedes under the hook.
    const rest = breathe || position < 2 || position === 23 || (section === 'verse' && i < 6) ||
      (major && i >= 8) || (beat === 3 && random() < 0.24);
    const arp = rest ? null : pitches[pattern[i % pattern.length]];
    const note = melody.find(([start]) => start === i + (position % 2) * 16);
    const synth = note && { pitch: note[1] + transpose, length: note[2] };
    steps.push({
      section, energy, kick, pad: i === 0 && change ? { notes: pitches, length } : null,
      synth, sub, arp,
      accent: accent * (0.91 + random() * 0.09),
      hat: beat === 2 && position !== 0,
      clap: (i === 4 || i === 12) && position >= 2 && position < 23
    });
  }
  return steps;
}
