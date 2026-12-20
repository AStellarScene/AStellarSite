---
title: The Field You Can Enter
date: 2026-12-20
description: The liquid on my home page is one simulated field rendered two ways, with a generative music engine composing underneath it. A brief on the field, the raymarched volume, the morph, the HDR pipeline, and the bus-to-shader bridge.
---

The liquid on my home page is not a video and it is not a recording. It is one simulated field, rendered two ways, with a music engine composing underneath it in real time. This is a brief on how it actually works, because the short version keeps sounding like a trick and it is not one.

<figure>
<div class="figbox">
<svg viewBox="0 0 720 250" role="img" aria-label="System overview diagram">
<g font-family="var(--mono)">
<rect x="10" y="60" width="200" height="110" rx="14" fill="rgba(255,255,255,0.03)" stroke="rgba(255,255,255,0.28)"/>
<text x="30" y="92" fill="#F2F2F2" font-size="13">THE FIELD</text>
<text x="30" y="118" fill="#C9C9C9" font-size="11">tide simulation</text>
<text x="30" y="136" fill="#C9C9C9" font-size="11">flow · ripples · warp</text>
<text x="30" y="154" fill="#9a9a9a" font-size="11">one clock, one pointer</text>
<rect x="260" y="60" width="200" height="110" rx="14" fill="rgba(255,255,255,0.03)" stroke="rgba(255,255,255,0.28)"/>
<text x="280" y="92" fill="#F2F2F2" font-size="13">THE MARCH</text>
<text x="280" y="118" fill="#C9C9C9" font-size="11">raymarched volume</text>
<text x="280" y="136" fill="#C9C9C9" font-size="11">density · light · HDR</text>
<text x="280" y="154" fill="#9a9a9a" font-size="11">flat view = depth zero</text>
<rect x="510" y="60" width="200" height="110" rx="14" fill="rgba(255,255,255,0.03)" stroke="rgba(255,255,255,0.28)"/>
<text x="530" y="92" fill="#F2F2F2" font-size="13">THE ENGINE</text>
<text x="530" y="118" fill="#C9C9C9" font-size="11">14 audio buses</text>
<text x="530" y="136" fill="#C9C9C9" font-size="11">new composition</text>
<text x="530" y="154" fill="#9a9a9a" font-size="11">on every play</text>
<line x1="210" y1="115" x2="252" y2="115" stroke="#C9C9C9" stroke-width="1.5"/>
<polygon points="252,115 242,110 242,120" fill="#C9C9C9"/>
<path d="M 610 170 C 610 225, 360 225, 360 178" fill="none" stroke="#CE5C69" stroke-width="1.5"/>
<polygon points="360,178 354,188 366,188" fill="#CE5C69"/>
<text x="420" y="240" fill="#CE5C69" font-size="11">snapshot() → uBusA–D · uSpectrum · uLead · uDuck</text>
</g>
</svg>
</div>
<figcaption>FIG. 1: SYSTEM OVERVIEW. THREE SYSTEMS, ONE PAGE. THE AUDIO ENGINE NEVER TOUCHES THE FIELD DIRECTLY. IT PUBLISHES MEASUREMENTS, AND THE SHADER DECIDES WHAT TO DO WITH THEM.</figcaption>
</figure>

## One simulation, two renderings

The flat liquid you see on the home page and the volume you fly through are the same field. The homepage shader is a heightfield: a tide simulation with flow, a warp, and ripples that answer the pointer. The 3D view samples that identical field with depth added. When I built comparison views to check the work, the flat side and the volume side at zero depth matched, because there is only one material being drawn two ways.

Both views share a clock and a pointer. A tap ripples in the flat view, and the same ripple is in the field when you enter it. Nothing is re-simulated for the transition, and nothing resets. That single decision, one field with two renderings, is what the rest of the system is built on.

## Raymarching a liquid that was never a mesh

Inside the volume there is no geometry to orbit. The renderer marches rays through the field and integrates density along each one. Entry starts at the flat grid resolution. As the rays lengthen, the renderer trades pixels for depth samples, up to 48 samples per ray, and at full depth it can trace up to 300,000 rays per frame before upscaling. If frames overrun and keep overrunning, it backs off. It recovers on average frame time, 60 frames of headroom, or 240 for the first retry after a downshift, so a browser whose timestamps alternate between 16 and 18 milliseconds can still climb back to full quality.

Three things keep the march affordable. Once depth starts, compatible GPUs cache the noise lattice in a 12 MiB half-float texture, with six windows following the warp's independent flow rates; outside a window the shader evaluates the noise directly, and the field never wraps or resets. Nearby rays share 32 depth slices of shadow transmission instead of each computing their own. And the shading is density-first: the warp and density are always evaluated fresh, but the shimmer detail is skipped for samples that absorb almost nothing, and the march stops once transmittance falls to 0.02, which drops at most 2 percent of the light.

> That last trade was not a guess. The alternatives, warp holds, warp interpolation, step cuts, were measured against the 48-step baseline and rejected at 4 to 13 levels of error out of 255. The density-first version measured 1.1, at 18 percent less render time on an M5 Pro. The bench decided, not the intuition.

<figure>
<div class="figbox">
<svg viewBox="0 0 720 190" role="img" aria-label="Render pipeline diagram">
<g font-family="var(--mono)">
<rect x="10" y="40" width="104" height="62" rx="12" fill="rgba(255,255,255,0.03)" stroke="rgba(255,255,255,0.28)"/>
<text x="24" y="66" fill="#F2F2F2" font-size="11">RAYS</text>
<text x="24" y="84" fill="#9a9a9a" font-size="10">≤48 samples</text>
<rect x="128" y="40" width="104" height="62" rx="12" fill="rgba(255,255,255,0.03)" stroke="rgba(255,255,255,0.28)"/>
<text x="142" y="66" fill="#F2F2F2" font-size="11">DENSITY</text>
<text x="142" y="84" fill="#9a9a9a" font-size="10">32 shadow slices</text>
<rect x="246" y="40" width="104" height="62" rx="12" fill="rgba(255,255,255,0.03)" stroke="rgba(255,255,255,0.28)"/>
<text x="260" y="66" fill="#F2F2F2" font-size="11">PACKED</text>
<text x="260" y="84" fill="#9a9a9a" font-size="10">half-float [0,1]</text>
<rect x="364" y="40" width="104" height="62" rx="12" fill="rgba(255,255,255,0.03)" stroke="rgba(255,255,255,0.28)"/>
<text x="378" y="66" fill="#F2F2F2" font-size="11">BLOOM</text>
<text x="378" y="84" fill="#9a9a9a" font-size="10">linear, &gt; 1</text>
<rect x="482" y="40" width="104" height="62" rx="12" fill="rgba(255,255,255,0.03)" stroke="rgba(255,255,255,0.28)"/>
<text x="496" y="66" fill="#F2F2F2" font-size="11">RESOLVE</text>
<text x="496" y="84" fill="#9a9a9a" font-size="10">unpack to HDR</text>
<rect x="600" y="40" width="110" height="62" rx="12" fill="rgba(255,255,255,0.03)" stroke="#CE5C69"/>
<text x="614" y="66" fill="#F2F2F2" font-size="11">ACES</text>
<text x="614" y="84" fill="#9a9a9a" font-size="10">one tone-map</text>
<g stroke="#C9C9C9" stroke-width="1.5">
<line x1="114" y1="71" x2="124" y2="71"/><line x1="232" y1="71" x2="242" y2="71"/>
<line x1="350" y1="71" x2="360" y2="71"/><line x1="468" y1="71" x2="478" y2="71"/>
<line x1="586" y1="71" x2="596" y2="71"/>
</g>
<text x="10" y="140" fill="#9a9a9a" font-size="11">No float render targets → the whole path stays packed/byte.</text>
<text x="10" y="160" fill="#9a9a9a" font-size="11">History reprojects between frames and rejects folds that changed.</text>
</g>
</svg>
</div>
<figcaption>FIG. 2: RENDER PIPELINE, ONE FRAME. THE MARCH STORES ITS SAMPLES PACKED FOR PRECISION. THE LIGHT PASSES WORK IN LINEAR VALUES ABOVE 1. THE RESOLVE UNPACKS ONCE, AND A SINGLE ACES TONE-MAP FINISHES THE FRAME.</figcaption>
</figure>

## Entering the field without leaving the page

The two-corner icon starts the morph. The hero does not request browser fullscreen. The stage expands from where it sits on the page until it fills the tab, and contracts back to the same bounds when you leave. There is no canvas swap and no second scene loading behind the first.

The subtle part is the material. Entry does not jump to a canned state. It interpolates from the field exactly as it is at the moment you click, to the state that same tide simulation will have reached by the end of entry. The liquid you were watching is the liquid you arrive inside, a few seconds of its own life later. Pressing the icon again, or Esc, eases back along the same path. Under reduced motion the resize is immediate and the field stays flat, because the morph is an offer, not a requirement.

<figure>
<div class="figbox">
<svg viewBox="0 0 720 190" role="img" aria-label="Morph states diagram">
<g font-family="var(--mono)">
<rect x="10" y="30" width="200" height="110" rx="14" fill="rgba(255,255,255,0.03)" stroke="rgba(255,255,255,0.28)"/>
<path d="M 20 105 C 60 80, 90 120, 130 95 C 160 76, 185 100, 200 92" fill="none" stroke="#C9C9C9" stroke-width="1.5"/>
<path d="M 20 118 C 60 96, 95 130, 135 108 C 165 92, 188 112, 200 104" fill="none" stroke="#9a9a9a" stroke-width="1"/>
<text x="24" y="162" fill="#F2F2F2" font-size="11">FLAT — depth 0</text>
<rect x="260" y="30" width="200" height="110" rx="14" fill="rgba(255,255,255,0.03)" stroke="rgba(255,255,255,0.28)"/>
<path d="M 275 118 C 300 60, 340 130, 375 70 C 400 30, 425 90, 445 55" fill="none" stroke="#C9C9C9" stroke-width="1.5"/>
<path d="M 275 128 C 305 84, 345 138, 380 92 C 408 56, 428 108, 445 80" fill="none" stroke="#9a9a9a" stroke-width="1"/>
<text x="274" y="162" fill="#F2F2F2" font-size="11">EXPANDING — state interpolates</text>
<rect x="510" y="30" width="200" height="110" rx="14" fill="rgba(255,255,255,0.03)" stroke="#CE5C69"/>
<path d="M 525 130 C 560 40, 600 140, 640 50 C 665 10, 685 70, 698 40" fill="none" stroke="#C9C9C9" stroke-width="1.5"/>
<circle cx="612" cy="88" r="4" fill="#CE5C69"/>
<text x="524" y="162" fill="#F2F2F2" font-size="11">VOLUME — flight, music live</text>
<line x1="212" y1="85" x2="252" y2="85" stroke="#C9C9C9" stroke-width="1.5"/>
<polygon points="252,85 242,80 242,90" fill="#C9C9C9"/>
<line x1="462" y1="85" x2="502" y2="85" stroke="#C9C9C9" stroke-width="1.5"/>
<polygon points="502,85 492,80 492,90" fill="#C9C9C9"/>
</g>
</svg>
</div>
<figcaption>FIG. 3: THE MORPH, THREE STATES. SAME CANVAS, SAME CLOCK, SAME FIELD. THE ONLY THING THAT CHANGES IS DEPTH, AND THE SIZE OF THE STAGE IT IS ALLOWED TO FILL.</figcaption>
</figure>

## Internal HDR, honestly labelled

On WebGL2 with float render targets, the bloom and light passes carry linear radiance, values above 1, instead of clamping everything into display range early. The march and the frame history keep their packed storage, half-float values in [0,1] with precision around 6e-5, because that packing is what makes the history stable. The resolve shader unpacks those samples back to linear HDR, and one ACES tone-map at exposure 1.0 finishes the frame. A probe checks whether the display path can accept a float backbuffer and outputs linear HDR when it confirms one.

I want to be precise about what this buys, because the phrase HDR invites the wrong picture. Most of the win is internal: highlight range that survives the bloom, cleaner blending in the history, crests that can glow hotter than the frame around them without clipping into a flat white. It is range the renderer gets to think in, whether or not a given screen can show all of it.

## A music engine that composes on every play

The soundtrack is the Hybrid Dance Studio engine, version 3.5, extracted into a single file with its interface removed. It is a 14-bus Web Audio engine and it synthesizes everything; there are no samples of songs and no FM synthesis. The buses are kick, snare, hats, sub, fold bass, Reese, felt keys, piano, wavetable chords, a Karplus-Strong guitar, modal arp, brass, formant lead, and soundscape.

<div class="statband">
<div class="stat"><b>14</b><span>Buses, all synthesized</span></div>
<div class="stat"><b>0</b><span>FM synths or song samples</span></div>
<div class="stat"><b>1</b><span>New composition per play</span></div>
<div class="stat"><b>12</b><span>Camelot keys, mode per song</span></div>
</div>

Every play generates a new composition. A fresh seed drives an archetype blend, a key chosen on the Camelot wheel, a mode, a tempo, swing, a sculpt, and a motif. Pressing play again does not restart the song. It writes another one. Pause stops the scheduler outright, hiding the tab pauses playback, and restarting audio on WebKit is never left hanging on a single promise; it races, retries, and restarts on the next gesture, because a play button that sometimes does nothing is a broken instrument.

> An earlier engine family, the ASTELLAR MASTER set, still lives in the repository and powers the audition studio. The hero does not use it anymore. I am noting that here because this brief is supposed to describe the system as it is, not as it was.

## The music is a control signal

Here is the part that makes the hero one system instead of two systems sharing a page. Once per frame the engine publishes a snapshot: the 14 bus meters, the ducking level, stage energy, the master spectrum bands, and RMS. The flight shader reads that snapshot as uniforms, four smoothed bus vectors, a spectrum vector, the lead's pitch and level, and the duck level.

The mapping is specific, bus by bus. The kick drives the lens pulse. Snare and hats drive the halo. Sub, fold bass, and Reese build the scatter body. Wavetable chords with the felt keys and piano lift the crests. The modal arp adds shimmer, and lead and brass pour light onto the crests. The lead does something stranger: its pitch moves the position of the crest density peak, its level narrows that peak, and the crests it claims glow hot pink. The spectrum works as its own layer on top, bass swelling density, mids adding fold detail, highs throwing sparkle, and the master RMS breathing the whole frame in and out. Guitar glints on the front sheets. Sub deepens the far field. And the sidechain duck, the pumping you hear when the kick pushes everything else down, pumps the light with it.

None of this runs in the flat view, under reduced motion, or in the standalone studies. On the page, before you enter, the liquid is only itself. The music's influence is reserved for the volume, which is one reason entering feels like a place changing rather than a filter switching on.

<figure>
<div class="figbox">
<svg viewBox="0 0 720 240" role="img" aria-label="Audio to shader bridge diagram">
<g font-family="var(--mono)">
<text x="10" y="24" fill="#9a9a9a" font-size="11">BUSES</text>
<rect x="10" y="36" width="180" height="34" rx="9" fill="rgba(255,255,255,0.03)" stroke="rgba(255,255,255,0.28)"/>
<text x="22" y="58" fill="#C9C9C9" font-size="11">kick · snare · hats</text>
<rect x="10" y="78" width="180" height="34" rx="9" fill="rgba(255,255,255,0.03)" stroke="rgba(255,255,255,0.28)"/>
<text x="22" y="100" fill="#C9C9C9" font-size="11">sub · fold · Reese</text>
<rect x="10" y="120" width="180" height="34" rx="9" fill="rgba(255,255,255,0.03)" stroke="rgba(255,255,255,0.28)"/>
<text x="22" y="142" fill="#C9C9C9" font-size="11">felt · piano · wavetable</text>
<rect x="10" y="162" width="180" height="34" rx="9" fill="rgba(255,255,255,0.03)" stroke="rgba(255,255,255,0.28)"/>
<text x="22" y="184" fill="#C9C9C9" font-size="11">arp · brass · lead · atmo</text>
<text x="270" y="24" fill="#9a9a9a" font-size="11">UNIFORMS</text>
<rect x="270" y="36" width="180" height="34" rx="9" fill="rgba(255,255,255,0.03)" stroke="#CE5C69"/>
<text x="282" y="58" fill="#F2F2F2" font-size="11">uBusA – uBusD</text>
<rect x="270" y="78" width="180" height="34" rx="9" fill="rgba(255,255,255,0.03)" stroke="#CE5C69"/>
<text x="282" y="100" fill="#F2F2F2" font-size="11">uSpectrum</text>
<rect x="270" y="120" width="180" height="34" rx="9" fill="rgba(255,255,255,0.03)" stroke="#CE5C69"/>
<text x="282" y="142" fill="#F2F2F2" font-size="11">uLead (pitch, level)</text>
<rect x="270" y="162" width="180" height="34" rx="9" fill="rgba(255,255,255,0.03)" stroke="#CE5C69"/>
<text x="282" y="184" fill="#F2F2F2" font-size="11">uDuck</text>
<text x="530" y="24" fill="#9a9a9a" font-size="11">IN THE FIELD</text>
<text x="530" y="58" fill="#C9C9C9" font-size="11">lens pulse · halo</text>
<text x="530" y="100" fill="#C9C9C9" font-size="11">scatter body · depth</text>
<text x="530" y="142" fill="#C9C9C9" font-size="11">crest lift · shimmer</text>
<text x="530" y="184" fill="#C9C9C9" font-size="11">crest light · light pumping</text>
<g stroke="#C9C9C9" stroke-width="1.5">
<line x1="192" y1="53" x2="262" y2="53"/><line x1="192" y1="95" x2="262" y2="95"/>
<line x1="192" y1="137" x2="262" y2="137"/><line x1="192" y1="179" x2="262" y2="179"/>
<line x1="452" y1="53" x2="522" y2="53"/><line x1="452" y1="95" x2="522" y2="95"/>
<line x1="452" y1="137" x2="522" y2="137"/><line x1="452" y1="179" x2="522" y2="179"/>
</g>
<text x="10" y="228" fill="#9a9a9a" font-size="11">Legacy uMusic (pulse / glow / swell) derives from kick, snare+hats, atmo/energy.</text>
</g>
</svg>
</div>
<figcaption>FIG. 4: THE BRIDGE, BUSES TO UNIFORMS TO LIGHT. FOURTEEN BUSES IN, A HANDFUL OF VECTORS OUT. THE SHADER NEVER HEARS THE MUSIC. IT READS MEASUREMENTS OF THE MUSIC, ONCE A FRAME, AND THE FIELD ANSWERS.</figcaption>
</figure>

## What runs when none of this can

The home page does not depend on the bundle. The site generator emits the original WebGL1 hero inline, the same shader and simulation the volume build reads as its source, and if WebGL2 or the bundle is unavailable, that engine simply runs, without the expansion controls. The volume is an enhancement layered on a page that already works, which is the only order I trust: the impressive version is allowed to fail, and something honest is standing behind it.

The proof is a test suite, not a feeling. The build is checked against the WebGL1 fallback for pointer input, ripple decay, the morph states, and the flat view. It runs a long traversal, checks entry edge contrast, camera motion while the liquid is held, quality recovery after overload, byte-exact returns, and the reduced-motion guard. The music checks cover automatic start, delayed audio output, the offbeat response, release on stop, variation across seeds, and a stereo offline render of the hook with and without its lead. When a number in this brief sounds large, it is because a bench or a test put it there.

The home page was supposed to be an introduction, the small thing before the work. I keep building it like it is the work, and I have stopped being sure it is not.
