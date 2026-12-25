// Reptile skin for the dinosaur and the dragon: scales, stripes, wet blood, a sun glint and a sky-coloured rim.
import * as THREE from 'three';
import { SUN_GLSL, SKY_GLSL, noiseTexture, rng } from './util.js';

const N = { value: null }, S = { value: null };
function scaleTexture() { // a tiling sheet of reptile scales: red is height (creases are low), green is a tone per scale
  const Z = 256, G = 22, r = rng(11), px = [], py = [], tone = [], d = new Uint8Array(Z * Z * 4), c = Z / G;
  for (let i = 0; i < G * G; i++) { px.push(((i % G) + .15 + r() * .7) * c); py.push(((i / G | 0) + .15 + r() * .7) * c); tone.push(r()); }
  for (let y = 0; y < Z; y++) for (let x = 0; x < Z; x++) {
    const gx = x / c | 0, gy = y / c | 0; let f1 = 1e9, f2 = 1e9, t = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const a = (gx + i + G) % G, b = (gy + j + G) % G, k = a + b * G; let dx = Math.abs(px[k] - x), dy = Math.abs(py[k] - y); if (dx > Z / 2) dx = Z - dx; if (dy > Z / 2) dy = Z - dy;
      const q = Math.hypot(dx, dy); if (q < f1) { f2 = f1; f1 = q; t = tone[k]; } else if (q < f2) f2 = q;
    }
    const e = Math.min(1, (f2 - f1) / (c * .3)), h = e * e * (3 - 2 * e) * (1 - .25 * Math.min(1, f1 / (c * .6))), o = (x + y * Z) * 4; d[o] = h * 255; d[o + 1] = t * 255; d[o + 2] = 0; d[o + 3] = 255;
  }
  const tx = new THREE.DataTexture(d, Z, Z); tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.magFilter = THREE.LinearFilter; tx.minFilter = THREE.LinearMipmapLinearFilter; tx.generateMipmaps = true; tx.anisotropy = 4; tx.needsUpdate = true; return tx;
}
// o: { blood: {value}, stripe: [frequency, from, to, strength], stripeCol: [r,g,b], side, scales: scales per metre factor }
// Geometry needs the attribute aSkin (1 soft skin, 0 horn and teeth, -1 glowing eye); aBlood is optional.
export function skinMaterial(o = {}) {
  N.value ??= noiseTexture(); S.value ??= scaleTexture();
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: o.side ?? THREE.FrontSide });
  const U = { uBlood: o.blood || { value: 0 }, uN: N, uS: S, uSc: { value: o.scales || 1.3 }, uStripe: { value: new THREE.Vector4(...(o.stripe || [0, 0, 1, 0])) }, uStripeCol: { value: new THREE.Vector3(...(o.stripeCol || [0, 0, 0])) },
    uPal: { value: 0 }, uBase: { value: new THREE.Vector3() }, uBelly: { value: new THREE.Vector3() }, uCrest: { value: new THREE.Vector3() }, uEye: { value: new THREE.Vector3() }, uGlow: { value: 0 }, uGloss: { value: 0 } };
  m.userData.U = U; // a chosen skin sets these: with uPal on, the body colours come from the palette instead of the baked ones
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aBlood,aSkin;attribute vec3 aPal;uniform float uBlood;varying vec3 vRest,vRN,vPal;varying float vWet,vSkin;')
      .replace('#include <color_vertex>', '#include <color_vertex>\nvWet=clamp(aBlood*uBlood,0.,1.);vSkin=aSkin;vRest=position;vRN=normal;vPal=aPal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vRest,vRN,vPal;varying float vWet,vSkin;uniform sampler2D uN,uS;uniform float uSc,uPal,uGlow,uGloss;uniform vec4 uStripe;uniform vec3 uStripeCol,uBase,uBelly,uCrest,uEye;
      ${SUN_GLSL}${SKY_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      if(uPal>.5&&vSkin>.5) diffuseColor.rgb=mix(mix(uBase*(1.-vPal.y*.3),uCrest,vPal.z),uBelly,vPal.x);
      vec3 rn=normalize(vRN),an=rn*rn; vec3 rp=vRest*uSc; vec3 fw3=fwidth(rp); float det=1.-smoothstep(.005,.014,max(fw3.x,max(fw3.y,fw3.z)));
      vec4 tx=texture2D(uS,rp.zy)*an.x+texture2D(uS,rp.xz)*an.y+texture2D(uS,rp.xy)*an.z;
      float fb=texture2D(uN,vRest.zy*.11+vRest.x*.07).r, skin=step(.5,vSkin), sc=mix(.8,tx.r,det), tn=mix(.5,tx.g,det);
      float st=smoothstep(.34,.66,sin(vRest.z*uStripe.x+sin(vRest.y*3.)*1.2+vRest.x*1.5+fb*5.)*.5+.5)*smoothstep(uStripe.y,uStripe.z,rn.y)*uStripe.w*skin;
      diffuseColor.rgb=mix(diffuseColor.rgb,uStripeCol,st);
      diffuseColor.rgb*=mix(1.,.6+.4*smoothstep(-.95,.25,rn.y),step(.2,vSkin)); diffuseColor.rgb*=mix(1.,(.5+.55*sc)*(.82+.36*tn)*(.8+.4*fb),skin);
      float wet=smoothstep(.2,.8,vWet+(fb-.5)*1.3*step(.004,vWet));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.26,.006,.008),wet);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { float hh=sc*skin*(1.-wet*.7)*det; vec2 dh=vec2(dFdx(hh),dFdy(hh))*.9; vec3 sx=normalize(dFdx(-vViewPosition)),sy=normalize(dFdy(-vViewPosition));
        vec3 r1=cross(sy,normal),r2=cross(normal,sx); float det=dot(sx,r1)*faceDirection; normal=normalize(abs(det)*normal-sign(det)*(dh.x*r1+dh.y*r2)); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      vec3 Vv=normalize(vViewPosition);
      #if NUM_DIR_LIGHTS > 0
      { vec3 Hh=normalize(directionalLights[0].direction+Vv); float sp=pow(max(dot(normal,Hh),0.),mix(26.,80.,wet))*mix((.10+.16*sc)*(1.+uGloss*4.),.9,wet);
        totalEmissiveRadiance+=directionalLights[0].color*sp*.4;
        vec3 Ld=directionalLights[0].direction; float thin=step(.2,vSkin)*step(vSkin,.3), edge=1.-max(dot(normal,Vv),0.), back=pow(max(dot(Vv,-Ld),0.),2.);
        totalEmissiveRadiance+=directionalLights[0].color*(vec3(.95,.22,.10)*back*edge*edge*.13*step(.5,vSkin)+vColor.rgb*vec3(2.4,.9,.5)*abs(dot(normal,Ld))*thin*.5); }
      #endif
      { float fr=pow(1.-max(dot(normal,Vv),0.),3.); vec3 rd=inverseTransformDirection(reflect(-Vv,normal),viewMatrix); rd.y=abs(rd.y);
        totalEmissiveRadiance+=min(skyCol(normalize(rd)),vec3(1.2))*fr*(.20+.45*wet); }
      if(vSkin<-.5) totalEmissiveRadiance+=mix(vColor.rgb,uEye,uPal)*1.6;
      totalEmissiveRadiance+=uStripeCol*st*uGlow*(1.-wet)*(.7+.6*sc);`);
  };
  return m;
}
