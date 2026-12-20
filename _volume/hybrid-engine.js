// Hybrid Dance Studio v3.5 engine core, extracted from
// "Original Hybrid Dance Studio v3.5.html" (UI removed). A 14-bus, non-FM
// Web Audio engine: every play() generates a fresh seed and parameter set
// (archetype weights, key, mode, tempo, swing, sculpt, motif), so each
// start is a new composition. Bus meters feed snapshot() for the visualizer.
//
// Do not edit by hand: regenerate with extract-hybrid.mjs.

export function createHybridEngine(onError = err => console.error(err)) {


    /* =========================================================================
     * 1. ARCHETYPES, KEYS, SCALES, PROGRESSION POOLS & MACRO STATES
     * ========================================================================= */
    const ARCHS = [
      { id: "euphoric_anthem", name: "Euphoric Anthem", color: "#22d3ee", cls: "anthem" },
      { id: "organic_groove",  name: "Organic Groove",  color: "#f59e0b", cls: "organic" },
      { id: "analog_drive",    name: "Analog Drive",    color: "#f97316", cls: "drive" },
      { id: "sparse_shadow",   name: "Sparse Shadow",   color: "#8b5cf6", cls: "shadow" },
      { id: "dark_cyberpunk",  name: "Dark Cyberpunk",  color: "#f43f5e", cls: "cyber" }
    ];
    const ARCH_IDS = ARCHS.map(a => a.id);
    const NOTE_NAMES = ["C","C#","D","Eb","E","F","F#","G","Ab","A","Bb","B"];
    const PPQ = 480;

    const CAMELOT = {
      "1A":[8,"min"],"1B":[11,"maj"],"2A":[3,"min"],"2B":[6,"maj"],"3A":[10,"min"],"3B":[1,"maj"],
      "4A":[5,"min"],"4B":[8,"maj"],"5A":[0,"min"],"5B":[3,"maj"],"6A":[7,"min"],"6B":[10,"maj"],
      "7A":[2,"min"],"7B":[5,"maj"],"8A":[9,"min"],"8B":[0,"maj"],"9A":[4,"min"],"9B":[7,"maj"],
      "10A":[11,"min"],"10B":[2,"maj"],"11A":[6,"min"],"11B":[9,"maj"],"12A":[1,"min"],"12B":[4,"maj"]
    };

    const SCALES = {
      maj:      { label: "Major",          iv: [0,2,4,5,7,9,11], fam: "maj" },
      min:      { label: "Natural Minor",  iv: [0,2,3,5,7,8,10], fam: "min" },
      phrygian: { label: "Phrygian",       iv: [0,1,3,5,7,8,10], fam: "min" },
      harm_min: { label: "Harmonic Minor", iv: [0,2,3,5,7,8,11], fam: "min" }
    };

    const POOLS = {
      anthem_major:      [["maj",["IV","I","vi","V"]],["maj",["I","V","vi","IV"]],["maj",["IV","V","I","vi"]],["maj",["I","ii","IV","V"]]],
      driving_minor:     [["min",["i","III","VII","VI"]],["min",["i","VI","III","VII"]],["min",["i","iv","v","III"]]],
      asymmetric_tension:[["maj",["IV","vi","I","I"]],["min",["i","VI","iv","iv"]]],
      dark_cyberpunk:    [["phrygian",["i","bII","i","bVII"]],["min",["i","bVI","bVII","i"]],["harm_min",["i","iv","bII","V"]]]
    };

    const STAGES = [
      { id:"intro",       state:"intro",       label:"Intro",       bars:16, e0:0.16, e1:0.34, bpc:8, voicing:"extended" },
      { id:"verse",       state:"verse",       label:"Verse",       bars:16, e0:0.35, e1:0.55, bpc:4, voicing:"extended" },
      { id:"build_1",     state:"build",       label:"Build 1",     bars:16, e0:0.56, e1:0.90, bpc:4, voicing:"open_triad" },
      { id:"drop",        state:"drop",        label:"Drop 1",      bars:16, e0:0.92, e1:0.86, bpc:4, voicing:"open_triad" },
      { id:"breakdown",   state:"breakdown",   label:"Breakdown",   bars:16, e0:0.28, e1:0.48, bpc:8, voicing:"extended" },
      { id:"build_2",     state:"build",       label:"Build 2",     bars:16, e0:0.58, e1:0.96, bpc:4, voicing:"open_triad" },
      { id:"drop_climax", state:"drop_climax", label:"Drop Climax", bars:16, e0:0.96, e1:1.00, bpc:4, voicing:"open_triad" },
      { id:"pivot_out",   state:"pivot_out",   label:"Pivot Out",   bars:8,  e0:0.45, e1:0.15, bpc:16,voicing:"extended" }
    ];

    const BUSES = [
      { id:"kick",       name:"Kick",        sub:"Mono Body+Click",  vol:0.88 },
      { id:"snare",      name:"Clap/Snare",  sub:"4-Burst+Membrane", vol:0.78 },
      { id:"hats",       name:"Hats/Foley",  sub:"Metal+Wood Rim",   vol:0.62 },
      { id:"sub",        name:"Sub Bass",    sub:"Mono Sine+Tri",    vol:0.84 },
      { id:"mid_bass",   name:"Fold Bass",   sub:"Wavefold+24dB LP", vol:0.70 },
      { id:"reese",      name:"Reese Growl", sub:"Notch+Throat BP",  vol:0.72 },
      { id:"felt_keys",  name:"Felt-Reed",   sub:"No-FM Reed+Thump", vol:0.74 },
      { id:"piano",      name:"Piano Stabs", sub:"Unison+Hammer",    vol:0.72 },
      { id:"wt_chords",  name:"WT Chords",   sub:"3-Table Morph",    vol:0.64 },
      { id:"guitar",     name:"KS Guitar",   sub:"Karplus-Strong",   vol:0.58 },
      { id:"modal_arp",  name:"Modal Arp",   sub:"4-BP Resonator",   vol:0.62 },
      { id:"brass",      name:"Reed/Brass",  sub:"Breath+Vibrato",   vol:0.62 },
      { id:"lead",       name:"Formant Lead",sub:"Fold+3-Vowel Air", vol:0.74 },
      { id:"atmo",       name:"Soundscape",  sub:"Drone+Rain+Dust",  vol:0.66 }
    ];

    /* =========================================================================
     * 2. DETERMINISTIC PRNG, MATH & HARMONY HELPERS
     * ========================================================================= */
    function mulberry32(a) {
      return () => {
        a |= 0; a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }
    const m2f = m => 440 * Math.pow(2, (m - 69) / 12);
    const hexA = (hex, a) => {
      const n = parseInt(hex.slice(1), 16);
      return `rgba(${(n>>16)&255},${(n>>8)&255},${n&255},${a})`;
    };

    function normW(w) {
      const o = {}; let s = 0;
      for (const id of ARCH_IDS) { o[id] = Math.max(0, Number(w[id]) || 0); s += o[id]; }
      if (s <= 0) ARCH_IDS.forEach(id => o[id] = 0.2);
      else ARCH_IDS.forEach(id => o[id] /= s);
      return o;
    }

    function divergeW(baseW, div, mode) {
      const b = normW(baseW), d = Math.max(0, Math.min(0.85, div));
      let c = {};
      if (mode === "cyclic_shift") {
        ARCH_IDS.forEach((id, i) => c[id] = b[ARCH_IDS[(i - 1 + ARCH_IDS.length) % ARCH_IDS.length]]);
      } else if (mode === "complement") {
        ARCH_IDS.forEach(id => c[id] = 1 - b[id]); c = normW(c);
      } else {
        const sw = { euphoric_anthem:"dark_cyberpunk", dark_cyberpunk:"euphoric_anthem", organic_groove:"analog_drive", analog_drive:"organic_groove", sparse_shadow:"euphoric_anthem" };
        ARCH_IDS.forEach(id => c[id] = b[sw[id]]);
      }
      const t = {}; ARCH_IDS.forEach(id => t[id] = (1 - d) * b[id] + d * c[id]);
      return { h: b, t: normW(t) };
    }

    function domArch(w) {
      let best = ARCHS[0], bv = -1;
      for (const a of ARCHS) if (w[a.id] > bv) { bv = w[a.id]; best = a; }
      return best;
    }

    function adjCamelot(code) {
      const n = parseInt(code.slice(0,-1), 10), l = code.slice(-1), fl = l === "B" ? "A" : "B";
      return [`${((n-2+12)%12)+1}${l}`, `${(n%12)+1}${l}`, `${n}${fl}`];
    }

    function pivotInfo(src, dst) {
      const [sp, sm] = CAMELOT[src], [dp, dm] = CAMELOT[dst];
      const mapOf = (t, m) => {
        const iv = m === "maj" ? SCALES.maj.iv : SCALES.min.iv, mp = new Map();
        for (let d = 0; d < 7; d++) {
          const r = (t + iv[d]) % 12, th = (t + iv[(d+2)%7]) % 12, fi = (t + iv[(d+4)%7]) % 12;
          const i3 = (th - r + 12) % 12, i5 = (fi - r + 12) % 12;
          if (i3 === 4 && i5 === 7) mp.set(`${r}:maj`, d);
          else if (i3 === 3 && i5 === 7) mp.set(`${r}:min`, d);
        }
        return mp;
      };
      const sM = mapOf(sp, sm), dM = mapOf(dp, dm);
      const rM = ["I","II","III","IV","V","VI","VII"], rm = ["i","ii","iii","iv","v","vi","vii"];
      for (const [k, sd] of sM.entries()) {
        if (dM.has(k)) {
          const [rn, q] = k.split(":"), r = +rn;
          return { rootPc: r, quality: q, label: `${NOTE_NAMES[r]} ${q==="maj"?"Maj":"Min"}`, desc: `${(q==="maj"?rM:rm)[sd]}→${(q==="maj"?rM:rm)[dM.get(k)]}` };
        }
      }
      return { rootPc: sp, quality: sm, label: `${NOTE_NAMES[sp]} ${sm==="maj"?"Maj":"Min"}`, desc: "direct" };
    }

    function parseTok(tok, tonic, mode, dur = 4) {
      const iv = SCALES[mode].iv;
      let flat = false, c = tok;
      if (c.startsWith("b")) { flat = true; c = c.slice(1); }
      const deg = { i:0, ii:1, iii:2, iv:3, v:4, vi:5, vii:6 }[c.toLowerCase()] ?? 0;
      const rootPc = (tonic + (flat ? [0,1,3,5,6,8,10][deg] : iv[deg])) % 12;
      return { rootPc, quality: c[0] === c[0].toUpperCase() ? "maj" : "min", label: tok, durationBeats: dur, mut: null };
    }

    function buildPcs(sp, voicing, cyberW, rng) {
      const r = sp.rootPc;
      if (sp.quality === "dom7") return [r, (r+4)%12, (r+7)%12, (r+10)%12];
      const pcs = [r, (r+(sp.quality==="maj"?4:3))%12, (r+7)%12];
      if (voicing === "extended") {
        if (cyberW > 0.32 && rng() < 0.45) pcs.push((r + (rng()<0.5?1:2)) % 12);
        else pcs.push((r + (sp.quality==="maj" ? [2,9,11][Math.floor(rng()*3)] : [2,10][Math.floor(rng()*2)])) % 12);
      }
      return pcs;
    }

    function solveVL(prev, pcs, low = 48, high = 79) {
      const pools = pcs.map(pc => { const a=[]; for (let n=low;n<=high;n++) if(n%12===pc) a.push(n); return a; });
      let best = null, bc = Infinity; const mid = (low + high) / 2;
      const dfs = (i, cur) => {
        if (i === pools.length) {
          const o = [...cur].sort((a,b)=>a-b);
          let c = (o[o.length-1]-o[0])*0.14;
          for (let j=0;j<o.length-1;j++) if (o[j+1]-o[j]<=1 && o[j]<60) c += 5;
          if (prev && prev.length) {
            let mv=0; for (const x of o) { let md=99; for (const p of prev) md=Math.min(md,Math.abs(x-p)); mv+=md; }
            c += mv/o.length;
          } else {
            let mv=0; for (const x of o) mv+=Math.abs(x-mid); c += mv/o.length;
          }
          if (c < bc) { bc = c; best = o; }
          return;
        }
        for (const n of pools[i]) if (!cur.includes(n)) { cur.push(n); dfs(i+1,cur); cur.pop(); }
      };
      dfs(0, []);
      return best || pcs.map(pc => low + ((pc - low + 12) % 12));
    }

    /* =========================================================================
     * 3. STATE
     * ========================================================================= */
    const state = {
      playing: false,
      seed: 3501,
      seedLocked: false,
      autoNorm: true,
      rng: mulberry32(3501),
      bpm: 118,
      swing: 53.0,
      masterVol: 0.82,

      stageIdx: 0,
      queuedStage: null,
      bar: 0, beat: 0, step: 0, pass: 0,
      energy: 0.22, hpfHz: 20, inHole: false,

      weights: { euphoric_anthem:0.30, organic_groove:0.20, analog_drive:0.22, sparse_shadow:0.12, dark_cyberpunk:0.16 },
      div: 0.35, divMode: "cyclic_shift",

      key: "7B", nextKey: "8B", queuedKey: null, mode: "maj",
      poolName: "anthem_major",
      loop: [], chordIdx: 0, beatAcc: 0,
      prevV: null, activeV: [53,57,60,65], subNote: 29,
      activeMut: "",
      motif: [0, 3, 6, 8, 12],

      sculpt: { wt: 0.38, fold: 0.42, vowel: 0.35, resBow: 0.30, tape: 0.35, atmo: 0.62, sc: 0.68 },

      busVol:{}, busMute:{}, busSolo:{}, busMeter:{}, busDuck:{},
      pivot: pivotInfo("7B", "8B")
    };
    BUSES.forEach(b => { state.busVol[b.id]=b.vol; state.busMute[b.id]=false; state.busSolo[b.id]=false; state.busMeter[b.id]=0; state.busDuck[b.id]=0; });

    /* =========================================================================
     * 4. NON-FM 14-BUS WEB AUDIO DSP ENGINE
     * ========================================================================= */
    let ctx = null, sched = null, nextT = 0;
    let antiClick, buildHpf, masterSat, masterGain, anaFft, anaScope;
    let plateIn, plateWet, hallIn, hallWet, hallDuck, chorusIn, chorusWet;
    let bbdL, bbdR, bbdFbL, bbdFbR, bbdLfoG;
    let droneOscs = [], rainG, dustG, cyberHumG;
    const busIn = {}, busDuckN = {}, busFader = {};
    const waves = {}, ksCache = new Map();
    let whiteBuf, pinkBuf, dustBuf;

    function buildBandLimitedWaves(ac) {
      const mk = (n, fn) => {
        const re = new Float32Array(n), im = new Float32Array(n);
        for (let i = 1; i < n; i++) {
          // Lanczos / raised-cosine rolloff for zero harsh aliasing
          const win = 0.5 * (1 + Math.cos(Math.PI * i / n));
          im[i] = fn(i) * win;
        }
        return ac.createPeriodicWave(re, im, { disableNormalization: false });
      };
      waves.saw = mk(28, i => -(2 / (i * Math.PI)));
      waves.pulse = mk(24, i => (2 / (i * Math.PI)) * Math.sin(i * Math.PI * 0.34));
      waves.vocal = mk(24, i => Math.exp(-Math.pow((i - 4) / 3.5, 2)) + 0.5 * Math.exp(-Math.pow((i - 9) / 4.2, 2)) + 0.2 / i);
      waves.glass = mk(20, i => (i === 1 ? 1 : (i % 2 === 0 ? 0.38 / i : 0.2 / Math.pow(i, 1.3))));
      waves.reed = mk(18, i => (i === 1 ? 1.0 : (i === 2 ? 0.32 : (i === 3 ? 0.42 : 0.14 / i))));
      waves.brass = mk(22, i => (i === 1 ? 0.9 : Math.pow(i, -0.72) * Math.exp(-i / 9)));
      waves.piano = mk(24, i => (i === 1 ? 1.0 : Math.pow(i, -0.95) * Math.exp(-i / 11)));
    }

    function wavefoldCurve(drive = 1.6) {
      const n = 512, c = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const x = (i * 2) / n - 1;
        c[i] = 0.65 * Math.sin(drive * x) + 0.35 * Math.tanh(drive * x);
      }
      return c;
    }
    function tanhCurve(drive = 1.5) {
      const n = 512, c = new Float32Array(n);
      for (let i = 0; i < n; i++) { const x = (i * 2) / n - 1; c[i] = Math.tanh(x * drive) / Math.tanh(drive); }
      return c;
    }

    function buildBuffers(ac) {
      const sr = ac.sampleRate;
      whiteBuf = ac.createBuffer(1, sr * 2, sr);
      const wd = whiteBuf.getChannelData(0); for (let i=0;i<wd.length;i++) wd[i] = Math.random()*2-1;

      pinkBuf = ac.createBuffer(2, sr * 4, sr);
      for (let ch=0;ch<2;ch++) {
        const pd = pinkBuf.getChannelData(ch); let b0=0,b1=0,b2=0,b3=0,b4=0,b5=0,b6=0;
        for (let i=0;i<pd.length;i++) {
          const w=Math.random()*2-1;
          b0=0.99886*b0+w*0.0555179; b1=0.99332*b1+w*0.0750759; b2=0.969*b2+w*0.153852;
          b3=0.8665*b3+w*0.3104856; b4=0.55*b4+w*0.5329522; b5=-0.7616*b5-w*0.016898;
          pd[i]=(b0+b1+b2+b3+b4+b5+b6+w*0.5362)*0.06; b6=w*0.115926;
        }
      }

      dustBuf = ac.createBuffer(2, sr * 4, sr);
      for (let ch=0;ch<2;ch++) {
        const d = dustBuf.getChannelData(ch);
        for (let i=0;i<d.length;i++) d[i] = Math.random() < 0.00038 ? (Math.random()*2-1)*0.28 : 0;
      }
    }

    function makeIR(ac, sec, decay, early) {
      const sr = ac.sampleRate, len = Math.floor(sr * sec), buf = ac.createBuffer(2, len, sr);
      for (let ch=0;ch<2;ch++) {
        const d = buf.getChannelData(ch); let lp = 0;
        for (let i=0;i<len;i++) {
          const t = i / len;
          lp = lp * (0.3 + t * 0.5) + (Math.random()*2-1) * (0.7 - t * 0.5);
          d[i] = lp * Math.pow(1 - t, decay) * 0.55;
        }
        for (let k=0;k<early;k++) {
          const idx = Math.min(len-1, Math.floor((0.014 + Math.random()*0.045)*sr));
          d[idx] += (Math.random()*0.3 + 0.16) * (k%2 ? -1 : 1);
        }
      }
      return buf;
    }

    function getKS(ac, m) {
      if (ksCache.has(m)) return ksCache.get(m);
      const sr = ac.sampleRate, len = Math.floor(sr * 0.55), buf = ac.createBuffer(1, len, sr), out = buf.getChannelData(0);
      const p = Math.max(2, Math.round(sr / m2f(m))), ring = new Float32Array(p);
      let lp = 0;
      for (let i=0;i<p;i++) { lp = lp*0.52 + (Math.random()*2-1)*0.48; ring[i] = lp * Math.sin(Math.PI*i/p); }
      let idx = 0;
      for (let i=0;i<len;i++) { const c = ring[idx], n = ring[(idx+1)%p]; out[i] = c; ring[idx] = (c+n)*0.493; idx = (idx+1)%p; }
      ksCache.set(m, buf); return buf;
    }

    function initAudio() {
      if (ctx) return;
      const AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC();
      buildBandLimitedWaves(ctx);
      buildBuffers(ctx);

      antiClick = ctx.createGain(); antiClick.gain.value = 1;
      buildHpf = ctx.createBiquadFilter(); buildHpf.type = "highpass"; buildHpf.frequency.value = 20;
      const eqLo = ctx.createBiquadFilter(); eqLo.type = "lowshelf"; eqLo.frequency.value = 70; eqLo.gain.value = 1.5;
      const eqDip = ctx.createBiquadFilter(); eqDip.type = "peaking"; eqDip.frequency.value = 3200; eqDip.Q.value = 1.2; eqDip.gain.value = -1.5;
      const eqAir = ctx.createBiquadFilter(); eqAir.type = "highshelf"; eqAir.frequency.value = 10500; eqAir.gain.value = 1.5;
      masterSat = ctx.createWaveShaper(); masterSat.curve = tanhCurve(1.4); masterSat.oversample = "2x";
      const opto = ctx.createDynamicsCompressor(); opto.threshold.value = -13; opto.ratio.value = 3.0; opto.attack.value = 0.012; opto.release.value = 0.16;
      const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -1.8; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.05;
      masterGain = ctx.createGain(); masterGain.gain.value = state.masterVol;

      anaFft = ctx.createAnalyser(); anaFft.fftSize = 1024; anaFft.smoothingTimeConstant = 0.82;
      anaScope = ctx.createAnalyser(); anaScope.fftSize = 512;

      antiClick.connect(buildHpf); buildHpf.connect(eqLo); eqLo.connect(eqDip); eqDip.connect(eqAir);
      eqAir.connect(masterSat); masterSat.connect(opto); opto.connect(lim); lim.connect(masterGain);
      masterGain.connect(anaFft); masterGain.connect(anaScope); anaFft.connect(ctx.destination);

      // Wooden Glue Plate & Cinematic Hall Reverbs
      plateIn = ctx.createGain();
      const pConv = ctx.createConvolver(); pConv.buffer = makeIR(ctx, 1.15, 2.5, 14);
      const pLp = ctx.createBiquadFilter(); pLp.type = "lowpass"; pLp.frequency.value = 5500;
      plateWet = ctx.createGain(); plateWet.gain.value = 0.34;
      plateIn.connect(pConv); pConv.connect(pLp); pLp.connect(plateWet); plateWet.connect(antiClick);

      hallIn = ctx.createGain();
      const hConv = ctx.createConvolver(); hConv.buffer = makeIR(ctx, 5.1, 2.0, 20);
      const hHp = ctx.createBiquadFilter(); hHp.type = "highpass"; hHp.frequency.value = 420;
      hallDuck = ctx.createGain(); hallDuck.gain.value = 1;
      hallWet = ctx.createGain(); hallWet.gain.value = 0.42;
      hallIn.connect(hConv); hConv.connect(hHp); hHp.connect(hallDuck); hallDuck.connect(hallWet); hallWet.connect(antiClick);

      // Stereo Ensemble Chorus (11ms / 19ms quadrature LFO)
      chorusIn = ctx.createGain(); chorusWet = ctx.createGain(); chorusWet.gain.value = 0.30;
      [[-0.78, 0.011, 0.31], [0.78, 0.019, 0.25]].forEach(([pan, dt, rt]) => {
        const d = ctx.createDelay(0.06); d.delayTime.value = dt;
        const l = ctx.createOscillator(); l.frequency.value = rt;
        const lg = ctx.createGain(); lg.gain.value = 0.0035;
        const p = ctx.createStereoPanner(); p.pan.value = pan;
        l.connect(lg); lg.connect(d.delayTime); l.start();
        chorusIn.connect(d); d.connect(p); p.connect(chorusWet);
      });
      chorusWet.connect(antiClick);

      // Analog BBD Dotted-8th Ping-Pong Delay with Tape Wow/Flutter
      bbdL = ctx.createDelay(1.5); bbdR = ctx.createDelay(1.5);
      bbdFbL = ctx.createGain(); bbdFbL.gain.value = 0.36;
      bbdFbR = ctx.createGain(); bbdFbR.gain.value = 0.36;
      const bHp = ctx.createBiquadFilter(); bHp.type = "highpass"; bHp.frequency.value = 280;
      const bLp = ctx.createBiquadFilter(); bLp.type = "lowpass"; bLp.frequency.value = 2800;
      const bWet = ctx.createGain(); bWet.gain.value = 0.32;
      const pL = ctx.createStereoPanner(); pL.pan.value = -0.68;
      const pR = ctx.createStereoPanner(); pR.pan.value = 0.68;
      const wow = ctx.createOscillator(); wow.frequency.value = 0.35;
      bbdLfoG = ctx.createGain(); bbdLfoG.gain.value = 0.0022 * state.sculpt.tape;
      wow.connect(bbdLfoG); bbdLfoG.connect(bbdL.delayTime); bbdLfoG.connect(bbdR.delayTime); wow.start();

      bbdL.connect(pL); pL.connect(bHp); bbdR.connect(pR); pR.connect(bHp);
      bHp.connect(bLp); bLp.connect(bWet); bWet.connect(antiClick);
      bbdL.connect(bbdFbL); bbdFbL.connect(bbdR); bbdR.connect(bbdFbR); bbdFbR.connect(bbdL);
      updateDelay();

      BUSES.forEach(b => {
        const i = ctx.createGain(), d = ctx.createGain(), f = ctx.createGain();
        f.gain.value = b.vol; i.connect(d); d.connect(f); f.connect(antiClick);
        busIn[b.id] = i; busDuckN[b.id] = d; busFader[b.id] = f;
      });

      startSoundscape();
      applyMuteSolo();
    }

    function updateDelay() {
      if (!ctx || !bbdL) return;
      const d8 = (60 / state.bpm) * 0.75;
      bbdL.delayTime.setTargetAtTime(d8, ctx.currentTime, 0.06);
      bbdR.delayTime.setTargetAtTime(d8, ctx.currentTime, 0.06);
    }

    function startSoundscape() {
      // 4 Tuned Harmonic Bowed Drone voices
      [0, 7, 14, 19].forEach((semi, idx) => {
        const o = ctx.createOscillator(); o.setPeriodicWave(waves.glass);
        const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = 2.6; bp.frequency.value = 320 + idx * 140;
        const g = ctx.createGain(); g.gain.value = 0.022;
        const p = ctx.createStereoPanner(); p.pan.value = (idx - 1.5) * 0.45;
        o.connect(bp); bp.connect(g); g.connect(p); p.connect(busIn.atmo); o.start();
        droneOscs.push({ o, semi });
      });

      // Decorrelated pink-noise air/rain bed
      rainG = ctx.createGain(); rainG.gain.value = 0.08;
      const rSrc = ctx.createBufferSource(); rSrc.buffer = pinkBuf; rSrc.loop = true;
      const bp1 = ctx.createBiquadFilter(); bp1.type = "bandpass"; bp1.frequency.value = 320; bp1.Q.value = 1.0;
      const bp2 = ctx.createBiquadFilter(); bp2.type = "bandpass"; bp2.frequency.value = 1900; bp2.Q.value = 0.9;
      rSrc.connect(bp1); rSrc.connect(bp2); bp1.connect(rainG); bp2.connect(rainG); rainG.connect(busIn.atmo); rSrc.start();

      // Organic tape/vinyl micro-dust
      dustG = ctx.createGain(); dustG.gain.value = 0.14 * state.sculpt.tape;
      const dSrc = ctx.createBufferSource(); dSrc.buffer = dustBuf; dSrc.loop = true;
      const dHp = ctx.createBiquadFilter(); dHp.type = "highpass"; dHp.frequency.value = 2400;
      dSrc.connect(dHp); dHp.connect(dustG); dustG.connect(busIn.atmo); dSrc.start();

      // Subtle cyberpunk sub-hum
      cyberHumG = ctx.createGain(); cyberHumG.gain.value = 0.02;
      const chO = ctx.createOscillator(); chO.type = "triangle"; chO.frequency.value = 55;
      const chLp = ctx.createBiquadFilter(); chLp.type = "lowpass"; chLp.frequency.value = 110;
      chO.connect(chLp); chLp.connect(cyberHumG); cyberHumG.connect(busIn.atmo); chO.start();

      updateSoundscape();
    }

    function updateSoundscape() {
      if (!ctx || !droneOscs.length) return;
      const [pc] = CAMELOT[state.key], t = ctx.currentTime;
      const cy = state.weights.dark_cyberpunk;
      droneOscs.forEach(({ o, semi }, i) => {
        const s = (i === 3 && cy > 0.3) ? 8 : semi; // b6 tension when dark_cyberpunk is strong
        o.frequency.setTargetAtTime(m2f(48 + pc + s), t, 0.55);
      });
      rainG.gain.setTargetAtTime((0.04 + state.sculpt.atmo * 0.16), t, 0.25);
      dustG.gain.setTargetAtTime(state.sculpt.tape * 0.24, t, 0.2);
      cyberHumG.gain.setTargetAtTime(state.sculpt.atmo * cy * 0.14, t, 0.3);
      if (bbdLfoG) bbdLfoG.gain.setTargetAtTime(0.0025 * state.sculpt.tape, t, 0.2);
    }

    function applyMuteSolo() {
      if (!ctx) return;
      const any = BUSES.some(b => state.busSolo[b.id]);
      BUSES.forEach(b => {
        const on = any ? state.busSolo[b.id] : !state.busMute[b.id];
        busFader[b.id].gain.setTargetAtTime(on ? state.busVol[b.id] : 0.0001, ctx.currentTime, 0.02);
      });
    }

    const bump = (id, v) => { state.busMeter[id] = Math.min(1, Math.max(state.busMeter[id] || 0, v)); };

    function sidechain(t, e) {
      const depth = state.sculpt.sc * (0.45 + 0.55 * e);
      const rec = (60 / state.bpm) * 0.55;
      const map = { sub:0.16, mid_bass:0.26, reese:0.32, wt_chords:0.28, brass:0.46, felt_keys:0.62, lead:0.78 };
      for (const [id, minG] of Object.entries(map)) {
        const n = busDuckN[id]; if (!n) continue;
        const tgt = Math.max(0.08, 1 - (1 - minG) * depth);
        n.gain.cancelScheduledValues(t); n.gain.setValueAtTime(1, t);
        n.gain.linearRampToValueAtTime(tgt, t + 0.008); n.gain.exponentialRampToValueAtTime(1, t + rec);
        state.busDuck[id] = 1;
      }
      if (hallDuck) {
        hallDuck.gain.cancelScheduledValues(t); hallDuck.gain.setValueAtTime(1, t);
        hallDuck.gain.linearRampToValueAtTime(0.45, t + 0.01); hallDuck.gain.exponentialRampToValueAtTime(1, t + rec);
      }
    }

    /* --- 14 BESPOKE NON-FM VOICES --- */
    function trigKick(t, e) {
      const o = ctx.createOscillator(); o.type = "sine";
      o.frequency.setValueAtTime(155, t); o.frequency.exponentialRampToValueAtTime(52, t + 0.055);
      const sh = ctx.createWaveShaper(); sh.curve = tanhCurve(1.4 + state.sculpt.fold * 1.4);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.92, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      o.connect(sh); sh.connect(g); g.connect(busIn.kick); o.start(t); o.stop(t + 0.24);
      const c = ctx.createBufferSource(); c.buffer = whiteBuf;
      const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 1800; bp.Q.value = 1.6;
      const cg = ctx.createGain(); cg.gain.setValueAtTime(0.16, t); cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.006);
      c.connect(bp); bp.connect(cg); cg.connect(busIn.kick); c.start(t); c.stop(t + 0.012);
      sidechain(t, e); bump("kick", 0.96);
    }

    function trigSnare(t, vel) {
      [0, 0.008, 0.016, 0.023].forEach((off, i) => {
        const s = ctx.createBufferSource(); s.buffer = whiteBuf;
        const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 1400 + i * 320; bp.Q.value = 1.1;
        const p = ctx.createStereoPanner(); p.pan.value = (i - 1.5) * 0.2;
        const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t+off);
        g.gain.linearRampToValueAtTime((i===3?0.22:0.13)*vel, t+off+0.002);
        g.gain.exponentialRampToValueAtTime(0.0001, t+off+(i===3?0.16:0.02));
        s.connect(bp); bp.connect(g); g.connect(p); p.connect(busIn.snare);
        if (i === 3) p.connect(plateIn);
        s.start(t+off); s.stop(t+off+0.18);
      });
      const b = ctx.createOscillator(); b.type = "sine";
      b.frequency.setValueAtTime(190, t); b.frequency.exponentialRampToValueAtTime(125, t + 0.065);
      const bg = ctx.createGain(); bg.gain.setValueAtTime(0.2*vel, t); bg.gain.exponentialRampToValueAtTime(0.0001, t+0.085);
      b.connect(bg); bg.connect(busIn.snare); b.start(t); b.stop(t+0.095);
      bump("snare", 0.72 * vel);
    }

    function trigHat(t, open, vel, foley = false) {
      const dur = open ? 0.22 : (foley ? 0.032 : 0.048);
      const s = ctx.createBufferSource(); s.buffer = whiteBuf;
      const f = ctx.createBiquadFilter(); f.type = foley ? "bandpass" : "highpass";
      f.frequency.value = foley ? (750 + Math.random()*1650) : (open ? 6800 : 8600);
      if (foley) f.Q.value = 6.5;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime((foley?0.14:0.085)*vel, t+0.002); g.gain.exponentialRampToValueAtTime(0.0001, t+dur);
      s.connect(f); f.connect(g); g.connect(busIn.hats); s.start(t); s.stop(t+dur+0.01);
      bump("hats", 0.48 * vel);
    }

    function trigSub(t, m, dur, e) {
      const f = m2f(m);
      const s = ctx.createOscillator(); s.type = "sine";
      s.frequency.setValueAtTime(f * 1.35, t); s.frequency.exponentialRampToValueAtTime(f, t + 0.014);
      const tr = ctx.createOscillator(); tr.type = "triangle"; tr.frequency.value = f;
      const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 110;
      const tg = ctx.createGain(); tg.gain.value = 0.22;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.36 + 0.1*e, t+0.006); g.gain.exponentialRampToValueAtTime(0.0001, t+dur);
      s.connect(g); tr.connect(tg); tg.connect(lp); lp.connect(g); g.connect(busIn.sub);
      s.start(t); tr.start(t); s.stop(t+dur+0.02); tr.stop(t+dur+0.02);
      bump("sub", 0.72);
    }

    function trigMidBass(t, m, dur, e) {
      const f = m2f(m + 12);
      const o1 = ctx.createOscillator(); o1.setPeriodicWave(waves.saw); o1.frequency.value = f; o1.detune.value = -4;
      const o2 = ctx.createOscillator(); o2.setPeriodicWave(waves.pulse); o2.frequency.value = f * 0.5;
      const fold = ctx.createWaveShaper(); fold.curve = wavefoldCurve(1.2 + state.sculpt.fold * 2.8);
      // Cascaded 2x12dB ladder lowpass
      const lp1 = ctx.createBiquadFilter(); lp1.type = "lowpass"; lp1.Q.value = 2.1;
      const lp2 = ctx.createBiquadFilter(); lp2.type = "lowpass"; lp2.Q.value = 2.1;
      [lp1, lp2].forEach(lp => {
        lp.frequency.setValueAtTime(170, t);
        lp.frequency.linearRampToValueAtTime(1200 + e*2200 + state.sculpt.fold*900, t+0.012);
        lp.frequency.exponentialRampToValueAtTime(210, t+0.16);
      });
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.24, t+0.005); g.gain.exponentialRampToValueAtTime(0.0001, t+dur);
      o1.connect(fold); o2.connect(fold); fold.connect(lp1); lp1.connect(lp2); lp2.connect(g); g.connect(busIn.mid_bass);
      o1.start(t); o2.start(t); o1.stop(t+dur+0.02); o2.stop(t+dur+0.02);
      bump("mid_bass", 0.68);
    }

    function trigReese(t, m, dur, e) {
      const f = m2f(m);
      const mix = ctx.createGain(); mix.gain.value = 0.22;
      [-24, 24, 0].forEach((dt, i) => {
        const o = ctx.createOscillator(); o.setPeriodicWave(i===2?waves.pulse:waves.saw);
        o.frequency.value = i===2 ? f*0.5 : f; o.detune.value = dt; o.connect(mix); o.start(t); o.stop(t+dur+0.03);
      });
      const fold = ctx.createWaveShaper(); fold.curve = wavefoldCurve(1.8 + state.sculpt.fold * 2.4);
      const notch = ctx.createBiquadFilter(); notch.type = "notch"; notch.Q.value = 3.2; notch.frequency.value = 540;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.38;
      const lg = ctx.createGain(); lg.gain.value = 380; lfo.connect(lg); lg.connect(notch.frequency); lfo.start(t); lfo.stop(t+dur+0.03);
      const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 680 + e*500; bp.Q.value = 1.6;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.24 + 0.1*e, t+0.02); g.gain.exponentialRampToValueAtTime(0.0001, t+dur);
      mix.connect(fold); fold.connect(notch); notch.connect(bp); bp.connect(g); g.connect(busIn.reese);
      bump("reese", 0.78);
    }

    function trigFeltKeys(t, voicing, dur) {
      const p = ctx.createStereoPanner();
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.22; const lg = ctx.createGain(); lg.gain.value = 0.24;
      lfo.connect(lg); lg.connect(p.pan); lfo.start(t); lfo.stop(t+dur+0.04);
      const body1 = ctx.createBiquadFilter(); body1.type = "peaking"; body1.frequency.value = 280; body1.gain.value = 2.5;
      const body2 = ctx.createBiquadFilter(); body2.type = "peaking"; body2.frequency.value = 1300; body2.gain.value = 1.8;
      body1.connect(body2); body2.connect(p); p.connect(busIn.felt_keys); p.connect(chorusIn); p.connect(plateIn);
      voicing.forEach(m => {
        const o = ctx.createOscillator(); o.setPeriodicWave(waves.reed); o.frequency.value = m2f(m);
        o.detune.value = (Math.random()-0.5)*7;
        const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.055, t+0.009); g.gain.exponentialRampToValueAtTime(0.0001, t+Math.min(dur, 1.85));
        o.connect(g); g.connect(body1); o.start(t); o.stop(t+dur+0.03);
      });
      // Soft felt hammer thump
      const h = ctx.createBufferSource(); h.buffer = whiteBuf;
      const hLp = ctx.createBiquadFilter(); hLp.type = "lowpass"; hLp.frequency.value = 500;
      const hg = ctx.createGain(); hg.gain.setValueAtTime(0.06, t); hg.gain.exponentialRampToValueAtTime(0.0001, t+0.012);
      h.connect(hLp); hLp.connect(hg); hg.connect(body1); h.start(t); h.stop(t+0.018);
      bump("felt_keys", 0.56);
    }

    function trigPiano(t, voicing, dur) {
      voicing.forEach(m => {
        const f = m2f(m), p = ctx.createStereoPanner(); p.pan.value = Math.max(-0.7, Math.min(0.7, (m-62)/22));
        p.connect(busIn.piano); p.connect(plateIn);
        [-2.5, 2.5].forEach(dt => {
          const o = ctx.createOscillator(); o.setPeriodicWave(waves.piano); o.frequency.value = f; o.detune.value = dt;
          const lp = ctx.createBiquadFilter(); lp.type = "lowpass";
          lp.frequency.setValueAtTime(3400, t); lp.frequency.exponentialRampToValueAtTime(750, t+0.25);
          const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t);
          g.gain.linearRampToValueAtTime(0.042, t+0.004); g.gain.exponentialRampToValueAtTime(0.0001, t+Math.min(dur,1.2));
          o.connect(lp); lp.connect(g); g.connect(p); o.start(t); o.stop(t+dur+0.02);
        });
      });
      bump("piano", 0.58);
    }

    function trigWavetableChords(t, voicing, dur, e) {
      const m = state.sculpt.wt;
      const wA = Math.max(0, 1 - m * 2), wB = 1 - Math.abs(m - 0.5) * 2, wC = Math.max(0, (m - 0.5) * 2);
      const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 210;
      const dip = ctx.createBiquadFilter(); dip.type = "peaking"; dip.frequency.value = 1400; dip.gain.value = -2.8;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.07 + 0.04*e, t+0.025); g.gain.exponentialRampToValueAtTime(0.0001, t+dur);
      g.connect(hp); hp.connect(dip); dip.connect(busIn.wt_chords); dip.connect(chorusIn); dip.connect(hallIn);

      [-16,-8,-3,0,3,8,16].forEach((dt, i) => {
        const p = ctx.createStereoPanner(); p.pan.value = (i-3)*0.28; p.connect(g);
        voicing.forEach(note => {
          const f = m2f(note);
          [[waves.saw, wA],[waves.vocal, wB],[waves.glass, wC]].forEach(([wv, wt]) => {
            if (wt < 0.05) return;
            const o = ctx.createOscillator(); o.setPeriodicWave(wv); o.frequency.value = f; o.detune.value = dt + (Math.random()-0.5)*5;
            const og = ctx.createGain(); og.gain.value = wt * 0.45;
            o.connect(og); og.connect(p); o.start(t); o.stop(t+dur+0.03);
          });
        });
      });
      bump("wt_chords", 0.65);
    }

    function trigGuitar(t, m) {
      const s = ctx.createBufferSource(); s.buffer = getKS(ctx, m);
      const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 420; bp.Q.value = 0.85;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.18, t); g.gain.exponentialRampToValueAtTime(0.0001, t+0.17);
      s.connect(bp); bp.connect(g); g.connect(busIn.guitar); g.connect(plateIn); s.start(t); s.stop(t+0.2);
      bump("guitar", 0.54);
    }

    function trigModalArp(t, m, dur) {
      // 4 Tuned parallel high-Q bandpass modal resonators (NO FM)
      const f0 = m2f(m), bow = state.sculpt.resBow;
      const exc = ctx.createBufferSource(); exc.buffer = whiteBuf;
      const eg = ctx.createGain(); eg.gain.setValueAtTime(0.0001, t);
      eg.gain.linearRampToValueAtTime(0.26, t + 0.003 + bow*0.045);
      eg.gain.exponentialRampToValueAtTime(0.0001, t + (0.04 + bow*dur*0.7));
      exc.connect(eg);
      const out = ctx.createGain(); out.gain.value = 0.72;
      [1.0, 2.0, 2.99, 4.03].forEach((rt, idx) => {
        const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = f0 * rt; bp.Q.value = 18 - idx*2;
        const rg = ctx.createGain(); rg.gain.value = [0.65, 0.36, 0.22, 0.14][idx];
        eg.connect(bp); bp.connect(rg); rg.connect(out);
      });
      out.connect(busIn.modal_arp); out.connect(bbdL); out.connect(hallIn);
      exc.start(t); exc.stop(t + dur + 0.04);
      bump("modal_arp", 0.52);
    }

    function trigBrass(t, voicing, dur, e) {
      const lp = ctx.createBiquadFilter(); lp.type = "lowpass";
      lp.frequency.setValueAtTime(340, t); lp.frequency.linearRampToValueAtTime(1400 + e*1100, t+Math.min(0.4,dur*0.4));
      lp.frequency.exponentialRampToValueAtTime(420, t+dur);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.055+0.03*e, t+Math.min(0.4,dur*0.35)); g.gain.exponentialRampToValueAtTime(0.0001, t+dur);
      g.connect(lp); lp.connect(busIn.brass); lp.connect(hallIn);
      voicing.forEach((m, i) => {
        const f = m2f(m), o = ctx.createOscillator(); o.setPeriodicWave(waves.brass);
        o.frequency.setValueAtTime(f*0.986, t); o.frequency.exponentialRampToValueAtTime(f, t+0.055);
        o.detune.value = i%2 ? 4 : -4;
        const v = ctx.createOscillator(); v.frequency.value = 5.0; const vg = ctx.createGain();
        vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(7, t+0.28);
        v.connect(vg); vg.connect(o.detune); v.start(t); v.stop(t+dur+0.03);
        o.connect(g); o.start(t); o.stop(t+dur+0.03);
      });
      bump("brass", 0.54);
    }

    function trigLead(t, m, dur, e) {
      state.lastLeadNote = m;
      // Expressive mono wavefolded saw-tri + 3 morphing vocal formants + breath air (NO FM)
      const f = m2f(m);
      const o = ctx.createOscillator(); o.setPeriodicWave(waves.saw);
      o.frequency.setValueAtTime(f*0.982, t); o.frequency.exponentialRampToValueAtTime(f, t+0.045);
      const vib = ctx.createOscillator(); vib.frequency.value = 5.1;
      const vg = ctx.createGain(); vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(8.5, t+0.24);
      vib.connect(vg); vg.connect(o.detune); vib.start(t); vib.stop(t+dur+0.03);

      const fold = ctx.createWaveShaper(); fold.curve = wavefoldCurve(1.1 + state.sculpt.fold * 1.9);
      const v = state.sculpt.vowel;
      // Smooth vowel morph /u/ -> /o/ -> /a/ -> /i/
      const f1 = 300 + v * 460, f2 = 820 + v * 1450, f3 = 2300 + v * 650;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.11+0.05*e, t+0.015); g.gain.exponentialRampToValueAtTime(0.0001, t+dur);
      o.connect(fold);
      [[f1,0.65],[f2,0.48],[f3,0.28]].forEach(([ff, gn]) => {
        const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = ff; bp.Q.value = 5.2;
        const fg = ctx.createGain(); fg.gain.value = gn;
        fold.connect(bp); bp.connect(fg); fg.connect(g);
      });
      // Intimate harmonic breath air layer
      const air = ctx.createBufferSource(); air.buffer = whiteBuf;
      const abp = ctx.createBiquadFilter(); abp.type = "bandpass"; abp.frequency.value = Math.min(4800, f * 3); abp.Q.value = 2.0;
      const ag = ctx.createGain(); ag.gain.value = 0.08;
      air.connect(abp); abp.connect(ag); ag.connect(g);
      g.connect(busIn.lead); g.connect(bbdR); g.connect(hallIn);
      o.start(t); air.start(t); o.stop(t+dur+0.03); air.stop(t+dur+0.03);
      bump("lead", 0.66);
    }

    /* =========================================================================
     * 5. SCHEDULER, RANDOMIZE & PLAY, EXPORTS
     * ========================================================================= */
    function refreshLoop(isPivot = false) {
      const [pc] = CAMELOT[state.key];
      const st = STAGES[state.stageIdx];
      if (isPivot || st.state === "pivot_out") {
        state.poolName = "pivot_hold";
        state.loop = [{ rootPc: state.pivot.rootPc, quality: state.pivot.quality, label: state.pivot.desc, durationBeats: 8, mut: "PIVOT" }];
        state.chordIdx = 0; return;
      }
      const { h } = divergeW(state.weights, state.div, state.divMode);
      let pool = "anthem_major";
      if (state.mode === "phrygian" || state.mode === "harm_min") pool = "dark_cyberpunk";
      else if (SCALES[state.mode].fam === "min") pool = (h.sparse_shadow > 0.32 ? "asymmetric_tension" : "driving_minor");
      else if (h.sparse_shadow > 0.36) pool = "asymmetric_tension";
      state.poolName = pool;
      const list = POOLS[pool].filter(([m]) => m === state.mode || (state.mode === "maj" && m === "maj") || (state.mode === "min" && m === "min"));
      const chosen = (list.length ? list : POOLS[pool])[Math.floor(state.rng() * (list.length ? list.length : POOLS[pool].length))][1];

      state.loop = chosen.map((tok, i) => {
        const sp = parseTok(tok, pc, state.mode, st.bpc);
        if (state.pass % 2 === 1) {
          if (tok === "ii" && state.rng() < 0.25) { sp.label = "II"; sp.quality = "maj"; sp.mut = "Lydian #4"; }
          else if (tok === "v" && SCALES[state.mode].fam === "min" && state.rng() < 0.35) { sp.label = "V"; sp.quality = "maj"; sp.mut = "Harm. V"; }
          else if (tok === "iv" && SCALES[state.mode].fam === "min" && state.rng() < 0.22) { sp.label = "IV"; sp.quality = "maj"; sp.mut = "Dorian IV"; }
          else if (tok === "II" && state.weights.dark_cyberpunk > 0.25 && state.rng() < 0.3) { sp.label = "bII"; sp.mut = "Phryg bII"; }
          else if (i === chosen.length - 1 && state.rng() < 0.25) { sp.quality = "dom7"; sp.mut = "Sec. Dom7"; }
        }
        return sp;
      });
      state.chordIdx = 0;
    }

    function enterStage(idx, wrap = false) {
      state.stageIdx = idx; state.queuedStage = null; state.bar = 0; state.step = 0; state.beatAcc = 0;
      if (idx === 0) state.pass++;
      if (wrap) {
        const nk = state.queuedKey || state.nextKey; state.queuedKey = null;
        state.key = nk; state.nextKey = adjCamelot(nk)[Math.floor(state.rng() * 3)];
        state.pivot = pivotInfo(state.key, state.nextKey);
        updateSoundscape();
      }
      refreshLoop(STAGES[idx].state === "pivot_out");
      if (ctx && hallWet) hallWet.gain.setTargetAtTime(["breakdown","pivot_out"].includes(STAGES[idx].state) ? 0.68 : 0.42, ctx.currentTime, 0.25);
    }

    function schedStep(t) {
      const st = STAGES[state.stageIdx], step = state.step;
      const isQ = step % 4 === 0, isOff8 = step % 4 === 2;
      state.beat = Math.floor(step / 4);
      state.energy = st.e0 + (st.e1 - st.e0) * ((state.bar + step / 16) / st.bars);
      const { t: tw } = divergeW(state.weights, state.div, state.divMode);
      const cy = tw.dark_cyberpunk;

      let hpf = 20;
      if (st.state === "build" && state.bar >= st.bars - 4) hpf = 120 + 530 * ((state.bar - (st.bars - 4) + step / 16) / 4);
      state.hpfHz = hpf;
      if (ctx && buildHpf) buildHpf.frequency.setTargetAtTime(hpf, t, 0.03);

      const hole = st.state === "build" && state.bar === st.bars - 1 && step >= 8;
      state.inHole = hole;
      const bSec = 60 / state.bpm, sSec = bSec / 4;

      if (isQ) {
        const sp = state.loop[state.chordIdx % state.loop.length];
        if (state.beatAcc === 0 && sp) {
          const pcs = buildPcs(sp, st.voicing, cy, state.rng);
          const v = solveVL(state.prevV, pcs, 48, 79);
          state.prevV = state.activeV; state.activeV = v;
          state.subNote = 28 + ((sp.rootPc - 4 + 12) % 12);
          state.activeMut = sp.mut || "";
          if (ctx) {
            const dur = sp.durationBeats * bSec;
            if (["intro","verse","breakdown","pivot_out"].includes(st.state)) trigFeltKeys(t, v, dur);
            if (["verse","build","drop","drop_climax"].includes(st.state)) trigPiano(t, v, dur * 0.85);
            if (["build","drop","drop_climax"].includes(st.state)) trigWavetableChords(t, v, Math.min(dur, bSec * 1.9), state.energy);
            if (["intro","breakdown","drop_climax","pivot_out"].includes(st.state) || cy > 0.28) trigBrass(t, v, dur, state.energy);
          }
        }
        state.beatAcc++;
        const lim = (st.state === "build" && state.bar >= st.bars - 4) ? 2 : (sp ? sp.durationBeats : 4);
        if (state.beatAcc >= lim) { state.beatAcc = 0; state.chordIdx = (state.chordIdx + 1) % state.loop.length; }
      }

      if (ctx && !hole) {
        if (["verse","build","drop","drop_climax"].includes(st.state) && isQ) trigKick(t, state.energy);
        if (["verse","drop","drop_climax"].includes(st.state) && (step === 4 || step === 12)) trigSnare(t, 0.94);
        if (st.state === "build" && state.bar >= st.bars - 4 && (step % 2 === 0 || state.bar >= st.bars - 2)) trigSnare(t, 0.55 + 0.35 * state.energy);
        if (["intro","verse","build","drop","drop_climax"].includes(st.state)) {
          trigHat(t, false, step%2===0?0.9:0.55, (step===7 || step===15));
          if (["drop","drop_climax"].includes(st.state) && isOff8) trigHat(t, true, 0.72, false);
        }
        if (["verse","build","drop","drop_climax"].includes(st.state)) {
          if (isQ) trigSub(t, state.subNote, bSec * 0.85, state.energy);
          if (isOff8) trigMidBass(t, state.subNote, sSec * 1.5, state.energy);
          if (cy > 0.26 && step === 0 && ["build","drop","drop_climax"].includes(st.state)) trigReese(t, state.subNote, bSec * 3.8, state.energy);
        }
      }

      if (ctx && ["verse","drop","drop_climax"].includes(st.state) && [2,6,10,14].includes(step)) {
        trigGuitar(t, state.activeV[step % state.activeV.length] || 60);
      }
      if (ctx && ["intro","build","drop","drop_climax","breakdown"].includes(st.state) && step % 2 === 0) {
        trigModalArp(t, state.activeV[(step>>1) % state.activeV.length], sSec * 1.6);
      }
      if (ctx && ["verse","drop","drop_climax","breakdown"].includes(st.state) && state.motif.includes(step)) {
        trigLead(t, Math.min(86, state.activeV[state.activeV.length - 1] + 12), sSec * 2.2, state.energy);
      }

      state.step++;
      if (state.step >= 16) {
        state.step = 0; state.bar++;
        if (state.queuedStage !== null) enterStage(state.queuedStage, false);
        else if (state.bar >= st.bars) { const nxt = (state.stageIdx + 1) % STAGES.length; enterStage(nxt, nxt === 0); }
      }
    }

    function tick() {
      if (!ctx || !state.playing) return;
      while (nextT < ctx.currentTime + 0.12) {
        const s16 = (60 / state.bpm) / 4, sw = (state.swing - 50) / 100;
        schedStep(nextT);
        nextT += (state.step % 2 === 0 ? s16 * (1 + sw) : s16 * (1 - sw));
      }
    }

    function play() {
      initAudio(); resumeCtx();
      state.playing = true;
      antiClick.gain.cancelScheduledValues(ctx.currentTime);
      antiClick.gain.setValueAtTime(0.01, ctx.currentTime);
      antiClick.gain.linearRampToValueAtTime(1.0, ctx.currentTime + 0.05);
      nextT = ctx.currentTime + 0.05;
      if (sched) clearInterval(sched);
      sched = setInterval(tick, 25);
    }

    function pausePlayback() {
      state.playing = false;
      if (sched) { clearInterval(sched); sched = null; }
      if (ctx && buildHpf) buildHpf.frequency.setTargetAtTime(20, ctx.currentTime, 0.04);
      if (ctx && antiClick) {
        antiClick.gain.cancelScheduledValues(ctx.currentTime);
        antiClick.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.03);
      }
    }

    function randomizeAndPlay() {
      initAudio(); if (ctx.state === "suspended") ctx.resume();
      if (antiClick) { antiClick.gain.cancelScheduledValues(ctx.currentTime); antiClick.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.015); }

      if (!state.seedLocked) state.seed = (Math.floor(Math.random() * 0xFFFFFFFF)) >>> 0;
      state.rng = mulberry32(state.seed);
      const r = state.rng;

      // Favor 1-2 dominant poles + cross-pollinating minor accents
      const sh = [...ARCH_IDS].sort(() => r() - 0.5);
      const raw = {};
      raw[sh[0]] = 0.40 + r() * 0.24;
      raw[sh[1]] = 0.16 + r() * 0.20;
      raw[sh[2]] = r() < 0.7 ? 0.08 + r() * 0.12 : 0;
      raw[sh[3]] = r() < 0.45 ? 0.03 + r() * 0.07 : 0;
      raw[sh[4]] = r() < 0.25 ? 0.02 + r() * 0.04 : 0;
      state.weights = normW(raw);
      state.div = Number((r() * 0.85).toFixed(2));
      state.divMode = ["cyclic_shift","complement","opposite_pole"][Math.floor(r() * 3)];

      const minorBias = state.weights.dark_cyberpunk + state.weights.analog_drive + state.weights.sparse_shadow;
      const isMin = r() < Math.max(0.2, Math.min(0.92, minorBias * 1.15));
      const ks = Object.keys(CAMELOT).filter(k => k.endsWith(isMin ? "A" : "B"));
      state.key = ks[Math.floor(r() * ks.length)];
      state.nextKey = adjCamelot(state.key)[Math.floor(r() * 3)];
      state.pivot = pivotInfo(state.key, state.nextKey);
      state.mode = !isMin ? "maj" : (state.weights.dark_cyberpunk > 0.28 ? (r()<0.55?"phrygian":"harm_min") : "min");

      state.bpm = Math.max(96, Math.min(128, Math.round(state.weights.dark_cyberpunk * 102 + state.weights.sparse_shadow * 112 + (state.weights.euphoric_anthem + state.weights.analog_drive + state.weights.organic_groove) * 122 + (r()*8-4))));
      state.swing = Number((50 + state.weights.organic_groove * 7 + r() * 2).toFixed(1));

      state.sculpt = {
        wt: Number(r().toFixed(2)),
        fold: Number((0.2 + r() * 0.7).toFixed(2)),
        vowel: Number(r().toFixed(2)),
        resBow: Number(r().toFixed(2)),
        tape: Number((0.18 + r() * 0.55).toFixed(2)),
        atmo: Number((0.4 + r() * 0.45).toFixed(2)),
        sc: Number((0.45 + r() * 0.45).toFixed(2))
      };

      state.motif = [0, 8];
      [2,3,6,10,11,14].forEach(s => { if (r() < 0.52) state.motif.push(s); });
      state.motif.sort((a,b) => a-b);

      state.stageIdx = 0; state.bar = 0; state.step = 0; state.beatAcc = 0; state.pass = 0;
      refreshLoop(false); updateDelay(); updateSoundscape();
      play();
    }


  let resumeRetry = null;
  function resumeCtx() {
    if (!ctx) return;
    ctx.resume().catch(() => {});
    if (resumeRetry) clearInterval(resumeRetry);
    resumeRetry = setInterval(() => {
      if (!ctx || ctx.state === 'running') {
        clearInterval(resumeRetry);
        resumeRetry = null;
        return;
      }
      ctx.resume().catch(() => {});
    }, 200);
  }

  function start() {
    // Every play generates a new composition (see randomizeAndPlay).
    try {
      randomizeAndPlay();
    } catch (error) {
      onError(error);
    }
  }

  function pause() {
    if (resumeRetry) { clearInterval(resumeRetry); resumeRetry = null; }
    pausePlayback();
  }

  function toggle() {
    if (state.playing) pause();
    else start();
  }

  // Per-frame telemetry for the visualizer. Call once per frame: bus
  // meters decay here, matching the studio's own render loop.
  function snapshot() {
    BUSES.forEach(b => {
      state.busMeter[b.id] *= 0.86;
      state.busDuck[b.id] *= 0.8;
    });
    const buses = {};
    for (const b of BUSES) buses[b.id] = { meter: state.busMeter[b.id] || 0, duck: state.busDuck[b.id] || 0, vol: state.busVol[b.id] };
    let rms = 0, bass = 0, mid = 0, high = 0;
    if (ctx && anaFft) {
      const fd = new Uint8Array(anaFft.frequencyBinCount);
      anaFft.getByteFrequencyData(fd);
      const mean = range => { let s = 0; for (let i = range[0]; i < range[1]; i++) s += fd[i]; return s / Math.max(1, range[1] - range[0]) / 255; };
      bass = mean([1, 8]); mid = mean([8, 64]); high = mean([64, fd.length]);
      const td = new Float32Array(anaScope ? anaScope.fftSize : 512);
      (anaScope || anaFft).getFloatTimeDomainData(td);
      rms = Math.sqrt(td.reduce((sum, v) => sum + v * v, 0) / td.length);
    }
    const bus = id => buses[id]?.meter || 0;
    return {
      audioTime: ctx ? ctx.currentTime : 0,
      running: Boolean(state.playing && ctx && ctx.state === 'running'),
      pulseStrength: bus('kick'),
      bassPulse: Math.max(bus('sub'), bus('mid_bass')),
      bassStrength: bus('sub'),
      energy: state.energy || 0,
      movement: (bus('hats') + bus('modal_arp') + bus('lead')) / 3,
      rms, bass, mid, high,
      buses,
      seed: state.seed,
      bpm: state.bpm,
      swing: state.swing,
      key: state.key,
      mode: state.mode,
      stage: STAGES[state.stageIdx]?.id ?? null,
      stageLabel: STAGES[state.stageIdx]?.label ?? null,
      bar: state.bar,
      beat: state.beat,
      step: state.step,
      hpfHz: state.hpfHz || 20,
      inHole: Boolean(state.inHole),
      leadNote: state.lastLeadNote ?? null,
      leadNorm: state.lastLeadNote == null ? 0.5 : Math.min(1, Math.max(0, (state.lastLeadNote - 60) / 26)),
      chordRootPc: state.loop[state.chordIdx % Math.max(1, state.loop.length)]?.rootPc ?? null,
      voicing: [...state.activeV],
      weights: { ...state.weights },
      sculpt: { ...state.sculpt },
      playing: state.playing,
    };
  }

  return {
    start,
    pause,
    toggle,
    snapshot,
    get playing() { return Boolean(state.playing); },
    get state() { return state; },
  };
}
