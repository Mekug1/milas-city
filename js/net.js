// Milas City: two players in the same city, as a team.
// One device hosts and runs the whole world. The friend's device sends its own dinosaur and what it bites or roars at,
// and draws the people, cars, army, bosses and buildings that the host sends back. The two devices talk straight to
// each other (WebRTC). A public meeting server (PeerJS) is only used so they can find each other by the code.
// Playing alone never touches any of this: role stays 0 and every helper answers with the local dinosaur.
import * as THREE from 'three';
import { clamp, damp, angDiff, smooth, R } from './util.js';
import { W, visiting, goVisit, bossBeaten } from './worlds.js';

const VER = 3, ABC = 'ABCDEFGHJKLMNPRSTUVXYZ23456789', PRE = 'milas-city-v1-', TAU = Math.PI * 2;
const SND = ['scream', 'squish', 'crunch', 'carSmash', 'buildingHit', 'metal', 'roar'], QUIET = [...SND, 'shot', 'boom', 'collapse'];
const DST = ['dive', 'ground', 'bite', 'breath', 'takeoff', 'strafe', 'hover', 'dead'];
const r1 = v => typeof v === 'number' ? Math.round(v * 10) / 10 : v, r2 = v => typeof v === 'number' ? Math.round(v * 100) / 100 : v;
const to565 = (r, g, b) => (Math.round(clamp(r / 1.1, 0, 1) * 31) << 11) | (Math.round(clamp(g / 1.1, 0, 1) * 63) << 5) | Math.round(clamp(b / 1.1, 0, 1) * 31);
const newCode = () => Array.from({ length: 5 }, () => ABC[Math.floor(Math.random() * ABC.length)]).join('');
const M4 = new THREE.Matrix4(), Qt = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), S1 = new THREE.Vector3(1, 1, 1), tV = new THREE.Vector3(), tS = new THREE.Vector3(), CC = new THREE.Color();

export class Net {
  constructor() {
    this.role = 0;        // 0 alone, 1 host, 2 friend who joined
    this.q = null;        // the other dinosaur
    this.actor = null; this.me = null; this.far = false; this.depth = 0; this.noCredit = false; this.applying = false; this.mute = false; this.heavy = false;
    this.ev = []; this.credit = [0, 0, 0, 0, 0, 0]; this.dm = [0, 0]; this.seq = 0; this.sendT = 0; this.hudT = 0; this.lastSnap = 0; this.waitT = 0; this.level = 0;
    this.peer = null; this.conn = null; this.code = ''; this.status = ''; this.view = 'pick'; this.fd = null;
    let host = ''; try { host = location.hostname; } catch (e) { }
    this.ok = /(^|\.)github\.io$|^localhost$|^127\.0\.0\.1$/.test(host);   // the Claude page cannot reach a friend, so the button stays hidden there
    this.buf = new ArrayBuffer(20000); this.dv = new DataView(this.buf);
  }

  // ---------- Who is the army after? Alone it is always the local dinosaur ----------
  near(x, z) { const p = this.actor ? this.me : this.c.G.p, q = this.q; if (this.role !== 1 || !q || !q.on || q.dead) return p; if (this.c.G.mode !== 'play' || p.dead) return q; return (q.x - x) ** 2 + (q.z - z) ** 2 < (p.x - x) ** 2 + (p.z - z) ** 2 ? q : p; }
  live() { const q = this.q; return this.c.G.mode === 'play' || (this.role === 1 && !!q && q.on && !q.dead); }
  lead() { const G = this.c.G, q = this.q; return (G.mode === 'play' && !G.p.dead) || this.role !== 1 || !q || !q.on || q.dead ? G.p : q; }
  pickP() { const G = this.c.G, q = this.q; return this.role === 1 && q && q.on && !q.dead && G.mode === 'play' && !G.p.dead ? (R() < .5 ? q : G.p) : this.lead(); }
  keep() { const q = this.q; return this.role === 2 || (this.role === 1 && !!q && q.on && !q.dead); }   // the world goes on when the friend is still in it
  place(p) { // a revived dinosaur comes back next to its friend
    const q = this.q; if (!q || !q.on) return;
    for (let t = 0; t < 24; t++) { const a = R() * TAU, d = 7 + q.s * 2 + R() * 6, x = q.x + Math.cos(a) * d, z = q.z + Math.sin(a) * d; if (!this.c.City.solid(x, 1, z, 1.5) && Math.abs(x) < this.c.City.H && Math.abs(z) < this.c.City.H) { p.x = x; p.z = z; return; } }
  }
  who(i) { return this.by[i] && this.q ? this.q : this.c.G.p; }
  as(p, fn) { return p === this.q && this.role === 1 && !this.actor ? this.act(fn) : fn(); }
  // Runs a piece of the game's own rules on behalf of the friend: the meal, growth, DNA and sounds go to them, not to the host.
  act(fn) {
    const c = this.c, G = c.G, q = this.q, me = G.p, sv = [G.eaten, G.gp, G.streak, G.streakT, G.shake, c.dino.blood.value];
    G.p = q; G.eaten = 0; G.gp = 0; G.streak = q.streak; G.streakT = q.streakT; G.shake = 0; c.dino.blood.value = 0; q.hp = 0; this.actor = q; this.me = me; this.far = G.mode !== 'play' || Math.hypot(me.x - q.x, me.z - q.z) > 45;
    try { fn(); } finally {
      const k = this.credit, bl = c.dino.blood.value; k[0] += G.eaten; k[1] += G.gp; k[2] += q.hp / q.max; k[3] += bl; k[4] = Math.max(k[4], G.shake);
      if (this.fd) this.fd.blood.value = Math.min(1.4, this.fd.blood.value + bl);
      q.streak = G.streak; q.streakT = G.streakT; G.nextBoss -= G.eaten;   // the team's meals count toward the next boss
      G.p = me; G.eaten = sv[0]; G.gp = sv[1]; G.streak = sv[2]; G.streakT = sv[3]; G.shake = Math.max(sv[4], this.far ? 0 : G.shake * .6); c.dino.blood.value = sv[5]; this.actor = null; this.me = null; c.$('eaten').textContent = G.eaten;
    }
  }

  // ---------- Wrappers around the game's own functions (set up at the end of main.js) ----------
  fx(k, fn) { return (...a) => { const q = this.q; if (this.role === 1 && this.depth === 0 && q && q.on && this.ev.length < 250 && (a[0] - q.x) ** 2 + (a[2] - q.z) ** 2 < 22500) this.ev.push(['f', k, ...a.map(r1)]); this.depth++; try { return fn(...a); } finally { this.depth--; } }; }
  ask(kind, fn) { return (...a) => { if (this.role === 2 && !this.applying) { this.sendAct(kind, a); return; } return fn(...a); }; }
  wrapDna(fn) { return n => { if (this.noCredit) return; if (this.actor) { this.credit[5] += n; return; } return fn(n); }; }
  wrapBanner(fn) { return (t, sub, dur) => { if (this.role === 1 && this.q) { if (this.actor) { this.ev.push(['b', t, sub, dur]); return; } if (/^BOSS/.test(t)) this.ev.push(['b', t, sub, dur]); } return fn(t, sub, dur); }; }
  wrapHurt(fn) { return (dmg, x, y, z, soft) => { if (this.role === 1 && this.near(x, z) === this.q) { this.dm[soft ? 1 : 0] += dmg; return; } return fn(dmg, x, y, z, soft); }; }
  wrapFling(fn) { return (i, fx, fz, pw) => { this.by[i] = this.actor ? 1 : 0; return fn(i, fx, fz, pw); }; }
  wrapShoot(fn) { return (x, y, z, dmg, chance, d, heavy) => { const G = this.c.G; this.heavy = !!heavy; if (this.role === 1 && this.near(x, z) === this.q && (G.mode !== 'play' || Math.hypot(G.p.x - x, G.p.z - z) > 55)) this.mute = true; try { return fn(x, y, z, dmg, chance, d, heavy); } finally { this.mute = false; } }; }

  bind(c) {
    this.c = c; this.by = new Uint8Array(c.humans.max); const sfx = c.sfx, G = c.G;
    for (const n of QUIET) { const o = sfx[n].bind(sfx); sfx[n] = (...a) => { if (this.mute) return; if (this.actor) { if (SND.includes(n) && this.ev.length < 250) this.ev.push(['s', n, ...a.map(r2)]); if (this.far) return; } else if (this.q && this.role === 1 && G.mode === 'menu' && n !== 'roar') return; return o(...a); }; }
    const ta = c.tracers.add.bind(c.tracers); c.tracers.add = (ax, ay, az, bx, by, bz) => { const q = this.q; if (this.role === 1 && q && q.on && this.ev.length < 250 && (ax - q.x) ** 2 + (az - q.z) ** 2 < 14400) this.ev.push(['t', r1(ax), r1(ay), r1(az), r1(bx), r1(by), r1(bz), this.heavy ? 1 : 0]); return ta(ax, ay, az, bx, by, bz); };
    // the friend's device: which of the host's people, cars and buildings sit in which local slot
    this.hid = new Int16Array(c.humans.max).fill(-1); this.hslot = new Int16Array(1024).fill(-1); this.hseen = new Uint8Array(c.humans.max); this.hcol = new Uint16Array(c.humans.max);
    this.hx = new Float32Array(c.humans.max); this.hy = new Float32Array(c.humans.max); this.hz = new Float32Array(c.humans.max); this.hyaw = new Float32Array(c.humans.max);
    this.cid = new Int16Array(c.NCAR).fill(-1); this.cslot = new Int16Array(256).fill(-1); this.cseen = new Uint8Array(c.NCAR); this.ccol = new Uint16Array(c.NCAR).fill(65535);
    this.gr = new Set(); this.gshell = []; this.gflame = []; this.gds = [];
    this.ui();
    let j = ''; try { j = (/[#&]j=([A-Z0-9]{5})/.exec(location.hash) || [])[1] || ''; if (j) history.replaceState(null, '', location.pathname + location.search + location.hash.replace(/[#&]j=[A-Z0-9]{5}/, m => m[0] === '#' ? '#' : '').replace(/^#&/, '#')); } catch (e) { }
    if (j && this.ok) { const go = () => G.mode === 'load' ? setTimeout(go, 200) : (this.open(), this.join(j)); go(); }
  }

  // ---------- Finding each other ----------
  async lib() { if (window.Peer) return; await new Promise((ok, no) => { const s = document.createElement('script'); s.src = './js/peerjs.min.js'; s.onload = ok; s.onerror = no; document.head.appendChild(s); }); }
  opts() { return Object.assign({ debug: 0 }, window.MILAS_PEER || {}); }
  async host(tries = 0) {
    this.end(true); this.view = 'host'; this.say('Opretter spil …');
    try { await this.lib(); } catch (e) { this.view = 'pick'; return this.say('Kunne ikke hente det, der skal til. Tjek nettet og prøv igen.'); }
    const code = newCode(), peer = this.peer = new window.Peer(PRE + code, this.opts());
    peer.on('open', () => { if (this.peer !== peer) return; this.role = 1; this.code = code; this.say('Venter på din ven …'); });
    peer.on('connection', conn => {
      if (this.peer !== peer) return;
      if (this.conn) { conn.on('open', () => { try { conn.send(JSON.stringify(['no', 'full'])); } catch (e) { } setTimeout(() => conn.close(), 600); }); return; }
      this.attach(conn);
    });
    peer.on('error', e => { if (this.peer !== peer) return; if (e.type === 'unavailable-id' && tries < 4) return this.host(tries + 1); if (e.type === 'peer-unavailable') return; if (!this.code) { this.end(true); this.say('Kunne ikke oprette spillet. Tjek nettet og prøv igen.'); } });
    peer.on('disconnected', () => { if (this.peer === peer && !peer.destroyed) setTimeout(() => { try { peer.reconnect(); } catch (e) { } }, 1500); });
  }
  async join(code) {
    code = (code || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); this.end(true); this.view = 'join'; if (code.length !== 5) return this.say('Koden er på fem tegn.');
    this.say('Forbinder …'); try { sessionStorage.setItem('milas-city-code', code); } catch (e) { }
    try { await this.lib(); } catch (e) { return this.say('Kunne ikke hente det, der skal til. Tjek nettet og prøv igen.'); }
    const peer = this.peer = new window.Peer(this.opts()); this.code = code;
    const fail = t => { if (this.peer !== peer || this.role === 2) return; this.end(true); this.view = 'join'; this.say(t); };
    peer.on('open', () => { if (this.peer !== peer) return; this.attach(peer.connect(PRE + code, { reliable: true, serialization: 'raw' })); setTimeout(() => fail('Kunne ikke få forbindelse. Tjek koden og prøv igen.'), 15000); });
    peer.on('error', e => fail(e.type === 'peer-unavailable' ? 'Der er ikke noget spil med den kode. Tjek koden hos din ven.' : 'Kunne ikke få forbindelse. Tjek nettet og prøv igen.'));
  }
  attach(conn) {
    const c = this.c;
    conn.on('open', () => { if (this.conn && this.conn !== conn) return; this.conn = conn; if (this.role !== 1) this.send(['hi', VER, c.CIV, c.NCAR, c.City.buildings.length, W.id]); });
    conn.on('data', d => { if (this.conn === conn) this.recv(d); });
    conn.on('close', () => { if (this.conn === conn) this.lost(); });
    conn.on('error', () => { if (this.conn === conn) this.lost(); });
  }
  send(m) { const k = this.conn; if (!k || !k.open) return; try { k.send(typeof m === 'string' || m instanceof ArrayBuffer ? m : JSON.stringify(m)); } catch (e) { } }
  recv(d) {
    if (typeof d !== 'string') { if (this.role === 2) this.onSnap(d instanceof ArrayBuffer ? d : d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength)); return; }
    let m; try { m = JSON.parse(d); } catch (e) { return; } const c = this.c;
    if (m[0] === 'hi' && this.role === 1) { // a friend knocks
      if (m[1] !== VER) { this.send(['no', 'ver']); return; }
      this.q = this.newQ(); this.q.maxCiv = Math.min(m[2] | 0, 400); this.q.maxCar = Math.min(m[3] | 0, 64); this.level = c.G.level; this.friendIn();
      this.send(['hi', VER, W.id, c.City.buildings.length]); this.say('Din ven er med!');
    } else if (m[0] === 'hi' && this.role !== 1) { // the host answers
      if (m[1] !== VER) return this.refuse('ver');
      if (m[2] !== W.id) { this.say('Rejser til din vens by …'); if (!goVisit(m[2], this.code)) this.refuse('ver'); return; }
      if (m[3] !== c.City.buildings.length) return this.refuse('ver');
      this.enterGuest();
    } else if (m[0] === 'no') this.refuse(m[1]);
    else if (m[0] === 'p' && this.role === 1 && this.q) this.onState(m);
    else if (m[0] === 'a' && this.role === 1 && this.q) this.onAct(m);
    else if (m[0] === 'e' && this.role === 2) for (const e of m[1]) this.onEvent(e);
  }
  refuse(why) { this.end(true); this.view = 'join'; this.say(why === 'full' ? 'Der er allerede to i det spil.' : 'I har ikke samme udgave af spillet. Genindlæs siden på begge enheder og prøv igen.'); }
  lost() {
    const c = this.c, was = this.role;
    if (was === 2) { this.leaveGuest(); this.end(true); this.view = 'join'; this.say('Forbindelsen til din ven røg. Du spiller alene igen.'); if (visiting) { try { location.hash = ''; } catch (e) { } location.reload(); } return; }
    this.conn = null; if (this.q) { this.friendOut(); this.say('Din ven er væk. Koden gælder stadig.'); if (c.G.mode === 'play') c.fn.banner('DIN VEN ER VÆK', 'Koden gælder stadig', 2.5); }
  }
  end(quiet) { // stop hosting or leave the friend's game
    const k = this.conn, p = this.peer, was = this.role; this.conn = null; this.peer = null;
    if (was === 2) this.leaveGuest(); else if (this.q) this.friendOut();
    this.role = 0; this.code = ''; try { if (k) k.close(); } catch (e) { } try { if (p) p.destroy(); } catch (e) { }
    this.view = 'pick'; if (!quiet) this.say('');
  }
  newQ() { return { x: 0, y: 0, z: 0, yaw: 0, s: 1, tx: 0, ty: 0, tz: 0, tyaw: 0, ts: 1, vx: 0, vz: 0, speed: 0, biteT: -1, roarT: -1, dead: 0, deadK: 0, hp: 100, max: 100, hpF: 1, on: false, ground: true, str: 0, skin: 0, streak: 0, streakT: 0, fresh: true, maxCiv: 210, maxCar: 34, drip: 0, vy: 0, roarCd: 0 }; }
  friendIn() {
    const c = this.c; if (!this.fd) { // the friend's dinosaur wears the skin the friend chose
      const d = this.fd = new c.Dino(), m = new THREE.Mesh(new THREE.ConeGeometry(.2, .46, 4), new THREE.MeshBasicMaterial({ color: 0x5dff8f, fog: false }));
      m.rotation.x = Math.PI; m.position.set(0, 3.75, .7); d.root.add(m); this.mark = m;   // a green arrow over the friend, so two dinosaurs in the same skin can be told apart
    }
    this.fd.blood.value = 0; this.fd.root.visible = false; c.scene.add(this.fd.root);
  }
  friendOut() { if (this.fd) this.c.scene.remove(this.fd.root); this.q = null; this.c.$('friend').hidden = true; }

  // ---------- Both sides: the friend's dinosaur ----------
  setQ(x, y, z, yaw, s, vx, vz, bite, roar, hpF, on, ground, dead) {
    const q = this.q; q.tx = x; q.ty = y; q.tz = z; q.tyaw = yaw; q.ts = s; q.vx = vx; q.vz = vz; q.speed = Math.hypot(vx, vz); q.hpF = hpF; q.ground = ground;
    if (q.fresh || !q.on || Math.hypot(x - q.x, z - q.z) > 12) { q.x = x; q.y = y; q.z = z; q.yaw = yaw; q.s = s; q.fresh = false; }
    if (bite >= 0 && (q.biteT < 0 || bite < q.biteT - .3)) q.biteT = bite;
    if (roar >= 0 && q.roarT < 0) { q.roarT = roar; if (on && roar < .5) { const p = this.c.G.p, v = clamp(1.25 - Math.hypot(p.x - x, p.z - z) / 90, 0, 1); if (v > .05) this.c.sfx.roar(s, v); } }
    if (this.role === 1 && q.dead && !dead) this.c.G.heat = Math.min(this.c.G.heat, 2);   // a revived friend is small again: the army eases off a little
    q.on = on; q.dead = dead ? 1 : 0;
  }
  friend(dt) {
    const c = this.c, G = c.G, q = this.q, p = G.p, k = Math.min(1, dt * 14);
    q.tx += q.vx * dt; q.tz += q.vz * dt; q.x += (q.tx - q.x) * k; q.y += (q.ty - q.y) * k; q.z += (q.tz - q.z) * k; q.yaw += angDiff(q.yaw, q.tyaw) * k; q.s = damp(q.s, q.ts, 4, dt);
    if (q.biteT >= 0) { q.biteT += dt / .36; if (q.biteT >= 1) q.biteT = -1; } if (q.roarT >= 0) { q.roarT += dt / (1.9 + q.s * .1); if (q.roarT >= 1) q.roarT = -1; }
    q.deadK = q.dead ? Math.min(1, q.deadK + dt * 1.6) : 0; if (q.streakT > 0) { q.streakT -= dt; if (q.streakT <= 0) q.streak = 0; }
    const f = this.fd; if (!f) return; f.root.visible = q.on; if (!q.on) return;
    f.blood.value = Math.max(0, f.blood.value - dt * .012); if (q.dead) f.blood.value = 0;
    if (f.setSkin && f.skin !== q.skin) f.setSkin(q.skin); if (this.mark) { this.mark.rotation.y += dt * 2.5; this.mark.visible = !q.dead; }
    f.root.position.set(q.x, q.y, q.z); f.root.rotation.y = q.yaw; f.root.scale.setScalar(q.s);
    const d = Math.hypot(p.x - q.x, p.z - q.z);
    f.update(dt, { speedN: q.speed / q.s, bite: q.biteT, roar: q.roarT, dead: q.dead ? smooth(0, 1, q.deadK) : 0, turn: 0, air: !q.ground }, () => { if (d < 55 && (G.mode === 'play' || G.mode === 'dead')) c.sfx.step(q.s, .7 * clamp(1 - d / 55, 0, 1)); });
    // teammates do not walk through each other
    const rad = .5 * (p.s + q.s); if (G.mode === 'play' && !p.dead && !q.dead && d < rad && d > .01 && Math.abs(p.y - q.y) < 2 * q.s) { const m = (rad - d) / d * .5; p.x += (p.x - q.x) * m; p.z += (p.z - q.z) * m; }
  }
  dot(dot) { const q = this.q; if (q && q.on) dot(q.x, q.z, q.dead ? '#3f7a52' : '#5dff8f', 5); }

  // ---------- Every frame ----------
  tick(dt) {
    if (!this.role) return; const c = this.c, G = c.G, q = this.q; if (!q) return;
    this.friend(dt); this.sendT -= dt;
    if (this.role === 1) {
      if (G.level > this.level) this.ev.push(['B', G.level]); this.level = G.level;
      if (this.sendT <= 0) {
        this.sendT = 1 / 12; const k = this.credit, d = this.dm;
        if (k[0] || k[1] || k[2] || k[3] || k[4] || k[5]) { this.ev.push(['c', k[0], r2(k[1]), r2(k[2]), r2(k[3]), r2(k[4]), k[5]]); k.fill(0); }
        if (d[0] || d[1]) { this.ev.push(['h', r2(d[0]), r2(d[1])]); d[0] = d[1] = 0; }
        if (this.ev.length) { this.send(['e', this.ev]); this.ev = []; }
        const ch = this.conn && this.conn.dataChannel; if (!ch || ch.bufferedAmount < 150000) this.snapshot();
      }
    } else {
      if (this.sendT <= 0) { this.sendT = 1 / 15; const p = G.p; this.send(['p', r2(p.x), r2(p.y), r2(p.z), r2(p.yaw), r2(p.s), r2(p.vx), r2(p.vz), r2(p.biteT), r2(p.roarT), p.dead ? 1 : 0, r2(clamp(p.hp / p.max, 0, 1)), Math.round(p.max), (G.mode === 'play' || G.mode === 'dead' ? 1 : 0) | (p.ground ? 2 : 0), c.save.up[2], c.save.skin | 0]); }
      if (performance.now() - this.lastSnap > 2500 && G.mode === 'play') { this.waitT -= dt; if (this.waitT <= 0) { this.waitT = 3; c.fn.banner('VENTER PÅ DIN VEN', 'Byen står stille, til din ven er tilbage i spillet', 2.6); } } else this.waitT = 0;
    }
    this.hudT -= dt; if (this.hudT <= 0) { this.hudT = .2; const e = c.$('friend'); e.hidden = G.mode !== 'play' && G.mode !== 'dead'; c.$('frTxt').textContent = !q.on ? 'er i menuen' : q.dead ? 'er nedlagt' : c.fmt(2.7 * q.s) + ' m'; e.querySelector('i').style.transform = `scaleX(${q.on && !q.dead ? q.hpF : 0})`; }
  }

  // ---------- Host: what the friend sends ----------
  onState(m) { const q = this.q; this.setQ(m[1], m[2], m[3], m[4], m[5], m[6], m[7], m[8], m[9], m[11], !!(m[13] & 1), !!(m[13] & 2), !!m[10]); q.max = Math.max(1, m[12] || 100); q.str = clamp(m[14] | 0, 0, 8); q.skin = m[15] | 0; }
  onAct(m) {
    const c = this.c, q = this.q; if (!q.on || q.dead || this.actor) return;
    if (m[1] === 'bite' || m[1] === 'roar') { q.x = m[2]; q.y = m[3]; q.z = m[4]; q.yaw = m[5]; q.s = clamp(+m[6] || 1, .5, 12); this.act(() => m[1] === 'bite' ? c.fn.resolveBite() : c.fn.roarBlast()); }
    else if (m[1] === 'hb') { const r = c.City.buildings[m[2]]; if (r && !r.dead) this.act(() => c.fn.hitBuilding(r, +m[3] || 0)); }
    else if (m[1] === 'hv') { const v = (m[2] ? c.helis : c.tanks).find(v => v.nid === m[3]); if (v && v.alive) this.act(() => c.fn.damageVehicle(v, +m[4] || 0)); }
  }
  sendAct(kind, a) {
    const c = this.c, p = c.G.p;
    if (kind === 'hb') this.send(['a', 'hb', c.City.buildings.indexOf(a[0]), r1(a[1])]);
    else if (kind === 'hv') { if (a[0].nid) this.send(['a', 'hv', a[0].y === undefined ? 0 : 1, a[0].nid, r1(a[1])]); }
    else this.send(['a', kind, r2(p.x), r2(p.y), r2(p.z), r2(p.yaw), r2(p.s)]);
  }

  // ---------- Host: the world, twelve times a second ----------
  snapshot() {
    const c = this.c, G = c.G, q = this.q, p = G.p, dv = this.dv, h = c.humans; let o = 0;
    const u8 = v => { dv.setUint8(o, v); o += 1; }, u16 = v => { dv.setUint16(o, v, true); o += 2; }, pos = v => { dv.setInt16(o, Math.round(clamp(v, -327, 327) * 100), true); o += 2; }, f32 = v => { dv.setFloat32(o, v, true); o += 4; };
    const ang = a => u8(Math.round(((a % TAU + TAU) % TAU) / TAU * 256) & 255), frac = v => u8(Math.round(clamp(v, 0, 1) * 255));
    u8(1); u16(this.seq = (this.seq + 1) & 65535);
    f32(p.x); f32(p.y); f32(p.z); f32(p.yaw); f32(p.s); f32(p.vx); f32(p.vz); f32(p.biteT); f32(p.roarT); frac(p.hp / p.max); u8((G.mode === 'play' || G.mode === 'dead' ? 1 : 0) | (p.ground ? 2 : 0) | (p.dead ? 4 : 0)); u8(c.save.skin | 0);
    f32(G.heat); u8(Math.min(G.level, 255)); u8(G.boss ? 1 : 0); frac(G.boss ? G.boss.units.reduce((a, u) => a + Math.max(0, u.hp), 0) / G.boss.max : 0);
    // people near the friend
    let at = o, n = 0, civ = 0; o += 2; const C = h.C.array;
    for (let i = 0; i < h.n && o < 15000; i++) {
      const st = h.state[i]; if (st === 9 || (h.x[i] - q.x) ** 2 + (h.z[i] - q.z) ** 2 > 16900) continue; if (h.kind[i] === 0 && ++civ > q.maxCiv) continue;
      u16(i); pos(h.x[i]); pos(h.z[i]); u8(clamp(Math.round(h.y[i] * 8), 0, 255)); ang(h.yaw[i]); u8((st & 7) | ((h.pose[i] & 7) << 3) | ((h.kind[i] & 3) << 6)); u16(to565(C[i * 3], C[i * 3 + 1], C[i * 3 + 2])); n++;
    }
    dv.setUint16(at, n, true);
    at = o; n = 0; o += 1;
    for (const k of c.cars) { if (k.state === 3 || n >= q.maxCar || (k.x - q.x) ** 2 + (k.z - q.z) ** 2 > 40000) continue; c.carMesh.getColorAt(k.i, CC); u8(k.i); pos(k.x); pos(k.z); ang(k.yaw); u8((k.state === 2 ? 1 : 0) | (k.pol ? 2 : 0) | (k.flat < 1 ? 4 : 0)); u16(to565(CC.r, CC.g, CC.b)); n++; }
    dv.setUint8(at, n);
    u8(Math.min(c.tanks.length, 40)); for (const t of c.tanks.slice(0, 40)) { u16(t.nid ??= (this.nid = (this.nid || 0) % 65000 + 1)); pos(t.x); pos(t.z); ang(t.yaw); ang(t.ty); u8((t.alive ? 1 : 0) | (t.boss ? 2 : 0) | (t.isBoss ? 4 : 0)); }
    u8(Math.min(c.helis.length, 40)); for (const t of c.helis.slice(0, 40)) { u16(t.nid ??= (this.nid = (this.nid || 0) % 65000 + 1)); pos(t.x); pos(t.z); u8(clamp(Math.round(t.y * 4), 0, 255)); ang(t.yaw); u8((t.alive ? 1 : 0) | (t.boss ? 2 : 0) | (t.isBoss ? 4 : 0) | (t.down ? 8 : 0)); }
    u8(Math.min(c.shells.length, 30)); for (const s of c.shells.slice(0, 30)) { pos(s.x); pos(s.z); u8(clamp(Math.round(s.y * 4), 0, 255)); dv.setInt8(o++, clamp(Math.round(s.vx * 2), -127, 127)); dv.setInt8(o++, clamp(Math.round(s.vy * 2), -127, 127)); dv.setInt8(o++, clamp(Math.round(s.vz * 2), -127, 127)); }
    u8(Math.min(c.flames.length, 80)); for (const f of c.flames.slice(0, 80)) { pos(f.x); pos(f.z); }
    u16(Math.min(c.ruins.length, 500)); for (const u of c.ruins.slice(0, 500)) u16(u.r.bi ??= c.City.buildings.indexOf(u.r));
    u8(Math.min(c.dragons.length, 6));
    for (const d of c.dragons.slice(0, 6)) { u8(d.slot | (d.kind << 4) | (d.wait > 0 ? 128 : 0)); pos(d.x); pos(d.z); pos(d.y); ang(d.yaw); u8(clamp(Math.round(d.sc * 20), 0, 255)); u8(Math.max(0, DST.indexOf(d.state))); frac(d.jaw); u8(d.bite < 0 ? 255 : clamp(Math.round(d.bite * 200), 0, 250)); frac(d.dead); u8(d.alive ? 1 : 0); }
    this.send(this.buf.slice(0, o));
  }

  // ---------- Friend: joining, leaving and drawing what the host sends ----------
  enterGuest() {
    const c = this.c, h = c.humans; this.role = 2; this.q = this.newQ(); this.friendIn(); c.fn.clearArmy();
    for (let i = 0; i < h.max; i++) h.state[i] = 9; this.hid.fill(-1); this.hslot.fill(-1); for (const k of c.cars) k.state = 3; this.cid.fill(-1); this.cslot.fill(-1); this.ccol.fill(65535);
    this.gr.clear(); for (const u of c.ruins) this.gr.add(u.r.bi ??= c.City.buildings.indexOf(u.r)); c.ruins.length = 0; this.gshell = []; this.gflame = []; this.gds = []; this.seqIn = -1; this.lastSnap = performance.now();
    c.fn.resetRun(); this.say('Du er med i din vens by. Tryk START.'); this.close();
  }
  leaveGuest() {
    const c = this.c, h = c.humans; this.role = 0; this.friendOut(); c.fn.clearArmy(); this.gds = []; c.flames.length = 0;
    for (let i = 0; i < h.max; i++) { h.state[i] = 9; h.tm[i] = R() * 2; } for (const k of c.cars) { k.state = 3; k.tm = R(); k.pol = false; }
    for (const i of this.gr) c.ruins.push({ r: c.City.buildings[i], t: 4 }); this.gr.clear(); c.G.heat = 0; c.G.level = 0;
    if (c.G.mode !== 'menu' && c.G.mode !== 'load') c.fn.toMenu(); else c.fn.resetRun();
  }
  onSnap(buf) {
    const c = this.c, G = c.G, q = this.q, dv = new DataView(buf), h = c.humans, me = G.p; let o = 0;
    const u8 = () => dv.getUint8(o++), u16 = () => { const v = dv.getUint16(o, true); o += 2; return v; }, pos = () => { const v = dv.getInt16(o, true); o += 2; return v / 100; }, f32 = () => { const v = dv.getFloat32(o, true); o += 4; return v; }, ang = () => u8() / 256 * TAU;
    if (u8() !== 1) return; const seq = u16(); if (this.seqIn >= 0 && ((seq - this.seqIn) & 65535) > 32768) return; this.seqIn = seq; this.lastSnap = performance.now();
    { const x = f32(), y = f32(), z = f32(), yaw = f32(), s = f32(), vx = f32(), vz = f32(), bite = f32(), roar = f32(), hpF = u8() / 255, fl = u8(); q.skin = u8(); this.setQ(x, y, z, yaw, s, vx, vz, bite, roar, hpF, !!(fl & 1), !!(fl & 2), !!(fl & 4)); }
    G.heat = f32(); G.level = u8(); const boss = u8(), bhp = u8() / 255, be = c.$('boss');
    if (boss) { if (be.classList.contains('hide')) { c.$('bossName').textContent = c.BOSSES[Math.min(G.level, c.BOSSES.length - 1)][0]; be.classList.remove('hide'); } be.querySelector('i').style.transform = `scaleX(${bhp})`; } else be.classList.add('hide');
    // people
    let n = u16(); this.hseen.fill(0);
    for (let k = 0; k < n; k++) {
      const id = u16() & 1023, x = pos(), z = pos(), y = u8() / 8, yaw = ang(), pk = u8(), col = u16(), st = pk & 7, pose = (pk >> 3) & 7, kind = pk >> 6; let s = this.hslot[id];
      if (s < 0) { const a = kind ? c.CIV : 0, b = kind ? h.max : c.CIV; for (let i = a; i < b; i++) if (this.hid[i] < 0) { s = i; break; } if (s < 0) continue; this.hid[s] = id; this.hslot[id] = s; h.x[s] = x; h.y[s] = y; h.z[s] = z; h.yaw[s] = yaw; h.ph[s] = id; h.sc[s] = kind ? 1 : .92 + (id * 37 % 16) / 100; this.hcol[s] = col ^ 1; h.state[s] = st; }
      if (this.hcol[s] !== col) { this.hcol[s] = col; h.color(s, (col >> 11) / 31 * 1.1, ((col >> 5) & 63) / 63 * 1.1, (col & 31) / 31 * 1.1); }
      if (Math.hypot(x - h.x[s], z - h.z[s]) > 7) { h.x[s] = x; h.y[s] = y; h.z[s] = z; h.yaw[s] = yaw; }
      if (h.state[s] === 0 && st === 1 && R() < .3) { const d = Math.hypot(x - me.x, z - me.z); if (d < 34) c.sfx.scream(clamp(1 - d / 40, .2, .8), id & 1); }
      this.hx[s] = x; this.hy[s] = y; this.hz[s] = z; this.hyaw[s] = yaw; h.state[s] = st; h.pose[s] = pose; h.kind[s] = kind; this.hseen[s] = 1;
    }
    for (let s = 0; s < h.max; s++) if (this.hid[s] >= 0 && !this.hseen[s]) { this.hslot[this.hid[s]] = -1; this.hid[s] = -1; h.state[s] = 9; }
    // cars
    n = u8(); this.cseen.fill(0); let colour = false;
    for (let k = 0; k < n; k++) {
      const id = u8(), x = pos(), z = pos(), yaw = ang(), fl = u8(), col = u16(); let s = this.cslot[id];
      if (s < 0) { for (let i = 0; i < c.NCAR; i++) if (this.cid[i] < 0) { s = i; break; } if (s < 0) continue; this.cid[s] = id; this.cslot[id] = s; const k2 = c.cars[s]; k2.x = x; k2.z = z; k2.yaw = yaw; }
      const k2 = c.cars[s]; if (Math.hypot(x - k2.x, z - k2.z) > 12) { k2.x = x; k2.z = z; k2.yaw = yaw; }
      k2.tx = x; k2.tz = z; k2.tyaw = yaw; k2.state = fl & 1 ? 2 : 0; k2.pol = !!(fl & 2); k2.flat = fl & 4 ? .45 : 1; this.cseen[s] = 1;
      if (this.ccol[s] !== col) { this.ccol[s] = col; CC.setRGB((col >> 11) / 31 * 1.1, ((col >> 5) & 63) / 63 * 1.1, (col & 31) / 31 * 1.1); c.carMesh.setColorAt(k2.i, CC); colour = true; }
    }
    for (let s = 0; s < c.NCAR; s++) if (this.cid[s] >= 0 && !this.cseen[s]) { this.cslot[this.cid[s]] = -1; this.cid[s] = -1; c.cars[s].state = 3; c.cars[s].pol = false; }
    if (colour) c.carMesh.instanceColor.needsUpdate = true;
    // tanks and helicopters
    const burn = v => { v.alive = false; v.g.traverse(m => { if (m.isMesh) m.material = c.burnt; }); if (v.tur) v.tur.rotation.set(.3, v.tur.rotation.y, .2); };
    const sync = (list, heli) => {
      const cnt = u8(); for (const v of list) v.seen = false;
      for (let k = 0; k < cnt; k++) {
        const id = u16(), x = pos(), z = pos(), y = heli ? u8() / 4 : 0, yaw = ang(), ty = heli ? 0 : ang(), fl = u8(); let v = list.find(v => v.nid === id);
        if (!v) { v = heli ? c.fn.spawnHeli(x, z, !!(fl & 2)) : c.fn.spawnTank(x, z, !!(fl & 2)); v.nid = id; v.isBoss = !!(fl & 4); v.yaw = yaw; if (heli) v.y = y; else v.ty = ty; }
        v.tx = x; v.tz = z; v.tyaw = yaw; v.seen = true; if (heli) { v.tyy = y; v.down = !!(fl & 8); } else v.tty = ty; if (v.alive && !(fl & 1)) burn(v);
      }
      for (let i = list.length - 1; i >= 0; i--) if (!list[i].seen) { c.scene.remove(list[i].g); list.splice(i, 1); }
    };
    sync(c.tanks, false); sync(c.helis, true);
    n = u8(); const sh = []; for (let k = 0; k < n; k++) { const x = pos(), z = pos(), y = u8() / 4; sh.push({ x, y, z, vx: dv.getInt8(o++) / 2, vy: dv.getInt8(o++) / 2, vz: dv.getInt8(o++) / 2 }); }
    if (sh.length > this.gshell.length && sh.length) { const s = sh[sh.length - 1], d = Math.hypot(s.x - me.x, s.z - me.z); c.sfx.shot(clamp(1.4 - d / 70, .2, 1), true); } this.gshell = sh;
    n = u8(); const fl = []; for (let k = 0; k < n; k++) fl.push({ x: pos(), z: pos() }); this.gflame = fl;
    // buildings that lie in ruins
    n = u16(); const now = new Set(); for (let k = 0; k < n; k++) now.add(u16());
    for (const i of now) if (!this.gr.has(i)) { const r = c.City.buildings[i]; if (!r) continue; if (r.dead || c.City.damageBuilding(r, 1e9)) { this.gr.add(i); c.fn.mapRect(r, '#5b4a45'); const d = Math.hypot(r.x - me.x, r.z - me.z); if (d < 150) c.sfx.collapse(1.2 + r.h * .025, clamp(1.2 - d / 130, .1, 1)); } }
    for (const i of this.gr) if (!now.has(i)) { const r = c.City.buildings[i]; if (!r.dead || c.City.restoreBuilding(r)) { this.gr.delete(i); c.fn.mapRect(r, '#1d1416'); } }
    // the dragons: one, or a whole family
    const seen = new Set();
    for (let n = u8(); n > 0; n--) {
      const hd = u8(), slot = hd & 15, kind = hd >> 4 & 7, wait = hd >> 7;
      const x = pos(), z = pos(), y = pos(), yaw = ang(), sc = u8() / 20, st = DST[u8()] || 'ground', jaw = u8() / 255, b = u8(), dead = u8() / 255, alive = !!u8(); let d = this.gds.find(o => o.slot === slot); seen.add(slot);
      if (!d) { d = { m: c.dragonModelAt(slot, kind), slot, kind, x, y, z, yaw, sc, state: st, alive, dead, jaw, bite: -1, tm: 0, hp: 1, max: 1, isBoss: true }; this.gds.push(d); c.dragons.push(d); c.scene.add(d.m.root); }
      const small = kind === 2;
      if (st !== d.state && alive && !wait) { const dd = Math.hypot(x - me.x, z - me.z), v = clamp(1.3 - dd / 110, 0, 1); if (v > .05 && (st === 'bite' || st === 'breath' || st === 'takeoff' || (st === 'dive' && d.state === 'hover'))) c.sfx.roar(small ? 2.2 : st === 'bite' ? 4 : 5, v * (st === 'bite' ? .5 : .9), st === 'bite'); }
      if (d.alive && !alive) { const dd = Math.hypot(x - me.x, z - me.z); c.sfx.roar(small ? 2.4 : 5.5, clamp(1.3 - dd / 110, .1, 1)); }
      d.tx = x; d.ty = y; d.tz = z; d.tyaw = yaw; d.sc = sc; d.state = st; d.jaw = jaw; d.bite = b === 255 ? -1 : b / 200; d.dead = dead; d.alive = alive; d.wait = wait;
    }
    for (let i = this.gds.length - 1; i >= 0; i--) { const d = this.gds[i]; if (seen.has(d.slot)) continue; c.scene.remove(d.m.root); const k = c.dragons.indexOf(d); if (k >= 0) c.dragons.splice(k, 1); this.gds.splice(i, 1); }
  }
  // Runs in place of the people, traffic and army rules on the friend's device. Returns how loud sirens, tanks and helicopters are.
  guestStep(dt) {
    const c = this.c, G = c.G, h = c.humans, p = G.p, k = Math.min(1, dt * 13), play = G.mode === 'play' && !p.dead; let siren = 0, tank = 0, heli = 0, nb = 0;
    for (let s = 0; s < h.max; s++) {
      if (this.hid[s] < 0) continue; const dx = this.hx[s] - h.x[s], dz = this.hz[s] - h.z[s]; h.x[s] += dx * k; h.z[s] += dz * k; h.y[s] += (this.hy[s] - h.y[s]) * k; h.yaw[s] += angDiff(h.yaw[s], this.hyaw[s]) * k;
      h.ph[s] += h.state[s] === 3 ? dt * 9 : Math.min(Math.hypot(dx, dz) * 13, 9) * dt * 2.6 + (h.pose[s] === 1 ? dt * 4 : 0);
    }
    for (const car of c.cars) {
      const hide = car.state === 3; if (!hide) { car.x += (car.tx - car.x) * k; car.z += (car.tz - car.z) * k; car.yaw += angDiff(car.yaw, car.tyaw) * k; }
      const dx = p.x - car.x, dz = p.z - car.z, d = Math.hypot(dx, dz);
      if (!hide && car.state === 0 && play && p.s < 1.9 && d < 1.7 + .55 * p.s && p.y < 2) { const m = (1.7 + .55 * p.s - d) / (d || 1); p.x += dx * m; p.z += dz * m; }
      Qt.setFromAxisAngle(UP, car.yaw); M4.compose(tV.set(car.x, hide ? -50 : 0, car.z), Qt, car.state === 2 ? tS.set(1.05, car.flat, 1) : S1); c.carMesh.setMatrixAt(car.i, M4);
      if (car.state === 2 && R() < dt * 5) c.blood.add(car.x, 1.2, car.z, R() - .5, 2 + R() * 2, R() - .5, .07, .06, .06, .5, 1.2, 2.5, -.1, 1.5);
      if (car.pol && car.state === 0) { siren = Math.max(siren, clamp(1 - d / 110, 0, 1)); if (nb < 8) { M4.compose(tV.set(car.x, 1.5, car.z), Qt, S1); c.lightbar.setMatrixAt(nb, M4); CC.setRGB(...(Math.sin(G.t * 14 + car.i) > 0 ? [4, .1, .1] : [.1, .3, 5])); c.lightbar.setColorAt(nb, CC); nb++; } }
    }
    c.carMesh.instanceMatrix.needsUpdate = true; c.lightbar.count = nb; c.lightbar.instanceMatrix.needsUpdate = true; if (c.lightbar.instanceColor) c.lightbar.instanceColor.needsUpdate = true;
    for (const t of c.tanks) {
      if (t.tx === undefined) continue; t.x += (t.tx - t.x) * k; t.z += (t.tz - t.z) * k; t.yaw += angDiff(t.yaw, t.tyaw) * k; t.ty += angDiff(t.ty, t.tty) * k; const dx = p.x - t.x, dz = p.z - t.z, d = Math.hypot(dx, dz);
      if (t.alive) { tank = Math.max(tank, clamp(1 - d / 80, 0, 1)); t.tur.rotation.y = t.ty - t.yaw; if (d < 2.8 * t.sc + .55 * p.s && p.y < 3) { const m = (2.8 * t.sc + .55 * p.s - d) / (d || 1); p.x += dx * m; p.z += dz * m; } }
      else if (R() < dt * 8) c.blood.add(t.x, 2, t.z, R() - .5, 3, R() - .5, .06, .05, .05, .6, 1.6, 3, -.12, 2);
      t.g.position.set(t.x, 0, t.z); t.g.rotation.y = t.yaw;
    }
    for (let i = 0; i < c.helis.length; i++) {
      const v = c.helis[i]; if (v.tx === undefined) continue; v.rotor.rotation.y += dt * 30; v.x += (v.tx - v.x) * k; v.z += (v.tz - v.z) * k; v.y += (v.tyy - v.y) * k; v.yaw += angDiff(v.yaw, v.tyaw) * k; v.g.position.set(v.x, v.y, v.z);
      if (v.alive) { heli = Math.max(heli, clamp(1.1 - Math.hypot(p.x - v.x, p.z - v.z) / 120, 0, 1)); v.g.rotation.set(.12, v.yaw, Math.sin(G.t * 1.3 + i) * .08); }
      else if (v.down) v.g.rotation.z = 1.2; else { v.g.rotation.z += dt * 2.5; v.g.rotation.y += dt * 4; if (R() < dt * 30) c.fire.add(v.x, v.y, v.z, R() - .5, 2, R() - .5, 1, .5, .1, 1, 2, .5, -.1, 2); }
    }
    for (const s of this.gshell) { s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; c.fire.add(s.x, s.y, s.z, 0, 0, 0, 1, .7, .3, 1, .9, .12, 0); }
    for (const f of this.gflame) if (R() < dt * 14) c.fire.add(f.x + (R() - .5) * 2, .2, f.z + (R() - .5) * 2, R() - .5, 3 + R() * 3, R() - .5, 1, .45 + R() * .3, .08, 1, 1.6 + R(), .5 + R() * .4, -.1, 1.5);
    for (const d of this.gds) {
      d.m.root.visible = !d.wait; if (d.wait) { d.x = d.tx; d.y = d.ty; d.z = d.tz; d.yaw = d.tyaw; continue; }
      const kd = Math.min(1, dt * 10); d.x += (d.tx - d.x) * kd; d.y += (d.ty - d.y) * kd; d.z += (d.tz - d.z) * kd; const dx0 = d.x - (d.px ?? d.x), dz0 = d.z - (d.pz ?? d.z); d.px = d.x; d.pz = d.z; d.yaw += angDiff(d.yaw, d.tyaw) * kd;
      const dx = p.x - d.x, dz = p.z - d.z, dist = Math.hypot(dx, dz), st = d.state, fly = st === 'dive' || st === 'takeoff' || st === 'strafe' || st === 'hover' ? 1 : 0, fx = Math.sin(d.yaw), fz = Math.cos(d.yaw), f = 3.5 * d.sc, mx = d.x + fx * f, mz = d.z + fz * f, my = d.y + (st === 'breath' ? 2.3 : 3.2) * d.sc;
      if (st === 'breath') for (let i = 0; i < 3; i++) { const sp = 20 + R() * 9, a = (R() - .5) * .34; c.fire.add(mx, my, mz, (fx * Math.cos(a) - fz * Math.sin(a)) * sp, -my * .55 + R() * 3, (fz * Math.cos(a) + fx * Math.sin(a)) * sp, 1, .5 + R() * .35, .08, 1, 1 + R(), .8 + R() * .5, -.06, 3.5); }
      if (st === 'strafe') for (let i = 0; i < 2; i++) c.fire.add(mx, my - 2, mz, fx * 12 + (R() - .5) * 5, -16 - R() * 8, fz * 12 + (R() - .5) * 5, 1, .5 + R() * .3, .08, 1, 1.4, .9, 0, 3);
      if (d.alive && play && d.y < 3 && dist < 1.7 * d.sc + .5 * p.s) { const m = (1.7 * d.sc + .5 * p.s - dist) / (dist || 1) * .6; p.x += dx * m; p.z += dz * m; }
      d.m.root.position.set(d.x, d.y, d.z); d.m.root.rotation.y = d.yaw; d.m.root.scale.setScalar(d.sc);
      d.m.update(dt, { speedN: st === 'ground' ? Math.hypot(dx0, dz0) / Math.max(dt, .001) / d.sc : 0, fly, jaw: d.jaw, look: d.alive ? angDiff(d.yaw, Math.atan2(dx, dz)) : 0, pitch: st === 'breath' ? .5 : st === 'strafe' ? .7 : 0, bite: st === 'bite' ? d.bite : -1, dead: smooth(0, 1, d.dead) });
    }
    return [siren, tank, heli];
  }
  onEvent(e) {
    const c = this.c, G = c.G, p = G.p, k = e[0];
    if (k === 'f') { const f = c.fx[e[1]]; if (f) f(...e.slice(2)); }
    else if (k === 't') { c.tracers.add(e[1], e[2], e[3], e[4], e[5], e[6]); c.fire.add(e[1], e[2], e[3], 0, 0, 0, 1, .8, .4, 1, .7, .05, 0); const d = Math.hypot(e[1] - p.x, e[3] - p.z); c.sfx.shot(clamp(1.1 - d / 60, .12, .8), !!e[7]); }
    else if (k === 's') { if (SND.includes(e[1])) c.sfx[e[1]](...e.slice(2)); }
    else if (k === 'b') c.fn.banner(e[1], e[2] ?? undefined, e[3] ?? undefined);
    else if (k === 'c') { // what my own bites and roars gave me
      G.eaten += e[1]; G.gp += e[2]; if (!p.dead) p.hp = Math.min(p.max, p.hp + p.max * e[3]); if (e[1]) p.drip = 1.6; c.dino.blood.value = Math.min(1.4, c.dino.blood.value + e[4]); G.shake = Math.max(G.shake, e[5]); if (e[6]) c.fn.dna(e[6]); c.$('eaten').textContent = G.eaten;
    } else if (k === 'h') { if (e[1]) c.fn.hurt(e[1], p.x, p.y + p.s, p.z); if (e[2]) c.fn.hurt(e[2], p.x, p.y + p.s, p.z, true); }
    else if (k === 'B') { // the team beat a boss: both get the prize
      c.fn.dna(60 * e[1]); G.gp += 14; if (!p.dead) p.hp = p.max; c.fn.store(); const nw = bossBeaten(e[1]); if (nw) { c.fn.drawPlace(); setTimeout(() => { if (G.mode === 'play') c.fn.banner('NYT STED ÅBNET', nw.name + ' · rejs dertil fra menuen', 4.5); }, 3700); }
    }
  }

  // ---------- The button and the sheet in the menu ----------
  ui() {
    const $ = this.c.$, btn = $('coopBtn'); if (!this.ok) return; btn.hidden = false;
    btn.addEventListener('click', () => { this.c.sfx.init(); this.c.sfx.ui(); this.open(); });
    $('coA').addEventListener('click', () => { this.c.sfx.ui(); if (this.view === 'pick') this.host(); else if (this.view === 'join' && this.role !== 2) this.join($('coInput').value); else { this.end(); } });
    $('coB').addEventListener('click', () => { this.c.sfx.ui(); if (this.view === 'pick') { this.view = 'join'; this.say(''); try { $('coInput').value = sessionStorage.getItem('milas-city-code') || ''; } catch (e) { } setTimeout(() => $('coInput').focus(), 50); } else this.end(); });
    $('coC').addEventListener('click', () => this.close());
    $('coInput').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('coInput').blur(); this.join($('coInput').value); } });
    $('coInput').addEventListener('input', () => { const i = $('coInput'), v = i.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5); if (v !== i.value) i.value = v; });
  }
  open() { if (this.c.G.mode !== 'menu') return; this.c.$('coop').classList.remove('hide'); this.draw(); }
  close() { this.c.$('coop').classList.add('hide'); try { this.c.$('coInput').blur(); } catch (e) { } this.draw(); }
  say(t) { this.status = t; this.draw(); }
  draw() {
    const $ = this.c.$, v = this.role === 2 ? 'in' : this.role === 1 || this.view === 'host' ? 'host' : this.view, A = $('coA'), B = $('coB'), code = $('coCode');
    $('coop').classList.toggle('typing', v === 'join'); $('coIn').hidden = v !== 'join'; code.hidden = !(v === 'host' && this.code); code.textContent = this.code;
    $('coTxt').textContent = this.status || (v === 'pick' ? 'I er et hold mod hæren og kan ikke skade hinanden. Den ene opretter et spil og får en kode. Den anden taster koden på sin egen iPad eller telefon.' : v === 'join' ? 'Tast koden fra din vens skærm.' : '');
    if (v === 'host' && this.code) $('coTxt').textContent = (this.q ? 'Din ven er med! ' : 'Giv koden til din ven. ') + (this.q ? 'Luk og tryk START.' : 'Du kan godt starte imens, så hopper din ven ind i din by.');
    A.hidden = v === 'in' || v === 'host'; A.textContent = v === 'pick' ? 'OPRET SPIL' : 'FORBIND'; B.hidden = false; B.textContent = v === 'pick' ? 'TAST KODE' : v === 'join' ? 'TILBAGE' : v === 'in' ? 'FORLAD SPILLET' : 'STOP SPILLET';
    $('coopBtn').textContent = this.role === 2 ? 'SAMMEN MED EN VEN' : this.role === 1 ? (this.q ? 'SAMMEN MED EN VEN · ' : 'VENTER PÅ VEN · ') + this.code : 'SPIL MED EN VEN';
  }
}
