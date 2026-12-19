#ifdef CACHE_LATTICE
uniform highp sampler2D uLattice;
uniform vec2 uCenters[30];
#endif

float noise(vec3 p, int slot, int octave) {
#ifdef CACHE_LATTICE
  // Each fBm owns a 16 x 8 block of 64-pixel tiles. Its five octaves
  // occupy 4, 8, 16, 32 and 64 slices, with adjacent Z planes in RG.
  float scale = float(1 << octave);
  vec2 center = uCenters[slot * 5 + octave];
  vec3 cell = floor(p) + vec3(32.0 - center, scale);
  // Cells are integral. Negative indices wrap above the unsigned upper
  // bounds; the last XY texel is reserved for the bilinear neighbor.
  if (all(lessThan(uvec3(ivec3(cell)), uvec3(63u, 63u, uint(4.0 * scale))))) {
    vec3 f = fract(p);
    vec3 u = f * f * (3.0 - 2.0 * f);
    float layer = cell.z + 4.0 * (scale - 1.0);
    float row = floor(layer / 16.0);
    vec2 tile = vec2(layer - 16.0 * row, row) + vec2(float(slot % 2) * 16.0, float(slot / 2) * 8.0);
    vec2 xy = (tile * 64.0 + cell.xy + 0.5 + u.xy) / vec2(2048.0, 1536.0);
    vec2 planes = texture(uLattice, xy).rg;
    return mix(planes.x, planes.y, u.z);
  }
#endif
  return analyticNoise(p);
}
