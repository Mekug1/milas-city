// The dinosaur: a skinned body grown from rounded cones, animated in code.
import * as THREE from 'three';
import { buildBody, addPart, mat, clamp, smooth, rng } from './util.js';
import { skinMaterial } from './skin.js';

const BONES = [
  ['hips', -1, 0, 1.55, 0], ['chest', 0, 0, 1.62, .6], ['neck', 1, 0, 1.8, 1.15], ['head', 2, 0, 2.4, 1.58], ['jaw', 3, 0, 2.27, 1.66],
  ['tail1', 0, 0, 1.55, -.4], ['tail2', 5, 0, 1.5, -1.3], ['tail3', 6, 0, 1.42, -2.3],
  ['thighL', 0, .4, 1.5, .05], ['shinL', 8, .44, .9, .3], ['footL', 9, .44, .32, -.12],
  ['thighR', 0, -.4, 1.5, .05], ['shinR', 11, -.44, .9, .3], ['footR', 12, -.44, .32, -.12],
  ['armL', 1, .3, 1.5, 1.05], ['armR', 1, -.3, 1.5, 1.05]];
const P = (a, b, ra, rb, bone, reg = 0) => ({ a, b, ra, rb, bone, reg });
// Skins to choose from in the menu. Colours are light values, not screen values. sv: stripe frequency, from, to, strength.
// need: bosses beaten in total, over all lives and places, before the skin can be worn. Keep the order: the saved choice is an index.
export const SKINS = [
  { id: 'classic', name: 'KLASSISK', base: [.36, .31, .14], belly: [.70, .60, .40], crest: [.36, .15, .07], stripe: [.05, .045, .03], sv: [6.3, -.55, .25, .92], eye: [1.5, .62, .03] },
  { id: 'blood', name: 'BLODRØD', base: [.42, .045, .035], belly: [.62, .42, .32], crest: [.10, .015, .015], stripe: [.035, .008, .008], sv: [6.3, -.55, .25, .95], eye: [1.7, 1.3, .15] },
  { id: 'night', need: 1, name: 'NATSORT', base: [.04, .04, .055], belly: [.15, .14, .19], crest: [.2, .03, .26], stripe: [.17, .03, .24], sv: [5.2, -.6, .3, .8], eye: [2.2, .08, .08], gloss: .5 },
  { id: 'ice', name: 'ISHVID', base: [.70, .77, .82], belly: [.9, .9, .88], crest: [.32, .52, .7], stripe: [.27, .42, .6], sv: [6.3, -.5, .3, .85], eye: [.15, 1.4, 2.1] },
  { id: 'toxic', name: 'GIFTGRØN', base: [.22, .58, .05], belly: [.75, .7, .14], crest: [.04, .2, .04], stripe: [.015, .035, .015], sv: [8, -.6, .25, 1], eye: [2.1, .25, 1.6] },
  { id: 'lava', need: 5, name: 'LAVA', base: [.045, .035, .035], belly: [.11, .06, .045], crest: [.3, .05, .02], stripe: [.5, .12, .012], sv: [9, -.9, .0, 1], eye: [2.4, 1.1, .1], glow: .9 },
  { id: 'gold', need: 3, name: 'GULD', base: [.72, .54, .11], belly: [.9, .8, .42], crest: [.6, .36, .06], stripe: [.45, .28, .05], sv: [6.3, -.5, .3, .6], eye: [.25, 1.7, .6], gloss: .45 },
  { id: 'tiger', need: 2, name: 'TIGER', base: [.82, .35, .045], belly: [.86, .8, .7], crest: [.78, .3, .04], stripe: [.018, .016, .016], sv: [9.5, -.75, .2, 1], eye: [.5, 1.7, .3] }];

function geometry() {
  const prims = [
    P([0, 1.55, -.3], [0, 1.6, .5], .52, .58, 0), P([0, 1.6, .5], [0, 1.75, 1.15], .58, .44, 1),
    P([0, 1.75, 1.15], [0, 2.36, 1.55], .40, .30, 2), P([0, 2.45, 1.6], [0, 2.5, 2.05], .30, .27, 3),
    P([0, 2.5, 2.05], [0, 2.44, 2.68], .23, .15, 3), P([.19, 2.72, 1.84], [.18, 2.68, 2.14], .085, .05, 3), P([-.19, 2.72, 1.84], [-.18, 2.68, 2.14], .085, .05, 3), P([.09, 2.53, 2.58], [.09, 2.52, 2.63], .05, .04, 3), P([-.09, 2.53, 2.58], [-.09, 2.52, 2.63], .05, .04, 3),
    P([.23, 2.42, 1.66], [.21, 2.3, 1.84], .13, .09, 3), P([-.23, 2.42, 1.66], [-.21, 2.3, 1.84], .13, .09, 3), P([0, 1.42, .0], [0, 1.45, .75], .44, .42, 0),
    P([0, 1.55, -.3], [0, 1.5, -1.3], .46, .32, 5), P([0, 1.5, -1.3], [0, 1.42, -2.3], .32, .2, 6), P([0, 1.42, -2.3], [0, 1.36, -3.7], .2, .04, 7)];
  for (const s of [1, -1]) {
    const L = s > 0 ? 8 : 11;
    prims.push(P([.4 * s, 1.5, .05], [.44 * s, .9, .3], .33, .2, L), P([.44 * s, .9, .3], [.44 * s, .34, -.12], .17, .1, L + 1),
      P([.44 * s, .34, -.12], [.44 * s, .15, .1], .1, .1, L + 2), P([.3 * s, 1.5, 1.05], [.36 * s, 1.22, 1.28], .09, .055, s > 0 ? 14 : 15),
      P([.44 * s, 1.0, .24], [.44 * s, .62, .0], .16, .1, L + 1), P([.36 * s, 1.22, 1.28], [.37 * s, 1.15, 1.4], .05, .04, s > 0 ? 14 : 15));
    for (let k = -1; k <= 1; k++) prims.push(P([.44 * s, .16, .08], [.44 * s + k * .15, .075, .44 - Math.abs(k) * .05], .085, .06, L + 2));
  }
  const B = buildBody(prims, .055, .13, .1);
  const J = buildBody([P([0, 2.19, 1.7], [0, 2.17, 2.56], .17, .1, 4), P([0, 2.12, 1.75], [0, 2.02, 1.95], .14, .1, 4)], .05, .08, .1);
  const base = B.pos.length / 3, jawFrom = base;
  for (let i = 0; i < J.pos.length / 3; i++) { B.pos.push(J.pos[i * 3], J.pos[i * 3 + 1], J.pos[i * 3 + 2]); B.nor.push(J.nor[i * 3], J.nor[i * 3 + 1], J.nor[i * 3 + 2]); B.bones.push(4, 0, 0, 0); B.wts.push(1, 0, 0, 0); B.reg.push(0); }
  for (const i of J.idx) B.idx.push(base + i);
  const softEnd = B.pos.length / 3;
  const tooth = new THREE.ConeGeometry(.028, .13, 5), claw = new THREE.ConeGeometry(.045, .2, 5), spine = new THREE.ConeGeometry(.07, .2, 4), eye = new THREE.SphereGeometry(.05, 8, 6);
  for (const s of [1, -1]) {
    for (let k = 0; k < 9; k++) {
      const t = k / 8, z = 1.98 + t * .66, x = (.215 - t * .09) * s;
      addPart(B, tooth, mat(x, 2.285 - t * .0 + (k % 2) * .01, z, Math.PI, 0, s * .12, 1, 1 + (k % 3) * .25), 3, 2);
      if (k < 8) addPart(B, tooth, mat(x * .88, 2.29, z + .03, 0, 0, -s * .1, .85, .8 + (k % 2) * .3), 4, 2);
    }
    for (let k = -1; k <= 1; k++) addPart(B, claw, mat(.44 * s + k * .15, .075, .5 - Math.abs(k) * .05, Math.PI / 2 + .25, 0, 0), s > 0 ? 10 : 13, 2);
    addPart(B, claw, mat(.37 * s, 1.11, 1.44, Math.PI / 2 + .9, 0, 0, .6), s > 0 ? 14 : 15, 2);
    addPart(B, eye, mat(.222 * s, 2.61, 2.02, 0, 0, 0, 1.25), 3, 3); addPart(B, eye, mat(.262 * s, 2.61, 2.03, 0, 0, 0, .5, .95, .32), 3, 5);
  }
  for (let k = 0; k < 22; k++) {
    const z = 1.45 - k * .2, bone = z > 1.15 ? 2 : z > .5 ? 1 : z > -.4 ? 0 : z > -1.3 ? 5 : z > -2.3 ? 6 : 7;
    const y = z > 1.15 ? 2.12 + (z - 1.15) * 1.45 : z > .5 ? 2.2 - (1.15 - z) * .05 : z > -.3 ? 2.14 - (.5 - z) * .1 : 2.02 - (-.3 - z) * .19;
    addPart(B, spine, mat(0, y - .01, z, -.5, 0, 0, 1.25 - k * .04, 1.7 - k * .055), bone, 1);
  }
  const N = B.pos.length / 3, col = new Float32Array(N * 3), blood = new Float32Array(N), skin = new Float32Array(N), pal = new Float32Array(N * 3), r = rng(5);
  const hash = (x, y, z) => { const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453; return s - Math.floor(s); };
  for (let i = 0; i < N; i++) {
    const x = B.pos[i * 3], y = B.pos[i * 3 + 1], z = B.pos[i * 3 + 2], ny = B.nor[i * 3 + 1], reg = B.reg[i]; let c;
    if (reg === 2) c = [.86, .8, .62]; else if (reg === 3) c = [1.5, .62, .03]; else if (reg === 5) c = [.01, .01, .01]; else if (reg === 1) c = [.15, .09, .06];
    else {
      const belly = smooth(.15, -.75, ny) * smooth(-2.6, -1, z), back = smooth(.1, .85, ny), crest = smooth(1.75, 2.2, z) * smooth(.1, .8, ny), n = .9 + .2 * hash(Math.round(x * 14), Math.round(y * 14), Math.round(z * 14));
      c = [.36, .31, .14].map((v, k) => ((v * (1 - back * .3) * (1 - crest) + [.36, .15, .07][k] * crest) * (1 - belly) + [.70, .60, .40][k] * belly) * n);
      skin[i] = 1; pal.set([belly, back, crest], i * 3);
      const mouth = (i >= jawFrom && i < softEnd && ny > .45 && z > 1.8) || (i < jawFrom && ny < -.55 && z > 1.82 && y < 2.4);
      if (mouth) { c = [.42, .06, .07]; skin[i] = 0; }
    }
    if (reg === 3) skin[i] = -1; col.set(c, i * 3); blood[i] = reg === 3 || reg === 5 ? 0 : smooth(1.85, 2.3, z) * (reg === 2 ? .8 : 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(B.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(B.nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aBlood', new THREE.BufferAttribute(blood, 1)); g.setAttribute('aSkin', new THREE.BufferAttribute(skin, 1)); g.setAttribute('aPal', new THREE.BufferAttribute(pal, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(B.bones, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(B.wts, 4));
  g.setIndex(B.idx); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.5, -.3), 4.5);
  return g;
}

export class Dino {
  constructor() {
    this.blood = { value: 0 };
    const m = skinMaterial({ blood: this.blood, stripe: [6.3, -.55, .25, .92], stripeCol: [.05, .045, .03], scales: .95 });
    this.mat = m; this.mesh = new THREE.SkinnedMesh(geometry(), m); this.mesh.castShadow = true; this.mesh.frustumCulled = false;
    const bones = BONES.map(b => { const o = new THREE.Bone(); o.name = b[0]; return o; });
    BONES.forEach((b, i) => { const p = b[1] < 0 ? [0, 0, 0] : BONES[b[1]].slice(2); bones[i].position.set(b[2] - p[0], b[3] - p[1], b[4] - p[2]); if (b[1] >= 0) bones[b[1]].add(bones[i]); });
    this.mesh.add(bones[0]); this.mesh.bind(new THREE.Skeleton(bones));
    this.b = Object.fromEntries(bones.map(o => [o.name, o])); this.phase = 0; this.t = 0; this.stepSide = 0;
    this.root = new THREE.Group(); this.root.add(this.mesh);
  }
  setSkin(i) { // picks one of SKINS; 0 is the look the body was painted with
    const k = SKINS[i] || SKINS[0], U = this.mat.userData.U; U.uPal.value = 1; U.uBase.value.set(...k.base); U.uBelly.value.set(...k.belly); U.uCrest.value.set(...k.crest); U.uEye.value.set(...k.eye);
    U.uStripeCol.value.set(...k.stripe); U.uStripe.value.set(...k.sv); U.uGlow.value = k.glow || 0; U.uGloss.value = k.gloss || 0; this.skin = SKINS.indexOf(k);
  }
  // st: {speedN (speed / size), bite 0..1 or -1, roar 0..1 or -1, dead 0..1, turn, air, sprint}
  update(dt, st, onStep) {
    const b = this.b, t = this.t += dt, a = clamp(st.speedN / 3.5, 0, 1), run = clamp(st.speedN / 9, 0, 1);
    const before = Math.sin(this.phase); this.phase += dt * clamp(st.speedN * 1.25, 0, 15) * (st.air ? .3 : 1); const s = Math.sin(this.phase), c = Math.cos(this.phase);
    if (a > .15 && !st.air && before * s <= 0 && onStep) onStep(s > 0 ? 1 : -1);
    for (const k in b) b[k].rotation.set(0, 0, 0);
    const leg = (th, sh, ft, ph, cs) => { th.rotation.x = -ph * (.55 + .25 * run) * a + .08; const lift = Math.max(0, cs) * a; sh.rotation.x = lift * (.8 + .4 * run) + .05; ft.rotation.x = -lift * .6 - Math.max(0, ph) * .25 * a; };
    if (st.air) { for (const sd of ['L', 'R']) { b['thigh' + sd].rotation.x = -.5; b['shin' + sd].rotation.x = .9; b['foot' + sd].rotation.x = -.5; } }
    else { leg(b.thighL, b.shinL, b.footL, s, c); leg(b.thighR, b.shinR, b.footR, -s, -c); }
    b.hips.position.y = 1.55 + Math.abs(s) * .07 * a - .05 * a + Math.sin(t * 1.6) * .012; b.hips.rotation.z = s * .05 * a; b.hips.rotation.y = s * .09 * a; b.hips.rotation.x = .1 * run;
    b.chest.rotation.y = -s * .1 * a + Math.sin(t * .7) * .03; b.chest.rotation.x = Math.sin(t * 1.6) * .015;
    b.neck.rotation.y = -s * .04 * a + Math.sin(t * .53) * .08 * (1 - a) - st.turn * .25; b.neck.rotation.x = -.1 * run + Math.abs(s) * .04 * a;
    b.head.rotation.y = Math.sin(t * .53 + .5) * .1 * (1 - a) - st.turn * .25; b.head.rotation.x = Math.sin(t * .9) * .03; b.jaw.rotation.x = .04 + .14 * run + Math.max(0, Math.sin(t * 1.6)) * .04;
    const sw = (lag, amp) => Math.sin(this.phase - lag) * amp * a + Math.sin(t * 1.1 - lag) * .05 + st.turn * .35;
    b.tail1.rotation.y = sw(.5, .14); b.tail2.rotation.y = sw(1.1, .2); b.tail3.rotation.y = sw(1.8, .28); b.tail1.rotation.x = -.06 - .1 * run; b.tail2.rotation.x = -.05; b.tail3.rotation.x = -.04;
    b.armL.rotation.x = Math.sin(t * 2.1) * .1; b.armR.rotation.x = Math.sin(t * 2.1 + 1) * .1;
    if (st.bite >= 0) {
      const q = st.bite, lunge = Math.sin(Math.min(q * 1.25, 1) * Math.PI);
      b.chest.rotation.x += lunge * .22; b.neck.rotation.x += lunge * .5; b.head.rotation.x -= lunge * .3;
      b.jaw.rotation.x = (q < .4 ? q / .4 : Math.max(0, 1 - (q - .4) / .12)) * .8; b.head.rotation.z = q > .5 ? Math.sin((q - .5) * 40) * .12 * (1 - q) * 2 : 0;
    }
    if (st.roar >= 0) {
      const q = st.roar, e = smooth(0, .14, q) * (1 - smooth(.8, 1, q));
      b.hips.rotation.x -= .22 * e; b.chest.rotation.x -= .2 * e; b.neck.rotation.x -= .38 * e; b.head.rotation.x += .1 * e;
      b.jaw.rotation.x = .85 * e + Math.sin(t * 61) * .03 * e; b.head.rotation.z = Math.sin(t * 27) * .07 * e; b.head.rotation.y = Math.sin(t * 5) * .25 * e;
      b.tail1.rotation.x += .2 * e; b.armL.rotation.z = .5 * e; b.armR.rotation.z = -.5 * e;
    }
    const d = st.dead; this.mesh.rotation.z = d * 1.42; this.mesh.position.y = d * .45;
    if (d > 0) { b.jaw.rotation.x = .5 * d; b.neck.rotation.x = .3 * d; b.thighL.rotation.x = -.6 * d; b.tail2.rotation.y = .5 * d; }
  }
}
