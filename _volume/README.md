# Liquid homepage hero and local studies

From the repository root run `python3 build_pages.py` to generate the
homepage, including the original WebGL1 shader, controls and `preview.css`.
Then run `npm ci` and `npm run build` from this directory. The build reads
the homepage shader and writes `../liquid-hero.js` for GitHub Pages, plus
local review pages ignored by Git. Keep the bundle and its source in sync.

## Homepage: `../index.html`

`preview.html` is a local copy that resolves the same bundle, stylesheet,
fonts and links from the directory above. The three standalone studies
below remain available separately.

The **two-corner icon** starts the morph, continuous flight and instrumental
music, expanding the hero to fill the tab (no browser fullscreen request).
The hero expands from its position on the page and contracts to the same
bounds on return, with no canvas swap. Instead of jumping to the Stage 2
review timestamps, it interpolates from the current material state to the
state reached by the same tide simulation at the end of entry. Pressing the
icon again (or Esc) eases back. Reduced motion resizes immediately and
keeps the field flat. Without WebGL2 or a loaded bundle, the original
homepage engine runs without these controls.

The soundtrack is the Hybrid Dance Studio v3.5 engine, extracted into
`hybrid-engine.js` (regenerate with `extract-hybrid.mjs`; UI removed). It is
a 14-bus, non-FM Web Audio engine — kick, snare, hats, sub, fold bass,
Reese, felt keys, piano, wavetable chords, Karplus-Strong guitar, modal
arp, brass, formant lead and soundscape. **Every play generates a new
composition**: fresh seed, archetype blend, Camelot key, mode, tempo,
swing, sculpt and motif. PAUSE stops the scheduler; PLAY starts a new
song. Hiding the tab pauses playback.

- `snapshot()` (per frame) exposes the 14 bus meters plus ducking, stage
  energy, master spectrum bands and RMS. The flight shader reads four
  smoothed bus vectors (`uBusA`–`uBusD`), spectrum (`uSpectrum`), lead
  pitch (`uLead`) and duck level (`uDuck`): kick drives the lens pulse,
  snare/hats the halo, sub/fold/Reese the scatter body, wavetable chords
  and felt/piano lift crests, modal arp adds shimmer, lead + brass boost
  crest light, atmo swells the light, and the build high-pass thins the
  near field. The lead chord shapes the bright areas directly: its pitch
  shifts the crest density peak and its level narrows it, then glows hot
  pink on those crests. Spectrum bands act as their own layer — bass
  swells density, mids add fold detail, highs sparkle, and master RMS
  breathes the whole frame. Guitar glints on front sheets, sub deepens
  the far field, and sidechain ducking pumps the light with the audio.
  Legacy `uMusic` pulse/glow/swell are derived from kick, snare/hats and
  atmo/energy. No bus effects run in the flat view, under reduced motion,
  or in the standalone studies.
- `engines/` (ASTELLAR MASTER) and `music.js`/`score.js` remain for the
  `audition.html` studio only; the hero no longer uses them.

## Stage 1: `stage-1.html`

Both views share a clock and pointer. **Pause & compare** reads the two RGB
buffers before CSS scaling. The left uses the homepage shader; the right
samples the 3D field at zero depth. The original roll-off applies to both.
**Probe depth** holds time and the projection fixed and integrates one
lattice unit on the right. This diagnostic is not the inside view.

## Stage 2: `stage-2.html`

The starting pair is the first tide crest and trough of the undisturbed
hero sampled at 60 Hz. The slider interpolates `uFlow`, `uTide` and `uTime`
before one draw of the zero-depth field. Playback eases between them over
the interval separating the frames, then reverses. Reduced motion starts paused.

**Pick live frames** continues to B, then runs the hero's time integration.
Choose **Mark A** and **Mark B** to review your own pair, starting back
from B. Reload to restore the initial pair. No pointer stirring, camera
travel or new shader inputs are involved in this review.

## Stage 3: `stage-3.html`

**Enter volume** starts a local flight, not browser fullscreen. The field
continues on the hero's live clock rather than replaying the Stage 2 test
pair. The eye follows a winding route with drifting turns. A small set of
asynchronous sightlines through the same field guides the view toward lit
folds. No fixed final pose or loop reset is needed.

- Move the pointer or drag to steer gently while stirring. A tap still
  ripples. Tilt is optional on secure touch devices that already supply
  orientation events. The study never requests sensor access.
- **Hold liquid** freezes the material but leaves the camera moving for
  checking parallax. **Pause** holds both.
- **Return** or **Esc** reverses entry or eases home from the current
  bank. Reduced motion keeps the flat view.
- Entry starts at the flat grid resolution. As rays lengthen, the renderer
  trades pixels for depth samples gradually, up to 48 samples per ray.
- At full depth the renderer can trace up to 300,000 rays per frame before
  upscaling. It backs off for sustained frame overruns, not a single startup
  stall. Quality recovers on average frame time over 60 frames, or 240
  frames for the first retry after a downshift. This lets a 60 Hz browser
  recover even when its frame timestamps alternate between 16 and 18 ms.
- Starting on the first nonzero-depth frame, compatible GPUs cache
  the original noise lattice in a 12 MiB half-float texture. Six windows
  follow the warp's independent flow rates. Only cache coverage moves:
  outside a window, or without float targets, the shader evaluates the
  original noise directly. The field never wraps or resets.
- Each frame in flight shares 32 depth slices of shadow transmission
  between nearby rays. Blue-noise offsets vary by depth, not by time.
  Reprojection rejects changing folds, and the output filter restores
  detail where neighboring rays agree on the edge direction.
- Internal HDR (WebGL2): with `EXT_color_buffer_float`, the bloom and light
  passes carry linear radiance (values > 1) and `resolve.glsl` unpacks the
  packed march samples to linear HDR before a single ACES tone-map. March
  and history keep their precise packed `[0,1]` storage (half-float
  precision ~6e-5 there) and blend linearly after unpacking. Without float
  render targets the whole path stays packed/byte. The WebGL2 canvas itself
  is still an LDR backbuffer, so this buys highlight range and cleaner
  bloom/history, not HDR display output — that would need WebGPU.
- Flight shading is density-first at full resolution: the warp and density
  are always evaluated fresh, but the shimmer fBm is skipped for samples
  absorbing under 0.10 (density and extinction are unchanged; the light
  pass never shades at all), and the march stops at transmittance 0.02
  (opacity = 1 − transmittance, so at most 2% of the light is dropped).
  Warp-hold, warp-interpolation, free-flight jumps and step cuts were
  measured against this in `bench-f-preview.html` and rejected: RMS
  4–13/255 against the 48-step baseline, versus 1.1/255 for this change
  at −18% render time on an M5 Pro.
- The frame meter measures this browser, not a simulated GPU. To check
  the phone target, open the standalone review on a physical mid-range
  phone and observe sustained travel, steering and return after warm-up.

## Verification

`npm test` requires installed Google Chrome. It rebuilds the bundle and
studies and checks against the homepage's WebGL1 fallback, including
pointer input, ripple decay, the morph states and the flight's flat view.
It also checks a long traversal, entry edge contrast, camera motion while
holding the liquid, quality recovery after overload, byte-exact returns
and the reduced-motion guard.
It compares an interior view with the no-float fallback at the same pose;
unlike the flat view, this comparison allows small interpolation and
history quantization differences (RGB RMS below 2/255).
The homepage checks additionally cover animated bounds, both exit paths,
denial, reduced motion, WebGL1 fallback, automatic music, delayed audio
output, the offbeat response and release on stop, variation across seeds,
and a stereo offline render of the hook with and without its lead.
