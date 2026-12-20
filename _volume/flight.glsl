uniform vec2 uGrid;
uniform vec2 uLastGrid;
uniform vec3 uEye;
uniform mat3 uBasis;
uniform float uLens;
uniform float uSteps;
uniform vec3 uMusic;
// 14-bus telemetry (smoothed in march.js): A kick/snare/hats/sub,
// B mid_bass/reese/felt_keys/piano, C wt_chords/guitar/modal_arp/brass,
// D lead/atmo/energy/hpf. All effects are gated by uDepth (flight only).
uniform vec4 uBusA;
uniform vec4 uBusB;
uniform vec4 uBusC;
uniform vec4 uBusD;
// Spectrum (bass, mid, high, rms), lead (meter, pitch 0..1), sidechain duck.
uniform vec4 uSpectrum;
uniform vec2 uLead;
uniform float uDuck;
uniform sampler2D uBlue;
uniform sampler2D uLight;
uniform vec2 uLightGrid;
uniform sampler2D uHistory;
uniform float uHistoryWeight;
uniform vec3 uLastEye;
uniform mat3 uLastBasis;
uniform vec2 uLastProjection;
out vec4 result;

// Density first: warp + density only. Colour is shaded separately, and only
// for samples whose absorbed weight can matter (see the main loop). The
// light pass needs density alone, so it never pays for colour at all.
struct Sampled { FieldWarp warp; vec2 p; vec2 sp; float rippleGlow; float z; };
Sampled sampleWarp(vec3 position, vec2 screen) {
  vec2 p = position.xy;
  #include <drifters>
  vec2 warped = sp;
  // The hand acts in the plane of the moving lens, even in a side-on bank.
  vec2 hand = mix(sp, screen, uDepth);
  sp = hand;
  #include <interaction>
  vec3 offset = mix(vec3(sp - hand, 0.0), uBasis * vec3(sp - hand, 0.0), uDepth);
  vec2 usedP = mix(p, screen, uDepth);
  vec2 usedSp = warped + offset.xy;
  float usedZ = position.z + offset.z;
  return Sampled(fieldWarp(usedSp, usedZ), usedP, usedSp, rippleGlow, usedZ);
}
vec3 sampleShade(Sampled s, bool doShimmer) {
  return fieldShade(s.p, s.sp, s.warp, s.rippleGlow, s.z, doShimmer);
}

float extinction(float f) {
  return f * (1.6 + 32.0 * smoothstep(0.32, 0.60, f));
}

float phaseHG(float cosine) {
  const float g = 0.38;
  return (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * cosine, 1.5);
}

const vec2 lightTiles = vec2(8.0, 4.0);
const float lastSlice = lightTiles.x * lightTiles.y - 1.0;

float lightAt(vec2 xy, float layer) {
  vec2 tile = vec2(mod(layer, lightTiles.x), floor(layer / lightTiles.x));
  return texture(uLight, (tile + xy) / lightTiles).r;
}

float rayDepth(float s) {
  return (0.34 + s * (0.14 + 0.67 * s)) * uDepth;
}

void main() {
#ifdef LIGHT_PASS
  vec2 address = gl_FragCoord.xy / uLightGrid;
  vec2 uv = fract(address);
#else
  vec2 uv = gl_FragCoord.xy / uGrid;
#endif
  vec2 aspect = vec2(uRes.x / uRes.y, 1.0);
  vec2 screen = (uv - 0.5) * aspect * 2.0;
  // The parallel front rays converge to a single eye as the lens opens.
  vec3 origin = uEye + uBasis * vec3(screen * 1.3 * (1.0 - uDepth), 0.0);
  vec3 ray = uBasis * vec3(screen * uLens * uDepth, 1.0);
  vec3 light = uBasis * normalize(vec3(0.45 - 0.21 * uMusic.z, 0.62 + 0.12 * uMusic.z, 1.0));
#ifdef LIGHT_PASS
  float s = (floor(address.x) + floor(address.y) * lightTiles.x) / lastSlice;
  vec3 point = origin + ray * rayDepth(s) + light * 0.18;
  float shadow = extinction(sampleWarp(point, screen * 1.3).warp.f);
  result = vec4(exp(-0.18 * shadow), 0.0, 0.0, 1.0);
#else
  // Keep bilinear taps inside their slice, even at the edge of the lens.
  vec2 lightUV = clamp(uv * uLightGrid, vec2(0.5), uLightGrid - 0.5) / uLightGrid;
  float phase = phaseHG(dot(normalize(ray), light));
  float count = max(1.0, uSteps - min(3.0, 0.1 * uSteps) * smoothstep(0.45, 1.1, length(screen)));
  float interval = 1.0 / count;
  float transmittance = 1.0;
  float opacity = 0.0;
  float distanceSum = 0.0;
  vec3 radiance = vec3(0.0);
  for (int i = 0; i < 48; ++i) {
    // Opacity = 1 - transmittance, so stopping at 0.02 leaves <= 2% of the
    // light unaccounted for, versus <= 0.4% before.
    if (float(i) >= count || transmittance < 0.02) break;
    // Concentrate the budget where the first lit sheets occlude deeper folds.
    float start = float(i) * interval;
    float end = min(start + interval, 1.0);
    float ds = (end - start) * (0.14 + 0.67 * (start + end)) * uDepth;
    // Build high-pass: thin the near field as the build filter rises.
    ds *= 1.0 - 0.22 * uBusD.w * (1.0 - start);
    float nearZ = rayDepth(start);
    vec2 tap = gl_FragCoord.xy + vec2(13.0, 21.0) * float(i);
    float offset = (texture(uBlue, tap / 64.0).r * 255.0 + 0.5) / 256.0;
    float z = nearZ + offset * ds;
    vec3 point = origin + ray * z;
    Sampled sampled = sampleWarp(point, screen * 1.3);
    float sigma = extinction(sampled.warp.f);
    // Spectrum + sub: the low end swells the volume, sub hits deepen it.
    sigma *= 1.0 + 0.30 * uSpectrum.x * uDepth;
    sigma *= 1.0 + 0.35 * uBusA.w * smoothstep(0.45, 0.9, start) * uDepth;
    // Avoid cancellation in 1-exp(-tau) on the first and last subpixel steps.
    float tau = sigma * ds * length(ray);
    float absorbed = tau < 0.001 ? tau * (1.0 - 0.5 * tau) : 1.0 - exp(-tau);
    // Shade only when the sample can matter: below 0.10 absorbed, the
    // shimmer fBm is replaced by its neutral 0.5 and density is unchanged.
    vec3 sampleColor = sampleShade(sampled, absorbed >= 0.10);
    // Lead chords shape the bright areas: the lead pitch shifts where the
    // crest peak sits in density space and narrows it, so bright folds
    // move with the melody; lead + brass lift the tightest crests.
    float leadCenter = mix(0.52, 0.52 + 0.04 * (uLead.y - 0.5) * 2.0, uLead.x * uDepth);
    float crest = pow(clamp(1.0 - abs(sampled.warp.f - leadCenter) * (4.6 + 1.8 * uLead.x * uDepth), 0.0, 1.0), 8.0);
    crest = clamp(crest * (1.0 + 0.5 * (uLead.x + uBusC.w) * uDepth), 0.0, 1.0);
    float slice = mix(start, end, offset) * lastSlice;
    float lightThrough = mix(lightAt(lightUV, floor(slice)), lightAt(lightUV, ceil(slice)), fract(slice));
    // Sidechain pump: the light dips with the audio ducking.
    lightThrough *= 1.0 - 0.18 * uDuck * uDepth;
    float scatter = 0.035 + 0.95 * phase * lightThrough *
      (0.65 + 1.6 * crest + uMusic.y * (0.03 + 0.4 * crest));
    // Reese + fold bass add body; the modal arp adds shimmer; mids add fold detail.
    scatter += (0.5 * uBusB.y + 0.3 * uBusB.x) * phase * lightThrough * uDepth;
    scatter += 0.25 * uBusC.z * uDepth;
    scatter += 0.35 * uSpectrum.y * phase * lightThrough * uDepth;
    scatter *= 1.0 - 0.15 * uDuck * uDepth;
    float thickness = (1.0 - transmittance) * uDepth;
    vec3 color = mix(sampleColor, vec3(0.48, 0.10, 0.17), thickness * 0.7);
    // Wavetable chords lift crests toward violet; felt keys + piano add warmth.
    color += vec3(0.10, 0.06, 0.14) * uBusC.x * (0.4 + 0.6 * crest) * uDepth;
    color += vec3(0.08, 0.05, 0.03) * (uBusB.z + uBusB.w) * crest * uDepth;
    // The lead note glows hot pink on the crests it shaped.
    color += vec3(1.55, 0.84, 0.92) * uLead.x * crest * uDepth;
    // Guitar glints on the front sheets; highs sparkle on a subset of samples.
    color += vec3(1.0, 0.85, 0.7) * uBusC.y * 0.35 * (1.0 - start) * crest * uDepth;
    color += vec3(0.85, 0.92, 1.0) * uSpectrum.z * step(0.7, offset) * 0.35 * uDepth;
    float weight = transmittance * absorbed;
    opacity += weight;
    radiance += weight * pow(max(color, vec3(0.0)), vec3(2.2)) * mix(1.0, scatter, uDepth);
    distanceSum += weight * z;
    transmittance *= 1.0 - absorbed;
  }

  opacity = max(opacity, 1.0e-20);
  float distanceMean = distanceSum / opacity;
  radiance *= mix(1.0, opacity, uDepth) / opacity;
  // Overall level exposure: the master RMS breathes the whole frame.
  radiance *= 1.0 + 0.35 * uSpectrum.w * uDepth;
  // Reproject the optical centroid; reject occlusions and rapid changes in the flow.
  if (uHistoryWeight > 0.0) {
    vec3 last = (origin + ray * distanceMean - uLastEye) * uLastBasis;
    float span = uLastProjection.x + last.z * uLastProjection.y;
    vec2 coord = 0.5 + 0.5 * last.xy / (max(span, 0.0001) * aspect);
    if (span > 0.0 && all(lessThan(abs(coord - 0.5), vec2(0.5)))) {
      vec2 texel = clamp(coord * uLastGrid, vec2(0.5), uLastGrid - 0.5);
      vec4 history = texture(uHistory, texel / uRes);
      // Packed [0,1] storage keeps half-float precision (~6e-5) for the
      // history; the blend itself is linear, after unpacking.
      vec3 old = history.rgb / max(1.0 - history.rgb, vec3(0.001));
      float change = abs(history.a - last.z) * 7.0 + length(history.rgb - radiance / (1.0 + radiance)) * 2.0;
      radiance = mix(radiance, old, uHistoryWeight * (1.0 - smoothstep(0.01, 0.18, change)));
    }
  }
  result = vec4(radiance / (1.0 + radiance), distanceMean);
#endif
}
