#include <uniforms>
uniform float uDepth;

// The integer layer advances the sine phase. On layer zero this is the
// hero's exact lattice hash; no independent seed or second field.
float hash(vec2 p, float layer) {
  return fract(sin(dot(p, vec2(127.1, 311.7)) + layer) * 43758.5453123);
}

float plane(vec2 i, vec2 u, float layer) {
  return mix(mix(hash(i, layer), hash(i + vec2(1.0, 0.0), layer), u.x),
             mix(hash(i + vec2(0.0, 1.0), layer), hash(i + vec2(1.0, 1.0), layer), u.x), u.y);
}

float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  return mix(plane(i.xy, u.xy, i.z), plane(i.xy, u.xy, i.z + 1.0), u.z);
}

float fbm(float z, vec2 p) {
  float v = 0.0, a = 0.5;
  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 5; i++) {
    v += a * noise(vec3(p, z));
    p = m * p;
    z *= length(m[0]);
    a *= 0.5;
  }
  return v;
}

#include <rotation>

vec4 field(vec2 p, vec2 sp, float rippleGlow, float z) {
  float t = uFlow;
  #include <warp>
  #include <palette>
  return vec4(col, f);
}

// Parallel rays enter at z = 0. The zero-length integral has a one-sample
// limit, using the very same 3D field as the finite-depth diagnostic.
vec3 march(vec2 p, vec2 sp, float rippleGlow) {
  if (uDepth == 0.0) return field(p, sp, rippleGlow, 0.0).rgb;

  const int steps = 16;
  float ds = uDepth / float(steps);
  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float transmission = 1.0;
  vec3 radiance = vec3(0.0);
  for (int i = 0; i < steps; i++) {
    float z = (float(i) + jitter) * ds;
    vec4 material = field(p, sp, rippleGlow, z);
    float through = exp(-material.a * ds);
    radiance += transmission * (1.0 - through) * material.rgb;
    transmission *= through;
  }
  return radiance / max(1.0 - transmission, 0.000001);
}

void main() {
  #include <domain>
  vec3 col = march(p, sp, rippleGlow);
  #include <finish>
  gl_FragColor = vec4(col, 1.0);
}
