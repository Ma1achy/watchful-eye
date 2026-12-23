// How the crowd's light bots play a rank: the nearest they have to what people of that band do (league.js).
//
//   pace      theirs: they keep to the pace they're given, to within a few per cent
//   skill     how much attack they make of a piece, set by measurement to the band's as far as it goes: they top out
//             at about .6 a piece, where people from U up make about .8, so the highest ranks hit too softly here
//   finesse   a wasted pair of keys, or taps where a hold would do: `fin` is set so that about the band's share of
//             pieces has one. The pieces, though, are not those people fault on, and the faults stop when the stack is high
//   misdrops  only a slower player (under 2.3 pieces a second), only when the stack is high: so none at all from U up,
//             and fewer than people make below it
//
// Nothing else of a rank is there: how long people look before a hard piece, which piece they drop where they
// shouldn't, how close to right their choices are. The watched matches have all of that (Four's `S.human.rank`).
import { BANDS } from './league.js';

const SKILL = [.3, .4, .7, .9, .95, 1];   // BANDS' order

/** `z`: where this player's pace falls among their band's (about normal, sd 1). */
export function lightTraits(band, z) {
  const b = BANDS[band];
  return { pps: Math.max(.6, Math.min(5, b.pps * Math.exp(b.spread * z))), skill: SKILL[band], fin: b.fault / .24, sloppy: b.pps < 2.3 };
}
