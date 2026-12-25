// Everything that comes in numbers: people, cars, blood, sparks and bullet trails. Each kind is one draw call.
import * as THREE from 'three';
import { SUN, SUN_GLSL, SKY_GLSL } from './util.js';
import { W, G3 } from './worlds.js';

function boxes(list) { // [x,y,z,w,h,d, extra...] -> merged arrays
  const p = [], n = [], e = [], i = [];
  for (const b of list) {
    const [x, y, z, w, h, d] = b, ex = b.slice(6), g = new THREE.BoxGeometry(w, h, d).translate(x, y, z), k = p.length / 3, P = g.attributes.position, N = g.attributes.normal;
    for (let q = 0; q < P.count; q++) { p.push(P.getX(q), P.getY(q), P.getZ(q)); n.push(N.getX(q), N.getY(q), N.getZ(q)); e.push(...ex); }
    for (const q of g.index.array) i.push(k + q);
  }
  return { p, n, e, i };
}
function shapes(list) { // [geometry, part id, pivot height] -> merged arrays
  const p = [], n = [], e = [], i = [];
  for (const [g, id, pv] of list) {
    const k = p.length / 3, P = g.attributes.position, N = g.attributes.normal;
    for (let q = 0; q < P.count; q++) { p.push(P.getX(q), P.getY(q), P.getZ(q)); n.push(N.getX(q), N.getY(q), N.getZ(q)); e.push(id, pv); }
    for (const q of g.index.array) i.push(k + q);
  }
  return { p, n, e, i };
}
export const fogUniforms = { fogC: { value: new THREE.Color() }, fogD: { value: .004 } };

export class Humans {
  constructor(max) {
    this.max = max; this.n = 0;
    const f = k => new Float32Array(max);
    Object.assign(this, { x: f(), y: f(), z: f(), yaw: f(), ph: f(), pose: f(), sc: f(), kind: new Uint8Array(max), state: new Uint8Array(max), tm: f(), vx: f(), vy: f(), vz: f(), cd: f(), hp: f(), spd: f() });
    // part id: 0 torso, 1 head, 2/3 arms, 4/5 legs, 6 hair or helmet, 7 gun
    const cyl = (a, b, h, n, x, y, sx = 1, sz = 1, hs = 1) => new THREE.CylinderGeometry(a, b, h, n, hs).scale(sx, 1, sz).translate(x, y, 0);
    const B = shapes([[cyl(.2, .15, .64, 7, 0, 1.15, 1.12, .64), 0, 0], [new THREE.SphereGeometry(.135, 8, 6).scale(1, 1.12, 1.03).translate(0, 1.6, 0), 1, 0],
    [cyl(.062, .046, .58, 5, -.27, 1.12, 1, 1, 2), 2, 1.4], [cyl(.062, .046, .58, 5, .27, 1.12, 1, 1, 2), 3, 1.4],
    [cyl(.098, .07, .84, 5, -.11, .44), 4, .84], [cyl(.098, .07, .84, 5, .11, .44), 5, .84], [new THREE.BoxGeometry(.13, .09, .27).translate(-.11, .045, .05), 4, .84], [new THREE.BoxGeometry(.13, .09, .27).translate(.11, .045, .05), 5, .84],
    [new THREE.SphereGeometry(.15, 8, 4, 0, 6.2832, 0, 1.75).scale(1, 1, 1.06).translate(0, 1.615, -.014), 6, 0], [new THREE.BoxGeometry(.06, .09, .62).translate(.27, .86, .22), 7, 1.4]]);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(B.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(B.n, 3)); g.setAttribute('part', new THREE.Float32BufferAttribute(B.e, 2)); g.setIndex(B.i);
    this.A = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.B = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.C = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    for (const a of [this.A, this.B, this.C]) a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iA', this.A); g.setAttribute('iB', this.B); g.setAttribute('iC', this.C);
    const m = new THREE.ShaderMaterial({
      uniforms: { ...fogUniforms, sun: { value: SUN } },
      vertexShader: `attribute vec4 iA,iB;attribute vec3 iC;attribute vec2 part;varying vec3 vC;varying float vF;uniform vec3 sun;
      vec3 rx(vec3 p,float a,float py){float s=sin(a),c=cos(a);p.y-=py;p=vec3(p.x,p.y*c-p.z*s,p.y*s+p.z*c);p.y+=py;return p;}
      float h(float n){return fract(sin(n)*43758.5453);}
      void main(){
        float id=part.x,ph=iB.x,pose=iB.y,kind=iB.w; vec3 p=position,n=normal; float seed=iC.r*91.7+iC.g*37.3+iC.b*11.1;
        float amp=pose>.5&&pose<1.5?1.:.55, s=sin(ph)*amp, a=0.;
        if(id>3.5&&id<5.5) a=(id<4.5?s:-s);
        else if(id>1.5&&id<3.5||id>6.5){ a=(id<2.5?-s:s);
          if(pose>.5&&pose<1.5) a=3.14+(id<2.5?.35:-.35)*sin(ph*2.)+.2;
          if(pose>1.5&&pose<2.5) a=(id<2.5?-1.2:-1.5708); }
        if(pose>3.5){ a=id>3.5&&id<5.5?1.4:(id>1.5?-1.5:0.); }
        if(part.y>0.){p=rx(p,a,part.y);n=rx(n,a,0.);}
        if(id>6.5&&kind<.5)p=vec3(0.,1.,0.);
        if(pose>2.5&&pose<3.5){p=rx(p,ph,.9);n=rx(n,ph,0.);}
        if(pose>3.5){p=rx(p,-1.5708,.12);n=rx(n,-1.5708,0.);}
        p*=iB.z; float sy=sin(iA.w),cy=cos(iA.w);
        p=vec3(p.x*cy+p.z*sy,p.y,-p.x*sy+p.z*cy)+iA.xyz; n=vec3(n.x*cy+n.z*sy,n.y,-n.x*sy+n.z*cy);
        vec3 col=iC, tone=mix(vec3(.78,.52,.38),vec3(.32,.18,.11),h(seed));
        if(id>.5&&id<1.5) col=tone;
        else if(id>1.5&&id<3.5&&(position.y<.95||(kind<.5&&h(seed+5.)>.45&&position.y<1.25))) col=tone;
        else if(id>3.5&&id<5.5&&position.y<.1) col=vec3(.05,.04,.04);
        else if(id>3.5&&id<5.5) col=kind>.5?iC*.8:mix(vec3(.12,.14,.24),vec3(.3,.25,.2),h(seed+3.));
        else if(id>5.5&&id<6.5) col=kind>.5?iC*.6:mix(vec3(.06,.04,.03),vec3(.6,.42,.15),step(.75,h(seed+7.)));
        else if(id>6.5) col=vec3(.03);
        vC=col*(${G3(W.pAmb)}+${G3(W.pSun)}*max(dot(n,sun),0.)+${G3(W.pSky)}*max(n.y,0.));
        vC+=${G3(W.pSun)}*pow(1.-max(dot(n,normalize(cameraPosition-p)),0.),3.)*(.5+.5*dot(n,sun))*.22;
        vec4 mv=viewMatrix*vec4(p,1.); vF=-mv.z; gl_Position=projectionMatrix*mv;}`,
      fragmentShader: `varying vec3 vC;varying float vF;uniform vec3 fogC;uniform float fogD;
      void main(){gl_FragColor=vec4(mix(fogC,vC,exp(-fogD*fogD*vF*vF)),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.geo = g;
    // a long evening shadow under each person, drawn as one soft blot
    const sg = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)); sg.setAttribute('iA', this.A); sg.setAttribute('iB', this.B); this.sgeo = sg;
    const sm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, uniforms: { ...fogUniforms, sun: { value: SUN } },
      vertexShader: `attribute vec4 iA,iB;uniform vec3 sun;varying vec2 vU;varying float vF,vA;
      void main(){vU=uv;vec2 d=-normalize(sun.xz);float lie=step(3.5,iB.y),s=iB.z*(1.-step(2.5,iB.y)*(1.-lie));vA=s>0.?1.:0.;
        vec2 q=d*(position.z+.36)*mix(3.3,1.6,lie)*s+vec2(-d.y,d.x)*position.x*mix(.75,1.5,lie)*s;
        vec4 m=viewMatrix*vec4(iA.x+q.x,iA.y+.03,iA.z+q.y,1.);vF=-m.z;gl_Position=projectionMatrix*m;}`,
      fragmentShader: `varying vec2 vU;varying float vF,vA;uniform vec3 fogC;uniform float fogD;
      void main(){float a=smoothstep(1.,.25,length(vU-.5)*2.)*.4*vA*exp(-fogD*fogD*vF*vF);if(a<.01)discard;gl_FragColor=vec4(.03,.012,.03,a);}` });
    this.shadow = new THREE.Mesh(sg, sm); this.shadow.frustumCulled = false; this.shadow.renderOrder = 1; this.mesh.add(this.shadow);
  }
  commit() {
    const A = this.A.array, B = this.B.array, n = this.n;
    for (let i = 0; i < n; i++) { const k = i * 4; A[k] = this.x[i]; A[k + 1] = this.y[i]; A[k + 2] = this.z[i]; A[k + 3] = this.yaw[i]; B[k] = this.ph[i]; B[k + 1] = this.pose[i]; B[k + 2] = this.state[i] === 9 ? 0 : this.sc[i]; B[k + 3] = this.kind[i]; }
    this.geo.instanceCount = this.sgeo.instanceCount = n; this.A.needsUpdate = this.B.needsUpdate = true;
  }
  color(i, r, g, b) { this.C.array.set([r, g, b], i * 3); this.C.needsUpdate = true; }
}

// One car body for all traffic: a shaped hull, a glass cabin, round wheels and lamps. aM: 0 paint, 1 glass, 2 lamp, 3 trim.
export function carGeometry() {
  const p = [], n = [], c = [], m = [];
  const tri = (A, B, C, col, mt) => {
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2]; let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z); if (l < 1e-7) return;
    x /= l; y /= l; z /= l; for (const P of [A, B, C]) { p.push(...P); n.push(x, y, z); c.push(...col); m.push(mt); }
  };
  const loft = (secs, ring, look) => { // skin stretched over cross-sections that run from the back to the front
    const R = secs.map(ring), K = R[0].length;
    for (let i = 0; i < R.length - 1; i++) for (let k = 0; k < K; k++) { const [col, mt] = look(k, i), A = R[i][k], B = R[i][(k + 1) % K], C = R[i + 1][(k + 1) % K], D = R[i + 1][k]; tri(A, B, C, col, mt); tri(A, C, D, col, mt); }
    const [col, mt] = look(-1, 0), L = R.length - 1; for (let k = 1; k < K - 1; k++) { tri(R[0][0], R[0][k + 1], R[0][k], col, mt); tri(R[L][0], R[L][k], R[L][k + 1], col, mt); }
  };
  const W = [1, 1, 1], G = [.035, .045, .06], T = [.035, .035, .04];
  loft([[-2.2, .68, .46, .80, .06], [-2.08, .88, .30, .93, .08], [-.9, .92, .27, .98, .08], [.75, .92, .27, .96, .08], [1.6, .9, .28, .87, .08], [2.08, .86, .30, .78, .07], [2.2, .66, .46, .66, .05]],
    ([z, w, y0, y1, e]) => [[-w, y0, z], [w, y0, z], [w, y1 - e * 1.3, z], [w - e, y1, z], [-w + e, y1, z], [-w, y1 - e * 1.3, z]], k => k === 0 ? [T, 3] : [W, 0]);
  loft([[-1.72, .8, .9, .95, .02], [-1.12, .8, .9, 1.41, .14], [.2, .8, .9, 1.44, .14], [.98, .82, .9, .96, .02]],
    ([z, w, y0, y1, e]) => [[-w, y0, z], [w, y0, z], [w - e, y1, z], [-w + e, y1, z]], (k, i) => k === 2 && i === 1 ? [W, 0] : [G, 1]);
  const add = (g, col, mt) => { const q = g.index ? g.toNonIndexed() : g, P = q.attributes.position, N = q.attributes.normal; for (let i = 0; i < P.count; i++) { p.push(P.getX(i), P.getY(i), P.getZ(i)); n.push(N.getX(i), N.getY(i), N.getZ(i)); c.push(...col); m.push(mt); } };
  for (const x of [.84, -.84]) for (const z of [1.34, -1.34]) { add(new THREE.CylinderGeometry(.35, .35, .24, 12).rotateZ(Math.PI / 2).translate(x, .35, z), [.03, .03, .035], 3); add(new THREE.CylinderGeometry(.19, .19, .26, 8).rotateZ(Math.PI / 2).translate(x, .35, z), [.42, .42, .45], 3); }
  for (const x of [.56, -.56]) { add(new THREE.BoxGeometry(.44, .15, .08).translate(x, .68, 2.14), [3, 2.6, 1.6], 2); add(new THREE.BoxGeometry(.42, .13, .08).translate(x, .76, -2.16), [2.4, .06, .04], 2); add(new THREE.BoxGeometry(.07, .08, .12).translate(x * 1.72, 1.0, .72), T, 3); }
  add(new THREE.BoxGeometry(1.72, .17, .1).translate(0, .42, 2.19), T, 3); add(new THREE.BoxGeometry(1.72, .17, .1).translate(0, .42, -2.19), T, 3); add(new THREE.BoxGeometry(.6, .13, .06).translate(0, .66, 2.2), T, 3);
  const g = new THREE.BufferGeometry(), f = (a, k) => new THREE.Float32BufferAttribute(a, k); g.setAttribute('position', f(p, 3)); g.setAttribute('normal', f(n, 3)); g.setAttribute('color', f(c, 3)); g.setAttribute('aM', f(m, 1)); return g;
}
export function carMaterial() { // paint and glass mirror the evening sky; a burnt-out wreck mirrors nothing
  const mt = new THREE.MeshLambertMaterial({ vertexColors: true });
  mt.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aM;varying float vM,vWr;')
      .replace('#include <color_vertex>', '#include <color_vertex>\nvM=aM;vWr=0.;\n#ifdef USE_INSTANCING_COLOR\nvWr=step(dot(instanceColor.rgb,vec3(1.)),.3);if(aM>.5)vColor.rgb=color.rgb*(1.-vWr*.85);\n#endif');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vM,vWr;\n' + SUN_GLSL + SKY_GLSL)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { vec3 Vv=normalize(vViewPosition); float fr=pow(1.-max(dot(normal,Vv),0.),4.); vec3 rd=inverseTransformDirection(reflect(-Vv,normal),viewMatrix); rd.y=abs(rd.y); vec3 sk=min(skyCol(normalize(rd)),vec3(1.5));
        float paint=step(vM,.5),glass=step(.5,vM)*step(vM,1.5),lamp=step(1.5,vM)*step(vM,2.5);
        totalEmissiveRadiance+=(sk*(paint*(.05+.55*fr)+glass*(.22+.78*fr))+vColor.rgb*lamp*.9)*(1.-vWr); }`);
  };
  return mt;
}

export class Particles {
  constructor(max, additive, pxU) {
    this.max = max; this.i = 0; this.p = new Float32Array(max * 3); this.v = new Float32Array(max * 3); this.c = new Float32Array(max * 4); this.s = new Float32Array(max * 2); this.life = new Float32Array(max); this.grav = new Float32Array(max); this.grow = new Float32Array(max);
    const g = new THREE.BufferGeometry(); this.aP = new THREE.BufferAttribute(this.p, 3); this.aC = new THREE.BufferAttribute(this.c, 4); this.aS = new THREE.BufferAttribute(this.s, 2);
    for (const a of [this.aP, this.aC, this.aS]) a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aP); g.setAttribute('col', this.aC); g.setAttribute('sz', this.aS);
    this.mesh = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { px: pxU },
      vertexShader: 'attribute vec4 col;attribute vec2 sz;varying vec4 vC;uniform float px;void main(){vC=col;vec4 m=modelViewMatrix*vec4(position,1.);gl_PointSize=min(sz.x*px/max(-m.z,.1),px*.5);gl_Position=projectionMatrix*m;if(col.a<=0.)gl_Position=vec4(2.,2.,2.,1.);}',
      fragmentShader: `varying vec4 vC;void main(){float d=length(gl_PointCoord-.5)*2.;${additive ? 'float a=pow(max(1.-d,0.),1.5);if(a<.01)discard;gl_FragColor=vec4(vC.rgb,vC.a*a);' : `float hard=step(.93,vC.a),a=mix(smoothstep(1.,.15,d),smoothstep(1.,.8,d),hard);if(a<.01)discard;
      vec2 q=gl_PointCoord*2.-1.;float nz=sqrt(max(1.-d*d,0.));vec3 nn=vec3(q.x,-q.y,nz);float df=.72+.38*max(dot(nn,normalize(vec3(-.5,.6,.6))),0.),sp=pow(max(dot(nn,normalize(vec3(-.35,.5,.8))),0.),70.);
      gl_FragColor=vec4(vC.rgb*mix(1.,df,hard)+vec3(1.,.75,.6)*sp*hard*.2,vC.a*a);`}
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` }));
    this.mesh.frustumCulled = false; this.onLand = null; this.alive = 0;
  }
  add(x, y, z, vx, vy, vz, r, g, b, a, size, life, grav = 1, grow = 0) {
    const i = this.i; this.i = (i + 1) % this.max;
    this.p.set([x, y, z], i * 3); this.v.set([vx, vy, vz], i * 3); this.c.set([r, g, b, a], i * 4); this.s[i * 2] = size; this.s[i * 2 + 1] = life; this.life[i] = life; this.grav[i] = grav; this.grow[i] = grow;
  }
  update(dt, floor) {
    const { p, v, c, life, max } = this; let alive = 0;
    for (let i = 0; i < max; i++) {
      if (life[i] <= 0) continue; alive++;
      life[i] -= dt; const k = i * 3;
      if (life[i] <= 0) { c[i * 4 + 3] = 0; continue; }
      v[k + 1] -= 22 * this.grav[i] * dt; p[k] += v[k] * dt; p[k + 1] += v[k + 1] * dt; p[k + 2] += v[k + 2] * dt; this.s[i * 2] += this.grow[i] * dt;
      if (this.grav[i] > 0 && p[k + 1] < .25 && v[k + 1] < 0) { const f = floor(p[k], p[k + 2]); if (p[k + 1] < f + .04) { if (this.onLand) this.onLand(p[k], f, p[k + 2], this.s[i * 2]); life[i] = 0; c[i * 4 + 3] = 0; continue; } }
      const q = life[i] / this.s[i * 2 + 1]; if (q < .35) c[i * 4 + 3] *= Math.pow(.02, dt / (this.s[i * 2 + 1] * .35));
    }
    this.alive = alive; this.aP.needsUpdate = this.aC.needsUpdate = this.aS.needsUpdate = true;
  }
}

export class Decals { // blood pools that stay on the ground
  constructor(max) {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    for (let v = 0; v < 4; v++) { // four splat shapes in a 2x2 sheet
      const ox = (v % 2) * 64 + 32, oy = (v >> 1) * 64 + 32; g.fillStyle = '#fff';
      for (let k = 0; k < 22; k++) { const a = Math.random() * 6.28, d = Math.pow(Math.random(), 1.6) * 20, r = k < 4 ? 11 + Math.random() * 6 : 1.5 + Math.random() * 5 * (1 - d / 24); g.beginPath(); g.arc(ox + Math.cos(a) * d, oy + Math.sin(a) * d, r, 0, 7); g.fill(); }
    }
    const t = new THREE.CanvasTexture(c); this.max = max; this.i = 0;
    const geo = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)); this.A = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.B = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2); geo.setAttribute('iA', this.A); geo.setAttribute('iB', this.B); geo.instanceCount = 0; this.geo = geo;
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, uniforms: { map: { value: t }, ...fogUniforms },
      vertexShader: 'attribute vec4 iA;attribute vec2 iB;varying vec2 vU;varying float vF;varying vec3 vW;void main(){float s=sin(iB.x),c=cos(iB.x);vec3 p=position*iA.w;p=vec3(p.x*c+p.z*s,0.,-p.x*s+p.z*c)+iA.xyz;vW=p;float v=iB.y;vU=uv*.5+vec2(mod(v,2.),floor(v/2.))*.5;vec4 m=viewMatrix*vec4(p,1.);vF=-m.z;gl_Position=projectionMatrix*m;}',
      fragmentShader: `uniform sampler2D map;uniform vec3 fogC;uniform float fogD;varying vec2 vU;varying float vF;varying vec3 vW;${SUN_GLSL}${SKY_GLSL}
      void main(){float a=texture2D(map,vU).r;if(a<.5)discard;vec3 v=normalize(cameraPosition-vW);float fr=.03+.97*pow(1.-max(v.y,0.),4.);vec3 col=vec3(.13,.003,.005)*(1.-fr)+min(skyCol(reflect(-v,vec3(0.,1.,0.))),vec3(1.3))*fr*.7;
      gl_FragColor=vec4(mix(fogC,col,exp(-fogD*fogD*vF*vF)),.92);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 1;
  }
  add(x, y, z, size) { const i = this.i; this.i = (i + 1) % this.max; this.A.array.set([x, y + .02, z, size], i * 4); this.B.array.set([Math.random() * 6.28, Math.floor(Math.random() * 4)], i * 2); this.geo.instanceCount = Math.min(this.max, this.geo.instanceCount + 1); this.A.needsUpdate = this.B.needsUpdate = true; }
}

export class Tracers {
  constructor(max) {
    this.max = max; this.p = new Float32Array(max * 6); this.life = new Float32Array(max); this.i = 0; this.live = 0;
    const g = new THREE.BufferGeometry(); this.a = new THREE.BufferAttribute(this.p, 3); this.a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', this.a);
    this.mesh = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: new THREE.Color(3, 1.6, .5), transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false })); this.mesh.frustumCulled = false;
  }
  add(ax, ay, az, bx, by, bz) { const i = this.i; this.i = (i + 1) % this.max; this.p.set([ax, ay, az, bx, by, bz], i * 6); this.life[i] = .07; this.live = 1; }
  update(dt) { if (!this.live) return; let any = 0; for (let i = 0; i < this.max; i++) if (this.life[i] > 0) { this.life[i] -= dt; if (this.life[i] <= 0) this.p.fill(0, i * 6, i * 6 + 6); else any = 1; } this.live = any; this.a.needsUpdate = true; }
}
