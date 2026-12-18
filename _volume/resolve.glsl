precision highp float;
uniform sampler2D uImage;
uniform sampler2D uBlue;
uniform vec2 uRes;
uniform vec2 uGrid;
uniform vec2 uGlowGrid;
uniform sampler2D uGlow;
uniform vec3 uMusic;
uniform float uDepth;
uniform float uTide;
uniform float uFade;
#include <tonemapping_pars_fragment>

vec3 sampleGrid(vec2 texel) {
  return texture2D(uImage, clamp(texel, vec2(0.5), uGrid - 0.5) / uRes).rgb;
}

#ifdef BLOOM_PASS
// Filter only bright folds on a small grid. Keep the halo out of the
// history buffers so the next bass note never picks up a trail.
void main() {
  vec3 glow = vec3(0.0);
  float total = 0.0;
  float radius = mix(0.52, 1.65, uMusic.x);
  for (int y = -2; y <= 2; y++) {
    for (int x = -2; x <= 2; x++) {
      vec2 offset = vec2(float(x), float(y));
      vec2 uv = (gl_FragCoord.xy + offset) / uGlowGrid;
      vec3 light = sampleGrid(uv * uGrid);
      float weight = exp(-0.5 * dot(offset, offset) / (radius * radius));
      glow += light * smoothstep(0.10, 0.46, light.r) * weight;
      total += weight;
    }
  }
  gl_FragColor = vec4(glow / total, 1.0);
}
#else
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 p = (uv - 0.5) * vec2(uRes.x / uRes.y, 1.0) * 2.6;
  // Test whether the gradient persists outside the central group of rays.
  // Recover contrast across coherent folds; average isolated bright samples.
  vec2 grid = uv * uGrid;
  vec2 h = vec2(0.6 * smoothstep(0.02, 0.45, uDepth));
  vec3 a = sampleGrid(grid - h);
  vec3 b = sampleGrid(grid + vec2(h.x, -h.y));
  vec3 c = sampleGrid(grid + vec2(-h.x, h.y));
  vec3 d = sampleGrid(grid + h);
  vec3 left = sampleGrid(grid - vec2(2.5 * h.x, 0.0));
  vec3 right = sampleGrid(grid + vec2(2.5 * h.x, 0.0));
  vec3 up = sampleGrid(grid + vec2(0.0, 2.5 * h.y));
  vec3 down = sampleGrid(grid - vec2(0.0, 2.5 * h.y));
  vec3 inner = 0.25 * (a + b + c + d);
  vec3 outer = 0.25 * (left + right + up + down);
  float coherent = dot(b + d - a - c, right - left) + dot(c + d - a - b, up - down);
  float isolated = smoothstep(0.012, 0.085, length(a + d - b - c));
  float edge = smoothstep(0.0002, 0.007, coherent) * (1.0 - isolated);
  vec3 center = clamp(sampleGrid(grid), min(min(a, b), min(c, d)), max(max(a, b), max(c, d)));
  vec3 detail = clamp(inner - outer, vec3(-0.036), vec3(0.036));
  vec3 packedLight = max(mix(mix(inner, outer, 0.24), center + 0.75 * detail, edge), vec3(0.0));
  vec3 linear = packedLight / max(1.0 - packedLight, vec3(0.001));
  if (uMusic.x > 0.0) {
    float bloom = uMusic.x * (0.4 + 0.68 * uMusic.x);
    linear += texture2D(uGlow, uv).rgb * (bloom * uDepth);
  }
  vec3 col = pow(linear, vec3(1.0 / 2.2));
  #include <finish>
  linear = pow(max(col, vec3(0.0)), vec3(2.2));
  vec3 filmic = ACESFilmicToneMapping(linear);
  col = pow(mix(linear, filmic, smoothstep(0.0, 0.35, uDepth)), vec3(1.0 / 2.2));
  float grain = texture2D(uBlue, gl_FragCoord.yx / 64.0).r;
  gl_FragColor = vec4(col + (grain - 0.5) * (uDepth / 255.0), 1.0);
}
#endif
