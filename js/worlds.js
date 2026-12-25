// Milas City: the places you can travel to. Each place is a set of colours, light, building rules and weather
// that the city builder and the shaders read once, when the world is built. Travelling reloads the page.
import * as THREE from 'three';

const CITY = {
  id: 'city', name: 'MILAS CITY', tag: 'Storbyen ved solnedgang. Her begynder det hele.',
  sun: [-.62, .42, .66], exp: 1.05,
  sky: { hor: [1, .42, .17], mid: [.62, .20, .20], top: [.16, .13, .22], glow: [1, .5, .2] },
  cloudA: [.24, .10, .14], cloudB: [1.25, .48, .22], cloudLo: .5, cloudK: .85, disc: [1.6, .8, .35], stars: 0,
  fog: [.62, .26, .17], fogD: .0046,
  hemiSky: [.85, .52, .56], hemiGround: [.24, .16, .24], hemiI: 1.45, sunCol: [1, .58, .3], sunI: 4.2,
  pAmb: [.50, .36, .40], pSun: [1.65, .95, .55], pSky: [.10, .12, .2],          // light on people
  walls: null, glassShare: 1, hMin: 9, hMax: 78, roof: [.16, .13, .14],
  park: .12, dock: 0, parkTrees: 16, streetTrees: 5, tree: 'mix', palm: .35, landmark: 'statue',
  pave: [.40, .35, .33], grass: [.16, .20, .07], plaza: [.52, .38, .32], curb: [.3, .27, .26], gk: 1, gVar: 1, tiles: 1,
  road: [.115, .10, .105], marks: 1, wet: 1, wetD: .35,
  water: [.05, .07, .08], waterRef: 1, waterN: 0,
  far: { type: 'city' }, night: 1, lamp: 1, weather: null
};
const LIST = [
  CITY,
  { id: 'havn', name: 'HAVNEN', tag: 'Containere, kraner og regn. Kasserne er fulde af havnearbejdere.',
    sun: [-.3, .6, .74], exp: 1.08,
    sky: { hor: [.60, .66, .68], mid: [.36, .43, .49], top: [.17, .22, .28], glow: [.35, .36, .34] },
    cloudA: [.13, .16, .19], cloudB: [.62, .68, .72], cloudLo: .18, cloudK: .95, disc: [0, 0, 0],
    fog: [.40, .46, .49], fogD: .0055,
    hemiSky: [.62, .72, .80], hemiGround: [.22, .24, .25], hemiI: 1.7, sunCol: [.82, .88, .95], sunI: 2.1,
    pAmb: [.50, .55, .60], pSun: [.75, .80, .88], pSky: [.14, .17, .2],
    walls: ['#7d3b2c', '#5d6f78', '#8a8f8c', '#39566a', '#a3572f', '#6b6f66', '#8f4634', '#4e5a5e'], glassShare: .35, hMin: 7, hMax: 34, roof: [.13, .14, .15],
    park: 0, dock: .4, streetTrees: 2, palm: 0, landmark: 'lighthouse',
    pave: [.36, .37, .38], plaza: [.42, .42, .42], curb: [.27, .28, .29],
    road: [.10, .105, .11], wet: 2.1, wetD: .3, water: [.035, .06, .07],
    far: { type: 'city', col: [.25, .30, .33] }, night: .9, lamp: .9, weather: 'rain' },
  { id: 'jungle', name: 'JUNGLEN', tag: 'Hytter og templer under tætte træer. Tågen skjuler soldaterne.',
    sun: [.35, .72, .5], exp: 1.02,
    sky: { hor: [.80, .88, .60], mid: [.42, .64, .50], top: [.13, .32, .36], glow: [.8, .8, .4] },
    cloudA: [.25, .34, .26], cloudB: [1.0, 1.05, .8], cloudLo: .42, cloudK: .8, disc: [1.5, 1.4, .9],
    fog: [.40, .52, .34], fogD: .0078,
    hemiSky: [.62, .82, .55], hemiGround: [.17, .22, .10], hemiI: 1.5, sunCol: [1, .95, .68], sunI: 3.3,
    pAmb: [.40, .48, .34], pSun: [1.3, 1.2, .8], pSky: [.10, .18, .10],
    walls: ['#6b4a2a', '#84613a', '#5a5a3c', '#8d7a55', '#4f3a24', '#77704a'], glassShare: 0, hMin: 5, hMax: 15, roof: [.25, .19, .09],
    park: .5, parkTrees: 17, streetTrees: 7, tree: 'jungle', landmark: 'temple',
    pave: [.27, .25, .14], grass: [.11, .21, .06], plaza: [.33, .33, .25], curb: [.2, .17, .1], tiles: .25,
    road: [.21, .14, .08], marks: 0, wet: 1.4, wetD: .5, water: [.05, .08, .04],
    far: { type: 'hills', col: [.22, .36, .22], col2: [.30, .46, .28] }, night: .35, lamp: .4, weather: 'spores' },
  { id: 'desert', name: 'ØRKENEN', tag: 'Brændende sol, sand og en pyramide. Ingen steder at gemme sig.',
    sun: [.28, .86, .42], exp: 1.0,
    sky: { hor: [.98, .84, .60], mid: [.56, .72, .88], top: [.20, .42, .78], glow: [1, .9, .6] },
    cloudA: [.8, .7, .6], cloudB: [1.3, 1.2, 1.05], cloudLo: .66, cloudK: .5, disc: [2.2, 2.0, 1.6],
    fog: [.86, .70, .48], fogD: .0036,
    hemiSky: [.92, .88, .84], hemiGround: [.55, .42, .28], hemiI: 1.25, sunCol: [1, .94, .8], sunI: 4.4,
    pAmb: [.55, .48, .42], pSun: [1.6, 1.45, 1.15], pSky: [.14, .16, .2],
    walls: ['#c79a66', '#b07f52', '#d9b784', '#9a6b48', '#cdbb9d', '#b98a5e'], glassShare: 0, hMin: 5, hMax: 21, roof: [.62, .48, .32],
    park: .3, parkTrees: 9, streetTrees: 2, tree: 'cactus', landmark: 'pyramid',
    pave: [.60, .47, .33], grass: [.74, .57, .34], plaza: [.66, .52, .36], curb: [.5, .4, .28], gk: .76, gVar: .45, tiles: .5,
    road: [.33, .26, .17], marks: .35, wet: 0, water: [.62, .46, .27], waterRef: .04, waterN: .6,
    far: { type: 'mesa', col: [.74, .47, .30], col2: [.82, .58, .38] }, night: .12, lamp: 0, weather: 'dust' },
  { id: 'sne', name: 'SNEEN', tag: 'Måneskin, frost og et kæmpe juletræ. Blodet ses tydeligt i sneen.',
    sun: [.42, .52, -.6], exp: 1.15,
    sky: { hor: [.20, .30, .52], mid: [.07, .12, .28], top: [.02, .04, .12], glow: [.25, .32, .5] },
    cloudA: [.05, .07, .14], cloudB: [.42, .5, .72], cloudLo: .56, cloudK: .7, disc: [2.2, 2.4, 2.8], stars: 1,
    fog: [.13, .19, .34], fogD: .005,
    hemiSky: [.45, .56, .9], hemiGround: [.34, .38, .5], hemiI: 1.6, sunCol: [.62, .74, 1], sunI: 2.7,
    pAmb: [.36, .42, .62], pSun: [.75, .88, 1.25], pSky: [.12, .16, .3],
    walls: ['#7c2a26', '#b98a2e', '#3f536b', '#b9b6b0', '#5a2f2a', '#8d8f96', '#2f4a44'], glassShare: .5, hMin: 6, hMax: 28, roof: [.80, .84, .92],
    park: .22, parkTrees: 15, streetTrees: 4, tree: 'pine', landmark: 'xmas',
    pave: [.66, .70, .78], grass: [.80, .85, .94], plaza: [.70, .73, .80], curb: [.5, .54, .62], gVar: .3, tiles: .2,
    road: [.40, .44, .52], marks: .12, wet: 1.1, wetD: 1.25, water: [.42, .52, .64], waterRef: .55, waterN: .25,
    far: { type: 'peaks', col: [.16, .21, .36], col2: [.55, .64, .85] }, night: 1.15, lamp: 1, weather: 'snow' }
].map((w, i) => ({ ...CITY, ...w, i, dna: 1 + .25 * i, dmg: 1 + .15 * i }));

// ---------- Which places are open, and which one we are in ----------
const KEY = 'milas-city-worlds';
const state = { open: ['city'], at: 'city', beat: {} };   // beat: bosses beaten in each place, over all lives
// Kept in three places (saved data, this tab, the page address), so travelling still works where saving is switched off.
const take = raw => { try { const s = JSON.parse(raw || '{}'); for (const id of s.open || []) if (LIST.some(w => w.id === id) && !state.open.includes(id)) state.open.push(id); if (s.at) state.at = s.at; for (const k in s.beat || {}) state.beat[k] = Math.max(state.beat[k] || 0, +s.beat[k] || 0); } catch (e) { } };
try { take(localStorage.getItem(KEY)); } catch (e) { }
try { take(sessionStorage.getItem(KEY)); } catch (e) { }
const visit = (/[#&]v=([a-z]+)/.exec(location.hash) || [])[1];   // a friend's game in a place that is not open here: a visit opens nothing
const fromHash = (/[#&]w=([a-z]+)/.exec(location.hash) || [])[1], hashOpen = (/[#&]o=([a-z,]+)/.exec(location.hash) || [])[1];
if (hashOpen) take(JSON.stringify({ open: hashOpen.split(',') }));
const keep = () => { const j = JSON.stringify(state); try { localStorage.setItem(KEY, j); } catch (e) { } try { sessionStorage.setItem(KEY, j); } catch (e) { } };
const isOpen = w => state.open.includes(w.id);
export const W = LIST.find(w => w.id === visit) || LIST.find(w => w.id === (fromHash || state.at) && isOpen(w)) || CITY;
export const visiting = W.id === visit && !isOpen(W);
// Reloads the page into a friend's place and joins their game there.
export function goVisit(id, code) { const w = LIST.find(x => x.id === id); if (!w) return false; try { location.hash = (isOpen(w) ? 'w=' : 'v=') + id + '&j=' + code; } catch (e) { return false; } location.reload(); return true; }
export const need = w => w.i;                       // bosses to beat in the place before, counted over all lives, to open this one
// Called when a boss falls. Returns the place that just opened, if any.
export function bossBeaten(level) {
  if (visiting) return null; state.beat[W.id] = (state.beat[W.id] || 0) + 1; keep(); const next = LIST[W.i + 1]; if (!next || isOpen(next) || state.beat[W.id] < need(next)) return null;
  state.open.push(next.id); keep(); return next;
}
function travel(w) {
  if (!isOpen(w) || w === W) return; state.at = w.id; keep();
  const v = document.createElement('div'); v.id = 'trip'; v.textContent = 'Rejser til ' + w.name + ' …'; document.body.appendChild(v);
  setTimeout(() => { try { location.hash = 'w=' + w.id + '&o=' + state.open.join(','); } catch (e) { } location.reload(); }, 350);
}
// The place picker in the start menu.
export function picker($, click) {
  let shown = W.i; const draw = () => {
    const w = LIST[shown], open = isOpen(w), prev = LIST[shown - 1]; $('plName').textContent = w.name; $('place').classList.toggle('locked', !open);
    $('plTxt').textContent = open ? w.tag + (w.i ? ` DNA ×${String(w.dna).replace('.', ',')}, men hæren slår hårdere.` : '') : `Låst. Nedlæg ${need(w)} ${need(w) === 1 ? 'boss' : 'bosser'} i alt i ${prev.name}. Du har nedlagt ${Math.min(state.beat[prev.id] || 0, need(w))} af ${need(w)}.`;
    const go = $('plGo'); go.hidden = !open || w === W; $('plHere').hidden = w !== W; $('plPrev').disabled = shown === 0; $('plNext').disabled = shown === LIST.length - 1;
    $('plDots').innerHTML = LIST.map((x, k) => `<i class="${k === shown ? 'on' : ''}${isOpen(x) ? '' : ' lock'}"></i>`).join('');
  };
  $('plPrev').addEventListener('click', () => { if (shown > 0) { shown--; click(); draw(); } });
  $('plNext').addEventListener('click', () => { if (shown < LIST.length - 1) { shown++; click(); draw(); } });
  $('plGo').addEventListener('click', () => { click(); travel(LIST[shown]); });
  draw(); return draw;
}
const glsl = a => `vec3(${a.map(n => (+n).toFixed(4)).join(',')})`;
export const G3 = glsl, F1 = n => (+n).toFixed(4);

// ---------- Weather: a box of drifting points that follows the camera ----------
const KINDS = {
  snow: { n: 700, box: 44, fall: 2.6, drift: [.9, 0, .4], sway: 1.2, size: .16, col: [.95, .97, 1], a: .9, streak: 0 },
  rain: { n: 800, box: 40, fall: 26, drift: [3, 0, 1], sway: 0, size: .55, col: [.66, .74, .80], a: .62, streak: 1 },
  dust: { n: 420, box: 52, fall: .25, drift: [6.5, 0, 2.2], sway: 1.6, size: .34, col: [.95, .78, .5], a: .34, streak: 0 },
  spores: { n: 320, box: 40, fall: -.18, drift: [.35, 0, .2], sway: 1.8, size: .15, col: [1.6, 1.7, .6], a: .85, streak: 0 }
};
export function weather(pxU, small) {
  const k = KINDS[W.weather]; if (!k) return null;
  const n = small ? Math.round(k.n * .6) : k.n, p = new Float32Array(n * 3); for (let i = 0; i < p.length; i++) p[i] = Math.random();
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const u = { t: { value: 0 }, px: pxU }, m = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: u, blending: k.col[0] > 1 ? THREE.AdditiveBlending : THREE.NormalBlending,
    vertexShader: `uniform float t,px;varying float a;
      void main(){ vec3 s=position; float B=${F1(k.box)};
        vec3 w=s*B+vec3(${F1(k.drift[0])},${F1(-k.fall)},${F1(k.drift[2])})*t; w.xz+=sin(t*(.4+s.y)+s.zx*40.)*${F1(k.sway)};
        w=mod(w-cameraPosition,B)-B*.5; float d=length(w); w+=cameraPosition;
        vec4 mv=viewMatrix*vec4(w,1.); a=smoothstep(B*.5,B*.32,d)*smoothstep(.6,2.5,d)${W.weather === 'spores' ? '*(.35+.65*sin(t*(1.+s.x*2.)+s.z*30.))' : ''};
        gl_PointSize=min(px*${F1(k.size)}*(.6+.8*s.x)/max(-mv.z,.5),40.); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying float a;
      void main(){ vec2 q=gl_PointCoord-.5; float d=${k.streak ? 'max(abs(q.x)*9.,abs(q.y)*2.)' : 'length(q)*2.'}; float g=clamp(1.-d,0.,1.); gl_FragColor=vec4(${glsl(k.col)},g*a*${F1(k.a)}); }` }));
  m.frustumCulled = false; m.renderOrder = 6; m.tick = dt => { u.t.value += dt; }; return m;
}
try { window.milasWorlds = { LIST, state, W, openAll() { state.open = LIST.map(w => w.id); keep(); }, reset() { state.open = ['city']; state.at = 'city'; state.beat = {}; keep(); }, travel }; } catch (e) { }
