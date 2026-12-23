// One small line at the foot of the view while the camera rests on a match: the two players' ranks and ratings
// (league.js), left board first. It fades out as the camera moves off. ?labels=0 leaves it out.
import { label } from './match/league.js';

const told = (tr) => label(tr) + ' ' + Math.round(tr).toLocaleString('en-GB') + ' TR';

export function createCaption(stage) {
  const el = document.createElement('div');
  el.className = 'who'; el.setAttribute('aria-hidden', 'true');
  stage.appendChild(el);
  let shown = '';
  return function (who, resting) {
    const text = who && resting ? told(who.tr[0]) + '  –  ' + told(who.tr[1]) : '';
    if (text === shown) return;
    shown = text;
    if (text) el.textContent = text;   // (what it said stays while it fades out)
    el.classList.toggle('on', !!text);
  };
}
