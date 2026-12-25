// Sound. The roars, screams and falling buildings are real recordings (snd/*.mp3), everything else is synthesised.
// The recordings are cut from CC0 (public domain) sounds by craigsmith on freesound.org, digitised Hollywood effects reels from USC:
// "G12-47 Lions Roaring" (437980), "R28-47 Man and Woman Screaming" (482833), "S10-19 Falling wooden beam; house collapses" (675967).
// A roar is one lion roar in three layers: slowed to 60% for depth, 84% for body, and a thin sped-up layer for bite.
const SAMPLES = ['roar1', 'roar2', 'roar3', 'roar4', 'snarl1', 'snarl2', 'snarl3', 'scream_m1', 'scream_m2', 'scream_f1', 'scream_f2', 'scream_f3', 'collapse', 'crash1', 'crash2'];
export class Sfx {
  constructor() { this.ok = false; this.muted = false; this.last = {}; this.smp = {}; this.loaded = false; this.n = 0; }
  init(ctx) {
    if (this.ok) { this.ctx.resume(); return; }
    try {
      const C = window.AudioContext || window.webkitAudioContext, c = this.ctx = ctx || new C();
      this.master = c.createGain(); this.master.gain.value = .9; const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 8; this.master.connect(comp); comp.connect(c.destination);
      const n = this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const ir = c.createBuffer(2, c.sampleRate * 2.4, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const q = ir.getChannelData(ch); for (let i = 0; i < q.length; i++) q[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / q.length, 2.6); }
      this.rev = c.createConvolver(); this.rev.buffer = ir; const rg = c.createGain(); rg.gain.value = .5; this.rev.connect(rg); rg.connect(this.master);
      this.curve = k => { const a = new Float32Array(512); for (let i = 0; i < 512; i++) { const x = i / 255.5 - 1; a[i] = Math.tanh(x * k); } return a; };
      this.ok = true; if (!ctx) this.ambience();
      this.loading = Promise.all(SAMPLES.map(name => fetch(new URL('../snd/' + name + '.mp3', import.meta.url)).then(r => { if (!r.ok) throw 0; return r.arrayBuffer(); }).then(b => new Promise((res, rej) => c.decodeAudioData(b, res, rej))).then(buf => { this.smp[name] = buf; }).catch(() => { }))).then(() => { this.loaded = true; });
    } catch (e) { this.ok = false; }
  }
  // Plays a recording. Returns false when it is missing, so the caller can fall back to the synthesised version.
  play(name, vol = 1, rate = 1, verb = 0, cut = 0) {
    const b = this.smp[name]; if (!b) return false; const c = this.ctx, t = c.currentTime, s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.playbackRate.value = rate; g.gain.value = vol;
    s.connect(g); g.connect(this.master); if (verb) { const v = c.createGain(); v.gain.value = verb; g.connect(v); v.connect(this.rev); } s.start(t);
    if (cut) { g.gain.setValueAtTime(vol, t + cut); g.gain.exponentialRampToValueAtTime(.0001, t + cut + .07); s.stop(t + cut + .1); } return true;
  }
  wait(fn) { if (this.loaded || !this.loading) return false; this.loading.then(fn); return true; } // a sound asked for while the recordings are still decoding plays as soon as they are in
  mute(m) { this.muted = m; if (this.ok) this.master.gain.value = m ? 0 : .9; }
  limit(key, gap) { const t = this.ctx.currentTime; if ((this.last[key] || -9) + gap > t) return false; this.last[key] = t; return true; }
  src(loop) { const s = this.ctx.createBufferSource(); s.buffer = this.noise; s.loop = !!loop; s.playbackRate.value = 1; return s; }
  env(g, t, a, peak, d) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }

  // The roar, in two layers like the film dinosaurs: a bright, rough screech that falls in pitch, sliding into a deep gargling growl.
  roar(size = 1, vol = 1, short = false) {
    if (!this.ok || this.wait(() => this.roar(size, vol, short))) return; vol = Math.max(vol, .001);
    { const rate = Math.min(1.12, Math.max(.62, 1.1 * Math.pow(size, -.2))) * (.96 + Math.random() * .08), n = ++this.n; if (this.play(short ? 'snarl' + (1 + n % 3) : 'roar' + (1 + n % 4), vol * 1.25, rate, .35)) { this.tone(58 * rate, 30, short ? .5 : 1.7, .45 * vol); return; } }
    const c = this.ctx, t = c.currentTime + .01, k = Math.pow(size, -.3), dur = short ? .8 : 2.4 + size * .12, R = Math.random;
    const out = c.createGain(); out.gain.value = vol * .9; out.connect(this.master); out.connect(this.rev);
    const ramp = (param, pts) => { param.setValueAtTime(pts[0][1], t); for (let i = 1; i < pts.length; i++) param.exponentialRampToValueAtTime(pts[i][1], t + pts[i][0] * dur); };
    const lfo = (f, depth, target, type = 'sine') => { const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = f; g.gain.value = depth; o.connect(g); g.connect(target); o.start(t); o.stop(t + dur + .1); return o; };
    // screech
    const fs = 640 * k, scr = c.createGain(), scrAM = c.createGain(), sh = c.createWaveShaper(); sh.curve = this.curve(11); ramp(scr.gain, [[0, .001], [.03, 1], [.42, .9], [.8, .001], [1, .001]]); scrAM.gain.value = .6; lfo(63 + R() * 12, .4, scrAM.gain, 'square');
    for (const [det, mul, g] of [[0, 1, 1], [17, 1, .8], [-23, 1, .8], [0, .5, .7], [9, 1.5, .3]]) {
      const o = c.createOscillator(), og = c.createGain(); o.type = mul === .5 ? 'square' : 'sawtooth'; o.detune.value = det; og.gain.value = g;
      ramp(o.frequency, [[0, fs * .62 * mul], [.05, fs * mul], [.36, fs * .9 * mul], [.72, fs * .42 * mul], [1, fs * .3 * mul]]); lfo(7.3 + R() * 3, fs * mul * .035, o.frequency); lfo(19 + R() * 5, fs * mul * .02, o.frequency);
      o.connect(og); og.connect(scr); o.start(t); o.stop(t + dur + .1);
    }
    scr.connect(scrAM); scrAM.connect(sh); const kf = Math.pow(size, -.15);
    for (const [f, q, g] of [[950, 1.3, 1], [1850, 1.6, .9], [3100, 2, .55], [480, 1, .5]]) { const b = c.createBiquadFilter(), bg = c.createGain(); b.type = 'bandpass'; b.Q.value = q; ramp(b.frequency, [[0, f * kf], [.3, f * kf * 1.1], [1, f * kf * .7]]); bg.gain.value = g; sh.connect(b); b.connect(bg); bg.connect(out); }
    // growl
    const fg = 86 * k, grw = c.createGain(), gAM = c.createGain(), sh2 = c.createWaveShaper(); sh2.curve = this.curve(7); ramp(grw.gain, short ? [[0, .2], [.3, .9], [1, .001]] : [[0, .2], [.5, 1], [.85, .8], [1, .001]]); gAM.gain.value = .5; const am = lfo(29, .5, gAM.gain, 'sawtooth'); ramp(am.frequency, [[0, 31], [1, 16]]);
    for (const det of [0, 21, -33, 1200]) { const o = c.createOscillator(), og = c.createGain(); o.type = 'sawtooth'; o.detune.value = det; og.gain.value = det > 1000 ? .3 : 1; ramp(o.frequency, [[0, fg * 1.35], [.5, fg], [1, fg * .55]]); o.connect(og); og.connect(grw); o.start(t); o.stop(t + dur + .1); }
    grw.connect(gAM); gAM.connect(sh2); const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 850; const bp = c.createBiquadFilter(), bpg = c.createGain(); bp.type = 'bandpass'; bp.frequency.value = 330; bp.Q.value = 1.4; bpg.gain.value = 1.3; sh2.connect(lp); lp.connect(out); sh2.connect(bp); bp.connect(bpg); bpg.connect(out);
    const sub = c.createOscillator(), sg = c.createGain(); ramp(sub.frequency, [[0, fg * .6], [1, fg * .3]]); ramp(sg.gain, [[0, .1], [.5, .8], [1, .001]]); sub.connect(sg); sg.connect(out); sub.start(t); sub.stop(t + dur + .1);
    // breath
    const ns = this.src(true), nb = c.createBiquadFilter(), ng = c.createGain(), nAM = c.createGain(); nb.type = 'bandpass'; nb.Q.value = .6; ramp(nb.frequency, [[0, 2600], [.4, 2000], [1, 700]]); ramp(ng.gain, [[0, .001], [.05, .45], [.7, .3], [1, .001]]); nAM.gain.value = .6; lfo(47, .4, nAM.gain, 'square');
    ns.connect(nb); nb.connect(ng); ng.connect(nAM); nAM.connect(out); ns.start(t, R()); ns.stop(t + dur + .1);
  }
  burst(freq, q, dur, vol, type = 'lowpass', rate = 1, verb = 0, dl = 0) {
    if (!this.ok) return; const c = this.ctx, t = c.currentTime + dl, s = this.src(), f = c.createBiquadFilter(), g = c.createGain(); f.type = type; f.frequency.value = freq; f.Q.value = q; s.playbackRate.value = rate; this.env(g, t, .004, vol, dur);
    s.connect(f); f.connect(g); g.connect(this.master); if (verb) g.connect(this.rev); s.start(t, Math.random() * 1.2); s.stop(t + dur + .1);
  }
  tone(f1, f2, dur, vol, type = 'sine', dl = 0) { if (!this.ok) return; const c = this.ctx, t = c.currentTime + dl, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f1, t); o.frequency.exponentialRampToValueAtTime(f2, t + dur); this.env(g, t, .005, vol, dur); o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + .1); }
  glass(vol = 1) { const R = Math.random; this.burst(5200, .7, .28, .5 * vol, 'highpass'); for (let i = 0; i < 16; i++) { const f = 2400 + R() * 5200; this.tone(f, f * .97, .03 + R() * .08, (.05 + R() * .08) * vol, 'sine', R() * .5); } }
  metal(vol = 1) { const R = Math.random; this.burst(1500, .8, .3, .9 * vol, 'bandpass', .7, 1); this.burst(320, .8, .35, .8 * vol, 'lowpass', .5); for (const f of [310, 523, 870, 1340, 2110, 2950]) { const ff = f * (.88 + R() * .24); this.tone(ff, ff * .985, .12 + R() * .3, .13 * vol, 'triangle', R() * .07); } }
  // a car giving way: crumpling metal, the windows going, and the horn dying
  carSmash(vol = 1) {
    if (!this.ok || !this.limit('car', .08)) return; this.metal(vol); this.glass(vol); this.burst(900, 1.2, .5, .5 * vol, 'bandpass', .45, 1, .09);
    const c = this.ctx, t = c.currentTime + .03, g = c.createGain(), f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1700; g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.13 * vol, t + .02); g.gain.setValueAtTime(.13 * vol, t + .22); g.gain.exponentialRampToValueAtTime(.0001, t + .55);
    for (const hz of [415, 494]) { const o = c.createOscillator(); o.type = 'square'; o.frequency.setValueAtTime(hz, t); o.frequency.setValueAtTime(hz, t + .2); o.frequency.exponentialRampToValueAtTime(hz * .55, t + .55); o.connect(f); o.start(t); o.stop(t + .6); } f.connect(g); g.connect(this.master);
  }
  // teeth or shoulder into a wall: a thud, cracking concrete and loose rubble
  buildingHit(vol = 1) { if (!this.ok || !this.limit('bh', .1)) return; const R = Math.random; if (this.play('crash' + (1 + ++this.n % 2), 2.2 * vol, .75 + R() * .4, .3)) { this.tone(75, 32, .28, .8 * vol); if (R() < .5) this.glass(.6 * vol); return; } this.tone(75, 32, .28, .9 * vol); this.burst(650, .7, .4, .85 * vol, 'lowpass', .5, 1); this.burst(2600, 1, .06, .6 * vol, 'bandpass'); for (let i = 0; i < 7; i++) this.burst(900 + R() * 2200, 1.5, .05 + R() * .06, (.15 + R() * .2) * vol, 'bandpass', .8, 0, .08 + R() * .55); if (R() < .5) this.glass(.6 * vol); }
  // a whole building coming down: long rumble, falling blocks and breaking glass
  collapse(dur = 2, vol = 1) {
    if (!this.ok) return; if (this.play('collapse', 1.3 * vol, .85 + Math.random() * .2, .3)) { this.tone(42, 24, dur + .8, .6 * vol); this.glass(vol); setTimeout(() => this.glass(.7 * vol), dur * 400); return; }
    const c = this.ctx, t = c.currentTime, R = Math.random, s = this.src(true), f = c.createBiquadFilter(), g = c.createGain(); f.type = 'lowpass'; f.frequency.setValueAtTime(420, t); f.frequency.linearRampToValueAtTime(170, t + dur + 1); s.playbackRate.value = .45;
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(1.3 * vol, t + .25); g.gain.setValueAtTime(1.3 * vol, t + dur * .8); g.gain.exponentialRampToValueAtTime(.0001, t + dur + 1.4); s.connect(f); f.connect(g); g.connect(this.master); g.connect(this.rev); s.start(t); s.stop(t + dur + 1.5);
    const o = c.createOscillator(), og = c.createGain(); o.frequency.setValueAtTime(42, t); o.frequency.exponentialRampToValueAtTime(24, t + dur + 1); og.gain.setValueAtTime(.0001, t); og.gain.exponentialRampToValueAtTime(.8 * vol, t + .2); og.gain.exponentialRampToValueAtTime(.0001, t + dur + 1.2); o.connect(og); og.connect(this.master); o.start(t); o.stop(t + dur + 1.3);
    for (let i = 0; i < 26; i++) { const d = R() * (dur + .7); this.burst(500 + R() * 2600, 1.2, .05 + R() * .1, (.2 + R() * .3) * vol, 'bandpass', .7, 1, d); if (i % 4 === 0) this.tone(90 + R() * 60, 40, .15, .5 * vol, 'sine', d); }
    this.glass(vol); setTimeout(() => this.glass(.8 * vol), dur * 350); setTimeout(() => this.glass(.6 * vol), dur * 750);
  }
  bite(size = 1) { this.burst(900, 1, .09, .9, 'bandpass', .8); this.tone(180 / size ** .3, 60, .16, .8, 'square'); setTimeout(() => { this.burst(2400, 2, .05, .5, 'bandpass'); this.burst(500, 1, .18, .7, 'lowpass', .6); }, 70); }
  squish() { if (this.ok && this.limit('sq', .05)) { this.burst(420, 2, .2, .8, 'lowpass', .5); this.tone(140, 50, .12, .5); } }
  step(size, vol = 1) { if (!this.ok) return; this.tone(70 / size ** .4, 30, .2, Math.min(1, .25 * size) * vol); this.burst(160, 1, .12, Math.min(.8, .2 * size) * vol, 'lowpass', .5); }
  shot(vol = 1, heavy = false) { if (this.ok && this.limit('shot', .045)) { this.burst(heavy ? 900 : 1800, .8, heavy ? .16 : .09, .5 * vol, 'bandpass', heavy ? .7 : 1.2, 1); this.tone(heavy ? 160 : 320, 60, .07, .4 * vol, 'square'); } }
  boom(vol = 1) { if (!this.ok) return; this.burst(260, .7, .9, vol, 'lowpass', .35, 1); this.tone(90, 22, .7, vol); this.burst(2000, .6, .2, .5 * vol, 'bandpass'); }
  // A scream is a rough, wide-open "aah": a buzzing voice source through the throat's resonances, pitched for a man or a woman.
  scream(vol = 1, female = false, short = false) {
    if (!this.ok || !this.limit(female ? 'scrF' : 'scrM', .12)) return;
    { const n = ++this.n, name = female ? 'scream_f' + (1 + n % 3) : 'scream_m' + (1 + n % 2); if (this.play(name, vol * (name === 'scream_f3' ? 1.5 : .8), .93 + Math.random() * .16, .25, short ? .3 + Math.random() * .12 : 0)) return; }
    const c = this.ctx, t = c.currentTime, R = Math.random, f0 = female ? 760 + R() * 380 : 290 + R() * 150, dur = short ? .22 + R() * .16 : .6 + R() * .7;
    const src = c.createGain(), sh = c.createWaveShaper(), out = c.createGain(), am = c.createGain(); sh.curve = this.curve(female ? 2.5 : 4); am.gain.value = female ? .78 : .65;
    const rough = c.createOscillator(), rg = c.createGain(); rough.type = 'sawtooth'; rough.frequency.value = female ? 58 + R() * 20 : 38 + R() * 16; rg.gain.value = female ? .22 : .35; rough.connect(rg); rg.connect(am.gain);
    const vib = c.createOscillator(), vg = c.createGain(); vib.frequency.value = 6 + R() * 3; vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(f0 * .045, t + dur); vib.connect(vg);
    for (const [mul, g, type] of [[1, 1, 'sawtooth'], [1.003, .6, 'sawtooth'], [.5, female ? .12 : .3, 'square']]) {
      const o = c.createOscillator(), og = c.createGain(); o.type = type; og.gain.value = g; o.frequency.setValueAtTime(f0 * .7 * mul, t); o.frequency.exponentialRampToValueAtTime(f0 * mul, t + .07); o.frequency.exponentialRampToValueAtTime(f0 * (1.04 + R() * .1) * mul, t + dur * .45); o.frequency.exponentialRampToValueAtTime(f0 * (short ? 1.1 : .78) * mul, t + dur);
      vg.connect(o.frequency); o.connect(og); og.connect(src); o.start(t); o.stop(t + dur + .15);
    }
    const ns = this.src(), ng = c.createGain(); ng.gain.value = .25; ns.connect(ng); ng.connect(src); ns.start(t, R()); ns.stop(t + dur + .15);
    src.connect(sh); sh.connect(am);
    for (const [f, q, g] of (female ? [[1050, 5, 1], [1600, 6, .8], [3100, 7, .55], [4200, 8, .25]] : [[760, 5, 1], [1250, 6, .8], [2700, 7, .5], [3500, 8, .2]])) { const b = c.createBiquadFilter(), bg = c.createGain(); b.type = 'bandpass'; b.frequency.value = f * (.95 + R() * .1); b.Q.value = q; bg.gain.value = g; am.connect(b); b.connect(bg); bg.connect(out); }
    const peak = (female ? .5 : .65) * vol; out.gain.setValueAtTime(.0001, t); out.gain.exponentialRampToValueAtTime(peak, t + .035); out.gain.setValueAtTime(peak, t + dur - (short ? .03 : .14)); out.gain.exponentialRampToValueAtTime(.0001, t + dur);
    out.connect(this.master); out.connect(this.rev); for (const x of [rough, vib]) { x.start(t); x.stop(t + dur + .15); }
  }
  crunch() { if (this.ok) { this.burst(700, .6, .5, .9, 'lowpass', .5, 1); this.burst(3000, 1, .25, .5, 'highpass'); } }
  ui() { this.tone(520, 780, .08, .25, 'triangle'); }
  ambience() {
    const c = this.ctx, s = this.src(true), f = c.createBiquadFilter(), g = c.createGain(); f.type = 'lowpass'; f.frequency.value = 260; g.gain.value = .11; s.playbackRate.value = .5; s.connect(f); f.connect(g); g.connect(this.master); s.start();
    // helicopter and siren run all the time at zero volume, and main turns them up
    const hs = this.src(true), hf = c.createBiquadFilter(), hg = c.createGain(), chop = c.createOscillator(), cg = c.createGain(); hf.type = 'lowpass'; hf.frequency.value = 420; this.heli = c.createGain(); this.heli.gain.value = 0; hg.gain.value = .5; chop.type = 'square'; chop.frequency.value = 13; cg.gain.value = .5; chop.connect(cg); cg.connect(hg.gain); hs.connect(hf); hf.connect(hg); hg.connect(this.heli); this.heli.connect(this.master); hs.start(); chop.start();
    const so = c.createOscillator(), sl = c.createOscillator(), slg = c.createGain(); this.siren = c.createGain(); this.siren.gain.value = 0; so.type = 'triangle'; so.frequency.value = 800; sl.frequency.value = .55; slg.gain.value = 190; sl.connect(slg); slg.connect(so.frequency); so.connect(this.siren); this.siren.connect(this.master); so.start(); sl.start();
    const eo = c.createOscillator(), ef = c.createBiquadFilter(); this.tank = c.createGain(); this.tank.gain.value = 0; eo.type = 'sawtooth'; eo.frequency.value = 38; ef.type = 'lowpass'; ef.frequency.value = 200; eo.connect(ef); ef.connect(this.tank); this.tank.connect(this.master); eo.start();
  }
  loops(heli, siren, tank) { if (!this.ok) return; const t = this.ctx.currentTime; this.heli.gain.setTargetAtTime(heli, t, .2); this.siren.gain.setTargetAtTime(siren, t, .3); this.tank.gain.setTargetAtTime(tank, t, .3); }
}
