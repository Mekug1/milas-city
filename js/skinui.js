// The skin picker in the start menu: a row of swatches above the upgrades. The choice is saved with the rest of the progress.
import { SKINS } from './dino.js';

const css = c => 'rgb(' + c.map(v => Math.round(255 * Math.pow(Math.min(v, 1), .45))).join(',') + ')';
export function initSkins(dino, save, store, onPick) {
    const st = document.createElement('style');
  st.textContent = `#skins{display:flex;gap:calc(var(--u)*.45);justify-content:flex-end}
#skins button{flex:none;width:calc(var(--u)*4.4);height:calc(var(--u)*4.4);min-width:30px;min-height:30px;border-radius:50%;border:2px solid rgba(246,233,210,.5);box-shadow:0 2px 5px rgba(0,0,0,.6)}
#skins button.on{border-color:var(--bone);box-shadow:0 0 0 2px var(--blood),0 2px 5px rgba(0,0,0,.6)}
#dna{display:flex;align-items:baseline;justify-content:flex-end;gap:.35em}#skinName{margin-right:auto;font-size:calc(var(--u)*1.9)}#skinName b{font-family:"Bowlby One",Impact,sans-serif;font-weight:400;color:var(--hot)}`;
  document.head.appendChild(st);
  const row = document.createElement('div'), label = document.createElement('span'), dna = document.getElementById('dna'); row.id = 'skins'; label.id = 'skinName';
  if (!dna) return; dna.parentNode.insertBefore(row, dna); dna.insertBefore(label, dna.firstChild);
  const pick = (i, quiet) => {
    if (!SKINS[i]) i = 0; dino.setSkin(i); save.skin = i; label.innerHTML = 'SKIN <b></b>'; label.lastChild.textContent = SKINS[i].name;
    [...row.children].forEach((b, k) => { b.classList.toggle('on', k === i); b.setAttribute('aria-pressed', k === i); });
    if (!quiet) { store(); if (onPick) onPick(i); }
  };
  SKINS.forEach((k, i) => {
    const b = document.createElement('button'), s = css(k.stripe), a = css(k.base); b.type = 'button'; b.setAttribute('aria-label', 'Skin: ' + k.name);
    b.style.background = `linear-gradient(180deg,transparent 62%,${css(k.belly)} 62%),repeating-linear-gradient(105deg,${a} 0 22%,${s} 22% 36%)`;
    b.addEventListener('click', () => pick(i)); row.appendChild(b);
  });
  pick(save.skin | 0, true);
}
