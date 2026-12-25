// The skin picker in the start menu: a row of swatches above the upgrades. The choice is saved with the rest of the progress.
import { SKINS } from './dino.js';

const css = c => 'rgb(' + c.map(v => Math.round(255 * Math.pow(Math.min(v, 1), .45))).join(',') + ')';
export function initSkins(dino, save, store, onPick) {
    const st = document.createElement('style');
  st.textContent = `#skins{display:flex;gap:calc(var(--u)*.45);justify-content:flex-end}
#skins button{flex:none;width:calc(var(--u)*4.4);height:calc(var(--u)*4.4);min-width:30px;min-height:30px;border-radius:50%;border:2px solid rgba(246,233,210,.5);box-shadow:0 2px 5px rgba(0,0,0,.6)}
#skins button.on{border-color:var(--bone);box-shadow:0 0 0 2px var(--blood),0 2px 5px rgba(0,0,0,.6)}
#skins button.lock{filter:grayscale(.7) brightness(.45);position:relative}#skins button.lock::after{content:"";position:absolute;left:50%;top:50%;width:34%;height:30%;margin:-8% 0 0 -17%;background:#f6e9d2;border-radius:2px;box-shadow:0 -.5em 0 -.22em transparent}#skins button.lock::before{content:"";position:absolute;left:50%;top:50%;width:22%;height:26%;margin:-30% 0 0 -11%;border:2px solid #f6e9d2;border-bottom:0;border-radius:50% 50% 0 0;box-sizing:border-box;z-index:1}
#dna{display:flex;align-items:baseline;justify-content:flex-end;gap:.35em}#skinName{margin-right:auto;font-size:calc(var(--u)*1.9)}#skinName b{font-family:"Bowlby One",Impact,sans-serif;font-weight:400;color:var(--hot)}`;
  document.head.appendChild(st);
  const row = document.createElement('div'), label = document.createElement('span'), dna = document.getElementById('dna'); row.id = 'skins'; label.id = 'skinName';
  if (!dna) return; dna.parentNode.insertBefore(row, dna); dna.insertBefore(label, dna.firstChild);
  // Bosses beaten in total, over all lives and places. The places file keeps the count per place under this key.
  const beaten = () => { try { const b = (JSON.parse(localStorage.getItem('milas-city-worlds') || '{}').beat) || {}; return Object.values(b).reduce((a, v) => a + (+v || 0), 0); } catch (e) { return 0; } };
  const locked = i => (SKINS[i].need || 0) > beaten();
  const locks = () => [...row.children].forEach((b, k) => { const l = locked(k); b.classList.toggle('lock', l); b.setAttribute('aria-label', 'Skin: ' + SKINS[k].name + (l ? ', låst: slå ' + SKINS[k].need + ' bosser' : '')); });
  const pick = (i, quiet) => {
    if (!SKINS[i]) i = 0;
    if (locked(i)) { if (quiet) i = 0; else { const n = SKINS[i].need; label.innerHTML = '<b></b> LÅST · SLÅ ' + n + (n === 1 ? ' BOSS' : ' BOSSER') + ' (' + beaten() + '/' + n + ')'; label.firstChild.textContent = SKINS[i].name; locks(); return; } } dino.setSkin(i); save.skin = i; label.innerHTML = 'SKIN <b></b>'; label.lastChild.textContent = SKINS[i].name;
    [...row.children].forEach((b, k) => { b.classList.toggle('on', k === i); b.setAttribute('aria-pressed', k === i); });
    if (!quiet) { store(); if (onPick) onPick(i); }
  };
  SKINS.forEach((k, i) => {
    const b = document.createElement('button'), s = css(k.stripe), a = css(k.base); b.type = 'button'; b.setAttribute('aria-label', 'Skin: ' + k.name);
    b.style.background = `linear-gradient(180deg,transparent 62%,${css(k.belly)} 62%),repeating-linear-gradient(105deg,${a} 0 22%,${s} 22% 36%)`;
    b.addEventListener('click', () => pick(i)); row.appendChild(b);
  });
  pick(save.skin | 0, true); locks(); setInterval(locks, 2000);
}
