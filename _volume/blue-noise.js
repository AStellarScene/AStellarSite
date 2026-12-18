// Rank a toroidal tile by Gaussian void-and-cluster density at build time.
// The same ranks drive the ray strata and the sub-byte output dither.
export function blueNoise() {
  const side = 64;
  const size = side * side;
  const occupied = new Uint8Array(size);
  const energy = new Float64Array(size);
  const rank = new Uint8Array(size);
  const kernel = [];
  for (let y = -5; y <= 5; y++) {
    for (let x = -5; x <= 5; x++) {
      kernel.push([x, y, Math.exp(-(x * x + y * y) / 4.5)]);
    }
  }

  function set(index, value) {
    const delta = value - occupied[index];
    occupied[index] = value;
    const x = index % side, y = Math.floor(index / side);
    for (const [dx, dy, weight] of kernel) {
      const col = (x + dx + side) % side, row = (y + dy + side) % side;
      energy[row * side + col] += delta * weight;
    }
  }

  function extreme(cluster) {
    let best = -1;
    for (let i = 0; i < size; i++) {
      if (occupied[i] !== cluster) continue;
      if (best < 0 || (cluster ? energy[i] > energy[best] : energy[i] < energy[best])) best = i;
    }
    return best;
  }

  const seeds = size / 8;
  for (let i = 0; i < seeds; i++) set((i * 1597) % size, 1);
  for (let i = 0; i < size; i++) {
    const dense = extreme(1);
    set(dense, 0);
    const empty = extreme(0);
    set(empty, 1);
    if (dense === empty) break;
  }
  const seed = occupied.slice();
  for (let i = seeds - 1; i >= 0; i--) {
    const index = extreme(1);
    rank[index] = i * 256 / size;
    set(index, 0);
  }
  for (let i = 0; i < size; i++) if (seed[i]) set(i, 1);
  for (let i = seeds; i < size; i++) {
    const index = extreme(0);
    rank[index] = i * 256 / size;
    set(index, 1);
  }
  return Buffer.from(rank).toString('base64');
}
