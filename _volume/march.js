import { DataTexture, GLSL3, HalfFloatType, Matrix3, RedFormat, RepeatWrapping, RGFormat,
  UnsignedByteType, Vector2, Vector3, Vector4, WebGLRenderTarget } from 'three';

// Reduce spatial resolution before dropping samples along the central rays.
const budgets = [
  [300000, 48], [210000, 48], [150000, 44], [105000, 40], [75000, 34], [54000, 28], [38000, 22]
];

// Approximate centers at neutral warp. These are cache hints, never offsets
// to the field. Misses always use the original analytic noise.
const centers = [[0, 0], [5, 1], [3, 11], [10, 4], [2, 2], [2, 1]];
function positionWindows(out, flow) {
  let index = 0;
  for (let slot = 0; slot < centers.length; slot++) {
    let x = centers[slot][0] + VELOCITIES[slot * 2] * flow;
    let y = centers[slot][1] + VELOCITIES[slot * 2 + 1] * flow;
    for (let i = 0; i < 5; i++) {
      out[index++] = Math.round(x);
      out[index++] = Math.round(y);
      [x, y] = [1.6 * x - 1.2 * y, 1.2 * x + 1.6 * y];
    }
  }
}

export function createMarch(field, onError, hdrDisplay = false) {
  const { renderer, uniforms: u } = field;
  const gl = renderer.getContext();
  const type = gl.getExtension('EXT_color_buffer_float') ? HalfFloatType : UnsignedByteType;
  // Internal HDR: with float render targets, the bloom and light passes
  // carry linear radiance (values > 1) and resolve unpacks the packed
  // march samples to linear HDR before tone-mapping once. The packed
  // [0,1] march/history storage is kept (half-float precision there is
  // ~6e-5, versus 0.004 for direct linear storage). Without float targets
  // the whole path stays packed/byte. The 9x7 probe stays byte: it only
  // guides steering by relative brightness.
  const hdr = type === HalfFloatType;
  const targets = [0, 1].map(() => new WebGLRenderTarget(1, 1, { type, depthBuffer: false }));
  const probe = new WebGLRenderTarget(9, 7, { depthBuffer: false });
  const pixels = new Uint8Array(probe.width * probe.height * 4);
  const volume = field.material(FLIGHT, GLSL3);
  const shadow = field.material(FLIGHT, GLSL3);
  shadow.defines.LIGHT_PASS = 1;
  const light = new WebGLRenderTarget(1, 1, { format: RedFormat, type, depthBuffer: false });
  const bloom = field.material(RESOLVE);
  bloom.defines.BLOOM_PASS = 1;
  const glow = new WebGLRenderTarget(1, 1, { type, depthBuffer: false });
  const resolve = field.material(RESOLVE);
  if (hdr) {
    bloom.defines.HDR_BUFFER = 1;
    resolve.defines.HDR_BUFFER = 1;
  }
  // Probed float backbuffer: the final pass outputs linear HDR instead of
  // gamma-encoded, ACES-clamped LDR.
  if (hdrDisplay) resolve.defines.HDR_DISPLAY = 1;
  const blue = new DataTexture(Uint8Array.from(atob(BLUE_NOISE), c => c.charCodeAt(0)), 64, 64, RedFormat);
  blue.wrapS = blue.wrapT = RepeatWrapping;
  blue.needsUpdate = true;
  const maxSize = gl.getParameter(gl.MAX_TEXTURE_SIZE);
  const lattice = type === HalfFloatType && maxSize >= 2048
    ? new WebGLRenderTarget(2048, 1536, { type, format: RGFormat, depthBuffer: false }) : null;
  const bake = field.material(LATTICE, GLSL3);
  if (lattice) {
    volume.defines.CACHE_LATTICE = 1;
    shadow.defines.CACHE_LATTICE = 1;
  }
  Object.assign(u, {
    uEye: { value: new Vector3() }, uBasis: { value: new Matrix3() }, uLens: { value: 0 },
    uGrid: { value: new Vector2() }, uLastGrid: { value: new Vector2() }, uSteps: { value: 0 },
    uImage: { value: null }, uHistory: { value: null }, uHistoryWeight: { value: 0 },
    uLattice: { value: null }, uCenters: { value: new Float32Array(60) },
    uBlue: { value: blue },
    uMusic: { value: new Vector3() },
    // 14-bus telemetry from the hybrid engine, smoothed per frame:
    // A: kick, snare, hats, sub · B: mid_bass, reese, felt_keys, piano
    // C: wt_chords, guitar, modal_arp, brass · D: lead, atmo, energy, hpf
    uBusA: { value: new Vector4() }, uBusB: { value: new Vector4() },
    uBusC: { value: new Vector4() }, uBusD: { value: new Vector4() },
    // Spectrum analysis (bass, mid, high, rms), lead pitch (meter, norm)
    // and sidechain duck level — all smoothed like the buses.
    uSpectrum: { value: new Vector4() }, uLead: { value: new Vector2() },
    uDuck: { value: 0 },
    uGlow: { value: null }, uGlowGrid: { value: new Vector2() },
    uLight: { value: null }, uLightGrid: { value: new Vector2() },
    uLastEye: { value: new Vector3() }, uLastBasis: { value: new Matrix3() },
    // HDR flight view: higher exposure than the old packed path, whose
    // highlights were compressed before the tone-map. Applies only to the
    // resolve pass; the flat hero uses its own shader.
    uLastProjection: { value: new Vector2() }, toneMappingExposure: { value: 1.0 }
  });

  let level = matchMedia('(pointer: coarse)').matches ? 5 : 2;
  let slow = 0, elapsed = 0, frames = 0, recoveryFrames = 60;
  let next = 0, valid = false;
  let probing = false, generation = 0, sinceProbe = 0;
  let nextBake = 0;

  function reset() {
    valid = false;
    slow = elapsed = frames = 0;
    generation++;
  }

  function adapt(seconds) {
    const target = 0.0175;
    const frame = Math.min(seconds, 0.05);
    slow = Math.max(0, slow + frame - target);
    elapsed += frame;
    frames++;
    // One shader compilation hitch is not sustained GPU pressure.
    if (slow > 0.045) {
      if (level < budgets.length - 1) {
        level++;
        recoveryFrames = 240;
        reset();
      } else {
        slow = elapsed = frames = 0;
      }
    } else if (frames >= recoveryFrames) {
      // Browser frame timestamps can alternate above and below budget at 60 Hz.
      if (elapsed / frames < target && level > 0) {
        level--;
        recoveryFrames = 60;
        reset();
      } else {
        elapsed = frames = 0;
      }
    }
  }

  // A small independent set of sightlines, evaluated by the same march. Read
  // them asynchronously so steering never stalls the main framebuffer.
  function survey(flight) {
    const token = generation;
    probing = true;
    u.uGrid.value.set(probe.width, probe.height);
    u.uHistoryWeight.value = 0;
    field.pass(volume, probe);
    renderer.readRenderTargetPixelsAsync(probe, 0, 0, probe.width, probe.height, pixels)
      .then(() => {
        if (generation === token) flight.guide(pixels, probe.width, probe.height);
      })
      .catch(onError)
      .finally(() => { probing = false; });
  }

  function draw(flight, dt, cues) {
    const { depth, eye, basis, lens } = flight;
    u.uDepth.value = depth;
    const music = u.uMusic.value;
    if (!depth) {
      music.set(0, 0, 0);
      if (valid) reset();
      field.draw();
      return;
    }
    // The kick owns the lens; snare/hats lift the halo; atmo + stage
    // energy swell the light. Derived from the 14 bus meters when present.
    const buses = cues?.buses;
    if (cues?.running && buses) {
      music.y = buses.kick.meter;
      music.x = Math.max(0.78 * music.y, Math.max(buses.snare.meter, buses.hats.meter * 0.6));
    } else if (cues?.running) {
      music.y = cues.pulseStrength;
      music.x = Math.max(0.78 * music.y, cues.bassPulse * (0.18 + 0.12 * cues.bassStrength));
    } else {
      const release = Math.exp(-dt / 0.075);
      music.x *= release;
      music.y *= release;
    }
    const swell = buses ? buses.atmo.meter * 0.6 + cues.energy * 0.4
      : cues ? cues.movement * (0.6 + 0.4 * cues.energy) : 0;
    music.z += (swell - music.z) * (1 - Math.exp(-dt / 0.22));
    // Smooth the raw bus meters: fast attack, slow release, so hits punch
    // the visualizer and the field breathes between them.
    const busTarget = (vec, values) => {
      for (let i = 0; i < 4; i++) {
        const target = values[i] || 0;
        const k = target > vec.getComponent(i) ? 1 - Math.exp(-dt / 0.03) : 1 - Math.exp(-dt / 0.18);
        vec.setComponent(i, vec.getComponent(i) + (target - vec.getComponent(i)) * k);
      }
    };
    if (buses) {
      busTarget(u.uBusA.value, ['kick', 'snare', 'hats', 'sub'].map(id => buses[id]?.meter));
      busTarget(u.uBusB.value, ['mid_bass', 'reese', 'felt_keys', 'piano'].map(id => buses[id]?.meter));
      busTarget(u.uBusC.value, ['wt_chords', 'guitar', 'modal_arp', 'brass'].map(id => buses[id]?.meter));
      busTarget(u.uBusD.value, [buses.lead?.meter, buses.atmo?.meter, cues.energy,
        Math.min(1, Math.max(0, (cues.hpfHz - 20) / 650))]);
    } else {
      busTarget(u.uBusA.value, []); busTarget(u.uBusB.value, []);
      busTarget(u.uBusC.value, []); busTarget(u.uBusD.value, []);
    }
    // Spectrum bands, lead pitch and ducking, smoothed the same way.
    const smoothScalar = (current, target, attack, release) =>
      current + (target - current) * (target > current ? 1 - Math.exp(-dt / attack) : 1 - Math.exp(-dt / release));
    const spec = u.uSpectrum.value;
    if (cues) {
      spec.setComponent(0, smoothScalar(spec.x, cues.bass || 0, 0.04, 0.15));
      spec.setComponent(1, smoothScalar(spec.y, cues.mid || 0, 0.04, 0.15));
      spec.setComponent(2, smoothScalar(spec.z, cues.high || 0, 0.04, 0.15));
      spec.setComponent(3, smoothScalar(spec.w, cues.rms || 0, 0.08, 0.12));
      u.uLead.value.x = smoothScalar(u.uLead.value.x, buses ? buses.lead.meter : 0, 0.03, 0.18);
      u.uLead.value.y = smoothScalar(u.uLead.value.y, cues.leadNorm ?? 0.5, 0.2, 0.2);
      const duckIds = ['sub', 'mid_bass', 'reese', 'wt_chords', 'brass', 'felt_keys', 'lead'];
      const duckTarget = buses ? Math.max(0, ...duckIds.map(id => buses[id]?.duck || 0)) : 0;
      u.uDuck.value = smoothScalar(u.uDuck.value, duckTarget, 0.03, 0.18);
    } else {
      spec.set(0, 0, 0, 0);
      u.uLead.value.set(0, 0.5);
      u.uDuck.value = 0;
    }
    if (music.x < 0.001) music.x = 0;
    if (!cues && music.z < 0.001 && !music.x) music.set(0, 0, 0);
    if (lattice && u.uFlow.value >= nextBake) {
      positionWindows(u.uCenters.value, u.uFlow.value + 4);
      nextBake = u.uFlow.value + 8;
      field.pass(bake, lattice);
      u.uLattice.value = lattice.texture;
    }
    adapt(dt);
    const [budget, steps] = budgets[level];
    const { x: width, y: height } = u.uRes.value;
    // Short rays leave enough work for native resolution. Trade pixels for
    // samples continuously, without reallocating the two textures every frame.
    const load = Math.min(1, depth * 145 / (steps - 1));
    const cruiseScale = Math.sqrt(budget / (width * height));
    const scale = Math.min(1, cruiseScale / Math.sqrt(load));
    const target = targets[next];
    const previous = targets[1 - next];
    target.setSize(width, height);
    target.viewport.set(0, 0, Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
    u.uSteps.value = 1 + (steps - 1) * load;
    u.uEye.value.copy(eye);
    u.uBasis.value.copy(basis);
    // Open the folds on the beat without moving the eye off its flight path.
    // The history projection must follow this same lens to avoid ghosting.
    u.uLens.value = lens * (1 - 0.016 * music.y);
    u.uHistory.value = valid ? previous.texture : null;
    // Share 32 slices of light transmission across rays. Size for the current
    // tier, not the changing entry viewport, to avoid reallocating every frame.
    const tile = u.uLightGrid.value;
    const lightScale = Math.min(1, cruiseScale) / 4;
    tile.set(Math.min(Math.ceil(width * lightScale), Math.floor(maxSize / 8)),
      Math.min(Math.ceil(height * lightScale), Math.floor(maxSize / 4)));
    light.setSize(tile.x * 8, tile.y * 4);
    field.pass(shadow, light);
    u.uLight.value = light.texture;
    sinceProbe += dt;
    if (flight.cruising && !probing && sinceProbe > 0.25) {
      sinceProbe = 0;
      survey(flight);
    }
    u.uGrid.value.set(target.viewport.z, target.viewport.w);
    u.uLastGrid.value.set(previous.viewport.z, previous.viewport.w);
    u.uHistoryWeight.value = valid ? 0.72 * depth : 0;
    field.pass(volume, target);
    u.uImage.value = target.texture;
    if (music.x > 0) {
      const scale = Math.min(1 / 4, 64 / Math.min(width, height), 224 / Math.max(width, height));
      glow.setSize(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
      u.uGlowGrid.value.set(glow.width, glow.height);
      field.pass(bloom, glow);
      u.uGlow.value = glow.texture;
    }
    field.pass(resolve, null);
    u.uLastEye.value.copy(eye);
    u.uLastBasis.value.copy(basis);
    u.uLastProjection.value.set((1 - depth) * 1.3, u.uLens.value * depth);
    next = 1 - next;
    valid = true;
  }

  return { draw, reset };
}
