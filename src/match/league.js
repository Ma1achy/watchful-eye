// Who the players are: TETRA LEAGUE as it stood. Every player gets a TR (tetra rating) drawn from the league's real
// spread over the ranks, and an opponent near it; how they play follows from the band their TR falls in.
//
// Totals by rank only: nothing here is about any one player. No request is made to TETR.IO from the page.

/** Ranked players by rank, lowest rank first: league_ranks, 20 Dec 2026 03:04 UTC, 35,715 players. `from` is the TR the
 *  rank starts at, read once from the same endpoint on 21 Dec 2026 23:30 UTC. */
export const RANKS = [
  { rank: 'D', n: 878, from: 0 },
  { rank: 'D+', n: 892, from: 385 },
  { rank: 'C-', n: 1789, from: 964 },
  { rank: 'C', n: 2135, from: 1848 },
  { rank: 'C+', n: 2128, from: 2816 },
  { rank: 'B-', n: 2834, from: 3906 },
  { rank: 'B', n: 2878, from: 5400 },
  { rank: 'B+', n: 2830, from: 7050 },
  { rank: 'A-', n: 2878, from: 8742 },
  { rank: 'A', n: 2863, from: 10350 },
  { rank: 'A+', n: 2842, from: 12002 },
  { rank: 'S-', n: 2506, from: 13806 },
  { rank: 'S', n: 2149, from: 15245 },
  { rank: 'S+', n: 2141, from: 16654 },
  { rank: 'SS', n: 2154, from: 18388 },
  { rank: 'U', n: 1454, from: 20539 },
  { rank: 'X', n: 293, from: 22983 },
  { rank: 'X+', n: 71, from: 24222 },
];
export const TR_MAX = 25000;

/** The bands people's play was measured in (compiled into the module), slowest first. `tr` is the middle of the band's
 *  measured players and what the Superposition bot is given (`S.human.rank`): between bands it has no figures, so a
 *  player gets the nearest band's. `pps`, `miss` (misdrops, a share of pieces) and `fault` (pieces placed with a wasted
 *  key) are that band's people; `spread` how far apart its players' paces are (sd of the log).
 *
 *  Below B+ nothing was measured well enough to play by, though over a third of the league is there: they play the
 *  B+ band, and `below` says so. */
export const BANDS = [
  { band: 'B+', tr: 8141, pps: 1.209, miss: .0132, fault: .4275, spread: .175 },
  { band: 'A', tr: 11049, pps: 1.33, miss: .0124, fault: .3756, spread: .188 },
  { band: 'S', tr: 15811, pps: 1.519, miss: .0125, fault: .3089, spread: .16 },
  { band: 'U', tr: 21477, pps: 2.622, miss: .0104, fault: .1105, spread: .149 },
  { band: 'X', tr: 23453, pps: 2.915, miss: .0095, fault: .0819, spread: .124 },
  { band: 'X+', tr: 24433, pps: 3.541, miss: .0087, fault: .0634, spread: .128 },
];

/** The rank a TR falls in (its place in RANKS). */
export function rankOf(tr) { let i = RANKS.length - 1; while (i > 0 && tr < RANKS[i].from) i--; return i; }

/** The band a TR plays by (its place in BANDS): the nearest. */
export function bandOf(tr) {
  let best = 0;
  for (let i = 1; i < BANDS.length; i++) if (Math.abs(BANDS[i].tr - tr) < Math.abs(BANDS[best].tr - tr)) best = i;
  return best;
}

/** Whether a TR is under every measured band, and so plays the B+ band's figures and not its own. */
export function below(tr) { return tr < RANKS.find((r) => r.rank === 'B+').from; }

/** How a rank is shown: their own, and below B+ what they really play as beside it. */
export function label(tr) { const r = RANKS[rankOf(tr)].rank; return below(tr) ? r + ' (plays as B+)' : r; }

// how much likelier than its share the camera's own matches make a rank: twice for every two ranks up.
// The crowd has the true shares.
function weight(i, tilt) { return RANKS[i].n * (tilt ? Math.pow(2, i / 2) : 1); }

/** A TR drawn from the league: a rank by its share (or tilted to the top), anywhere in it. `allowed` can rule a band out. */
export function drawTR(rnd, tilt, allowed) {
  let tw = 0;
  const w = RANKS.map((r, i) => {
    const hi = i + 1 < RANKS.length ? RANKS[i + 1].from : TR_MAX;
    const v = !allowed || allowed(bandOf((r.from + hi) / 2)) ? weight(i, tilt) : 0;
    tw += v; return v;
  });
  if (!tw) return null;
  let r = rnd() * tw, i = 0;
  while (i < RANKS.length - 1 && (r -= w[i]) > 0) i++;
  while (!w[i]) i--;
  const lo = RANKS[i].from, hi = i + 1 < RANKS.length ? RANKS[i + 1].from : TR_MAX;
  return lo + rnd() * (hi - lo);
}

/** An opponent, as matchmaking gives: near in TR. (How near is this page's choice, not a measured figure.) */
const NEAR = 350;
export function opponentOf(tr, rnd) {
  const g = (rnd() + rnd() + rnd() - 1.5) * 2;   // about normal, sd 1
  return Math.max(0, Math.min(TR_MAX, tr + NEAR * g));
}
