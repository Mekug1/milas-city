// The dragon boss: built with the same body generator as the dinosaur, plus wings.
import * as THREE from 'three';
import { buildBody, addPart, mat, clamp, smooth } from './util.js';
import { skinMaterial } from './skin.js';

const BONES = [
  ['hips', -1, 0, 1.7, -1], ['chest', 0, 0, 1.75, 0], ['neck1', 1, 0, 1.9, 1.1], ['neck2', 2, 0, 2.9, 2], ['head', 3, 0, 3.5, 2.6], ['jaw', 4, 0, 3.36, 2.66],
  ['tail1', 0, 0, 1.7, -1.2], ['tail2', 6, 0, 1.5, -2.5], ['tail3', 7, 0, 1.3, -4],
  ['FLu', 1, .6, 1.6, .8], ['FLl', 9, .75, .85, 1], ['FRu', 1, -.6, 1.6, .8], ['FRl', 11, -.75, .85, 1],
  ['BLu', 0, .6, 1.6, -.9], ['BLl', 13, .8, .9, -.6], ['BRu', 0, -.6, 1.6, -.9], ['BRl', 15, -.8, .9, -.6],
  ['wL1', 1, .5, 2.2, .6], ['wL2', 17, 2.6, 2.6, .5], ['wR1', 1, -.5, 2.2, .6], ['wR2', 19, -2.6, 2.6, .5]];
const P = (a, b, ra, rb, bone, reg = 0) => ({ a, b, ra, rb, bone, reg });
function rod(B, a, b, r0, r1, bone, reg) { // a tapered stick between two points
  const A = new THREE.Vector3(...a), D = new THREE.Vector3(...b).sub(A), len = D.length(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), D.clone().normalize());
  addPart(B, new THREE.CylinderGeometry(r1, r0, len, 6), new THREE.Matrix4().compose(A.clone().addScaledVector(D, .5), q, new THREE.Vector3(1, 1, 1)), bone, reg);
}
function geometry() {
  const prims = [P([0, 1.7, -1], [0, 1.8, .9], .6, .72, 0), P([0, 1.8, .2], [0, 1.85, 1.1], .7, .5, 1), P([0, 1.9, 1.1], [0, 2.9, 2], .44, .32, 2), P([0, 2.9, 2], [0, 3.5, 2.6], .32, .27, 3),
  P([0, 3.56, 2.6], [0, 3.5, 3.55], .31, .17, 4), P([.19, 3.78, 2.85], [.19, 3.78, 2.9], .09, .08, 4), P([-.19, 3.78, 2.85], [-.19, 3.78, 2.9], .09, .08, 4),
  P([0, 1.7, -1], [0, 1.5, -2.5], .52, .36, 6), P([0, 1.5, -2.5], [0, 1.3, -4], .36, .2, 7), P([0, 1.3, -4], [0, 1.1, -6], .2, .04, 8)];
  for (const s of [1, -1]) {
    const f = s > 0 ? 9 : 11, b = s > 0 ? 13 : 15;
    prims.push(P([.6 * s, 1.6, .8], [.75 * s, .85, 1], .3, .17, f), P([.75 * s, .85, 1], [.75 * s, .14, .92], .16, .14, f + 1), P([.75 * s, .14, .92], [.75 * s, .1, 1.3], .13, .1, f + 1),
      P([.6 * s, 1.6, -.9], [.8 * s, .9, -.6], .36, .2, b), P([.8 * s, .9, -.6], [.8 * s, .14, -1], .18, .14, b + 1), P([.8 * s, .14, -1], [.8 * s, .1, -.6], .13, .1, b + 1));
  }
  const B = buildBody(prims, .085, .16, .12), J = buildBody([P([0, 3.3, 2.7], [0, 3.24, 3.45], .16, .09, 5)], .06, .08, .1), base = B.pos.length / 3;
  for (let i = 0; i < J.pos.length / 3; i++) { B.pos.push(J.pos[i * 3], J.pos[i * 3 + 1], J.pos[i * 3 + 2]); B.nor.push(J.nor[i * 3], J.nor[i * 3 + 1], J.nor[i * 3 + 2]); B.bones.push(5, 0, 0, 0); B.wts.push(1, 0, 0, 0); B.reg.push(0); }
  for (const i of J.idx) B.idx.push(base + i);
  const horn = new THREE.ConeGeometry(.09, .9, 6), tooth = new THREE.ConeGeometry(.035, .17, 5), claw = new THREE.ConeGeometry(.06, .3, 5), spine = new THREE.ConeGeometry(.1, .45, 4), eye = new THREE.SphereGeometry(.045, 8, 6);
  for (const s of [1, -1]) {
    addPart(B, horn, mat(.2 * s, 3.95, 2.35, -1.05, 0, -s * .25), 4, 2); addPart(B, horn, mat(.3 * s, 3.62, 2.3, -1.35, 0, -s * .5, .7), 4, 2); addPart(B, eye, mat(.25 * s, 3.68, 3), 4, 3);
    for (let k = 0; k < 8; k++) { const t = k / 7, z = 2.85 + t * .68, x = (.24 - t * .1) * s; addPart(B, tooth, mat(x, 3.36, z, Math.PI, 0, s * .1, 1, 1 + (k % 3) * .3), 4, 2); addPart(B, tooth, mat(x * .85, 3.36, z, 0, 0, 0, .8), 5, 2); }
    for (let k = -1; k <= 1; k++) { addPart(B, claw, mat(.75 * s + k * .1, .07, 1.45, Math.PI / 2 + .2, 0, 0), s > 0 ? 10 : 12, 2); addPart(B, claw, mat(.8 * s + k * .1, .07, -.45, Math.PI / 2 + .2, 0, 0), s > 0 ? 14 : 16, 2); }
    // wing: arm, three fingers and a membrane between them
    const w1 = s > 0 ? 17 : 19, w2 = w1 + 1, S = [.5 * s, 2.2, .6], E = [2.6 * s, 2.6, .5], T = [5.8 * s, 2.3, -.3], F1 = [4.5 * s, 2.1, -1.9], F2 = [2.7 * s, 2, -2.2], Rr = [.45 * s, 1.95, -1.2];
    rod(B, S, E, .15, .11, w1, 0); rod(B, E, T, .11, .03, w2, 0); rod(B, E, F1, .08, .02, w2, 0); rod(B, E, F2, .08, .02, w1, 0); addPart(B, claw, mat(E[0], E[1] + .15, E[2] + .2, .8, 0, 0, 1.2), w1, 2);
    const k = B.pos.length / 3, V = [[S, w1], [E, w1], [T, w2], [F1, w2], [F2, w1], [Rr, 0]]; for (const [v, bone] of V) { B.pos.push(...v); B.nor.push(0, 1, 0); B.bones.push(bone, 0, 0, 0); B.wts.push(1, 0, 0, 0); B.reg.push(4); }
    for (const t of [[0, 1, 5], [1, 4, 5], [1, 3, 4], [1, 2, 3]]) B.idx.push(k + t[0], k + t[1], k + t[2]);
  }
  for (let k = 0; k < 30; k++) { const z = 2.4 - k * .27, bone = z > 2 ? 3 : z > 1.1 ? 2 : z > 0 ? 1 : z > -1.2 ? 0 : z > -2.5 ? 6 : z > -4 ? 7 : 8, y = z > 2 ? 3.2 + (z - 2) * .9 : z > 1.1 ? 2.3 + (z - 1.1) : z > -1 ? 2.42 - (1.1 - z) * .04 : 2.25 - (-1 - z) * .21; addPart(B, spine, mat(0, y, z, -.45, 0, 0, 1 - k * .02, 1.2 - k * .025), bone, 1); }
  const N = B.pos.length / 3, col = new Float32Array(N * 3), skin = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const y = B.pos[i * 3 + 1], z = B.pos[i * 3 + 2], x = B.pos[i * 3], ny = B.nor[i * 3 + 1], reg = B.reg[i]; let c;
    skin[i] = reg === 0 ? 1 : reg === 3 ? -1 : reg === 4 ? .25 : 0;
    if (reg === 2) c = [.75, .68, .5]; else if (reg === 3) c = [3, 1.2, .08]; else if (reg === 1) c = [.05, .02, .02]; else if (reg === 4) c = [.42, .07, .04];
    else { const belly = smooth(.1, -.7, ny) * smooth(-4, -1.5, z), n = .8 + .4 * Math.abs(Math.sin(x * 31 + y * 17 + z * 23)), ember = smooth(.3, .9, Math.sin(z * 4 + y * 2) * .5 + .5) * belly; const back = smooth(.2, .9, ny); c = [.13, .022, .025].map((v, k) => (v * (1 - back * .6) * (1 - belly) + [.42, .09, .03][k] * belly) * n + [1.1, .3, .02][k] * ember * .6); if (i >= base && ny > .4) { c = [.6, .1, .05]; skin[i] = 0; } }
    col.set(c, i * 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(B.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(B.nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aSkin', new THREE.BufferAttribute(skin, 1)); g.setAttribute('aBlood', new THREE.BufferAttribute(new Float32Array(N), 1));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(B.bones, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(B.wts, 4)); g.setIndex(B.idx); return g;
}
export class Dragon {
  constructor() {
    this.mesh = new THREE.SkinnedMesh(geometry(), skinMaterial({ side: THREE.DoubleSide, stripe: [3.1, .1, .8, .7], stripeCol: [.02, .012, .014] })); this.mesh.castShadow = true; this.mesh.frustumCulled = false;
    const bones = BONES.map(b => { const o = new THREE.Bone(); o.name = b[0]; return o; });
    BONES.forEach((b, i) => { const p = b[1] < 0 ? [0, 0, 0] : BONES[b[1]].slice(2); bones[i].position.set(b[2] - p[0], b[3] - p[1], b[4] - p[2]); if (b[1] >= 0) bones[b[1]].add(bones[i]); });
    this.mesh.add(bones[0]); this.mesh.bind(new THREE.Skeleton(bones)); this.b = Object.fromEntries(bones.map(o => [o.name, o])); this.root = new THREE.Group(); this.root.add(this.mesh); this.t = 0; this.ph = 0; this.fly = 0;
  }
  // st: {speedN, fly 0..1, jaw 0..1, look (yaw towards target, relative), pitch (head down +), bite 0..1 or -1, dead 0..1}
  update(dt, st) {
    const b = this.b, t = this.t += dt; this.ph += dt * clamp(st.speedN * 1.6, 0, 10); this.fly += (st.fly - this.fly) * Math.min(1, dt * 4); const f = this.fly, a = clamp(st.speedN / 2, 0, 1) * (1 - f), s = Math.sin(this.ph), c = Math.cos(this.ph);
    for (const k in b) b[k].rotation.set(0, 0, 0);
    const leg = (u, l, ph, cs) => { u.rotation.x = -ph * .5 * a + f * .7; l.rotation.x = Math.max(0, cs) * .8 * a + f * .8; };
    leg(b.FLu, b.FLl, s, c); leg(b.BRu, b.BRl, s, c); leg(b.FRu, b.FRl, -s, -c); leg(b.BLu, b.BLl, -s, -c);
    b.hips.position.y = 1.7 + Math.abs(s) * .05 * a + Math.sin(t * 1.3) * .02; b.hips.rotation.y = s * .06 * a; b.chest.rotation.y = -s * .08 * a;
    const flap = Math.sin(t * (4 + f * 3)), fold = 1 - f;
    b.wL1.rotation.set(0, 1.05 * fold, .45 * fold + flap * (.12 * fold + .65 * f)); b.wL2.rotation.set(0, 1.5 * fold, Math.sin(t * (4 + f * 3) - .9) * .5 * f - .2 * fold);
    b.wR1.rotation.set(0, -1.05 * fold, -.45 * fold - flap * (.12 * fold + .65 * f)); b.wR2.rotation.set(0, -1.5 * fold, -Math.sin(t * (4 + f * 3) - .9) * .5 * f + .2 * fold);
    const ly = clamp(st.look, -1.3, 1.3), lp = clamp(st.pitch, -.5, .9);
    b.neck1.rotation.set(lp * .45 + f * .5, ly * .4 + Math.sin(t * .6) * .06, 0); b.neck2.rotation.set(lp * .35 + f * .3, ly * .35, 0); b.head.rotation.set(lp * .2 - .1, ly * .25, Math.sin(t * 17) * .05 * st.jaw);
    b.jaw.rotation.x = .05 + st.jaw * .8;
    const sw = (lag, amp) => Math.sin(this.ph - lag) * amp * a + Math.sin(t * .9 - lag) * (.1 + .1 * f) - ly * .2; b.tail1.rotation.y = sw(.5, .15); b.tail2.rotation.y = sw(1.2, .22); b.tail3.rotation.y = sw(1.9, .3); b.tail1.rotation.x = -.05 + f * .15;
    if (st.bite >= 0) { const l = Math.sin(Math.min(st.bite * 1.3, 1) * Math.PI); b.neck1.rotation.x += l * .7; b.neck2.rotation.x += l * .4; b.head.rotation.x -= l * .5; b.jaw.rotation.x = (st.bite < .45 ? st.bite / .45 : Math.max(0, 1 - (st.bite - .45) / .1)) * .9; }
    const d = st.dead; this.mesh.rotation.z = d * 1.35; this.mesh.position.y = d * .5; if (d > 0) { b.neck1.rotation.x = .6 * d; b.jaw.rotation.x = .6 * d; b.wL1.rotation.z = -.4 * d; b.wR1.rotation.z = .9 * d; }
  }
}
