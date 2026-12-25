// Screen finish: glow around bright things, a film-like colour grade and dark corners. Falls back to plain drawing where the device cannot do it.
import * as THREE from 'three';
import { SUN } from './util.js';

const VS = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
export class Post {
  constructor(renderer, samples) {
    this.r = renderer; const x = renderer.extensions;
    this.ok = renderer.capabilities.isWebGL2 && !!(x.get('EXT_color_buffer_half_float') || x.get('EXT_color_buffer_float'));
    this.on = this.ok; this.w = this.h = 0;
    if (!this.ok) return;
    const rt = (s, depth) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: depth, samples: s, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.scene = rt(samples, true); this.ray = rt(0, false); this.sunV = new THREE.Vector3(); this.d = [rt(0, false), rt(0, false), rt(0, false)]; this.u = [rt(0, false), rt(0, false)];
    const mk = (fs, u) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false });
    // Shrinks the picture and keeps only what is brighter than paper white.
    this.mDown = mk(`varying vec2 vUv;uniform sampler2D t;uniform vec2 px;uniform float thr;
      void main(){vec3 c=(texture2D(t,vUv+px*vec2(-1.,-1.)).rgb+texture2D(t,vUv+px*vec2(1.,-1.)).rgb+texture2D(t,vUv+px*vec2(-1.,1.)).rgb+texture2D(t,vUv+px*vec2(1.,1.)).rgb)*.25;
      if(thr>0.){float l=max(c.r,max(c.g,c.b));c*=clamp((l-thr)/(l+.0001),0.,1.);c=min(c,vec3(6.));}
      gl_FragColor=vec4(c,1.);}`, { t: { value: null }, px: { value: new THREE.Vector2() }, thr: { value: 0 } });
    this.mUp = mk(`varying vec2 vUv;uniform sampler2D t,a;uniform vec2 px;
      void main(){vec3 c=(texture2D(t,vUv+px*vec2(-1.,-1.)).rgb+texture2D(t,vUv+px*vec2(1.,-1.)).rgb+texture2D(t,vUv+px*vec2(-1.,1.)).rgb+texture2D(t,vUv+px*vec2(1.,1.)).rgb)*.25;
      gl_FragColor=vec4(c+texture2D(a,vUv).rgb,1.);}`, { t: { value: null }, a: { value: null }, px: { value: new THREE.Vector2() } });
    // Light shafts: bright sky near the sun is smeared away from it, so buildings cut beams through the haze.
    this.mRay = mk(`varying vec2 vUv;uniform sampler2D t;uniform vec2 sun;uniform float k;
      void main(){vec2 d=(sun-vUv)*.066,p=vUv;vec3 c=vec3(0.);float w=1.;for(int i=0;i<14;i++){c+=texture2D(t,p).rgb*w;p+=d;w*=.92;}gl_FragColor=vec4(c*k*.11,1.);}`, { t: { value: null }, sun: { value: new THREE.Vector2() }, k: { value: 0 } });
    this.mOut = mk(`varying vec2 vUv;uniform sampler2D t,b,ry;uniform float glow;
      void main(){vec3 c=texture2D(t,vUv).rgb+texture2D(b,vUv).rgb*glow+texture2D(ry,vUv).rgb; vec2 q=vUv-.5; c*=1.-dot(q,q)*.6;
      gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      vec3 g=clamp(gl_FragColor.rgb,0.,1.); float l=dot(g,vec3(.3,.59,.11)); g=mix(vec3(l),g,1.12); g=mix(g,g*g*(3.-2.*g),.28); g+=vec3(-.008,.0,.018)*(1.-l)*(1.-l); gl_FragColor.rgb=max(g,0.);
      #include <colorspace_fragment>
      gl_FragColor.rgb+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.;}`, { t: { value: null }, b: { value: null }, ry: { value: null }, glow: { value: .5 } });
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.quad = new THREE.Mesh(new THREE.BufferGeometry(), this.mOut); this.quad.frustumCulled = false;
    this.quad.geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); this.quad.geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  }
  setSize() {
    if (!this.ok) return; const v = this.r.getDrawingBufferSize(new THREE.Vector2()), w = v.x, h = v.y; if (w === this.w && h === this.h) return; this.w = w; this.h = h;
    this.scene.setSize(w, h); const s = (t, k) => t.setSize(Math.max(2, w >> k), Math.max(2, h >> k));
    s(this.ray, 3); s(this.d[0], 2); s(this.d[1], 3); s(this.d[2], 4); s(this.u[0], 3); s(this.u[1], 2);
  }
  pass(m, target) { this.quad.material = m; this.r.setRenderTarget(target); this.r.render(this.quad, this.cam); }
  render(scene, camera) {
    const r = this.r; if (!this.on) { r.setRenderTarget(null); r.render(scene, camera); return; }
    if (!this.w) this.setSize();
    r.setRenderTarget(this.scene);
    if (!this.checked) { this.checked = true; const gl = r.getContext(); if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { this.on = this.ok = false; r.setRenderTarget(null); r.render(scene, camera); return; } }
    r.render(scene, camera);
    const D = this.mDown.uniforms, U = this.mUp.uniforms, d = this.d, u = this.u, px = t => [1 / t.width, 1 / t.height];
    D.t.value = this.scene.texture; D.px.value.set(...px(this.scene)); D.thr.value = .95; this.pass(this.mDown, d[0]);
    D.thr.value = 0; D.t.value = d[0].texture; D.px.value.set(...px(d[0])); this.pass(this.mDown, d[1]);
    D.t.value = d[1].texture; D.px.value.set(...px(d[1])); this.pass(this.mDown, d[2]);
    U.t.value = d[2].texture; U.a.value = d[1].texture; U.px.value.set(...px(d[2])); this.pass(this.mUp, u[0]);
    U.t.value = u[0].texture; U.a.value = d[0].texture; U.px.value.set(...px(u[0])); this.pass(this.mUp, u[1]);
    { const v = this.sunV.copy(SUN).multiplyScalar(1000).add(camera.position).project(camera), R = this.mRay.uniforms, front = this.sunV.copy(SUN).dot(camera.getWorldDirection(new THREE.Vector3())) > 0;
      R.t.value = d[0].texture; R.sun.value.set(v.x * .5 + .5, v.y * .5 + .5); R.k.value = front ? Math.max(0, Math.min(1, 2.2 - Math.max(Math.abs(v.x), Math.abs(v.y)))) : 0; this.pass(this.mRay, this.ray); this.mOut.uniforms.ry.value = this.ray.texture; }
    this.mOut.uniforms.t.value = this.scene.texture; this.mOut.uniforms.b.value = u[1].texture; this.pass(this.mOut, null);
  }
}
