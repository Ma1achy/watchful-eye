// The watched matches: the Superposition bot on both seats, each player a person of their rank (Four's `S.human.rank`).
//
// It thinks for a few hundred milliseconds a piece, too long to play live. So these matches are played ahead in workers
// of their own (watch-worker.js), a few at a time, before the camera goes to them: the page keeps every frame's state
// and locks, and from the moment a match comes into view it plays them back in order, on the display's clock. Nothing
// is dropped or skipped; a match that isn't far enough ahead isn't visited.
//
//   prepare -> ready -> (the camera sets off for it) bind to a slot of the sea -> in view: play -> out of view: free
//
// Which ranks a device can show is measured, never guessed: how long the workers really take, against how long the
// same play takes on the machine the figures below were measured on. A device too slow for any of them says so in the
// console, its watch workers are stopped, and the camera watches the crowd's bots.
import { BANDS } from '../match/league.js';
import { mark } from '../debug/timing.js';

/** What the watched matches' bots are, all of it: the plain name and its switches, by the player's band (BANDS' order).
 *  Up to S it's the bot's own full search; from U up a smaller one, as the full one takes 2 to 3 cores a match
 *  there. Not the smaller one below: it attacks harder than those ranks' people do. Change the search here and nowhere
 *  else (the module knows these settings and `S.human.rank`, no others); each player's rank is added to it. Then set COST again (`work` in tools/bench/decision.html). */
export const WATCHED = (band) => 'superposition' + (band > 2 ? ' S.line.beam=5 S.line.orders=4 S.line.quick=5 S.line.ends=2 S.line.ends_free=3 S.line.cross=2 S.line.apart=3 S.line.len=9 S.line.seen=4 S.line.own=16 S.plan.look=10' : '');

// seconds of one core's work for a second of a match between two players of a band (BANDS' order), as measured
const COST = [.56, .56, .79, 1.06, 1.13, 1.34];

const FPS = 60;
const STAY = 32;             // seconds a visit is in view, coming in and leaving included: what a match must last
const MARGIN = 3;            // seconds more, for a run of slow decisions
const CAP = 45;              // seconds a match may run ahead (about 12 MB of states)
const PER_WORKER = 2;        // one on screen and one getting ready
const REFILL = .75;          // a match that ran dry holds until it has this many seconds again: one stop, not a stutter

export const watched = {
  on: false, SEAW: null, workers: [], heroes: {}, bound: {}, next: 1, speed: null, lately: null, _ms: 0, _exp: 0, _s: 0, _ms1: 0, _exp1: 0, slow: false, pace: {},
  stats: { built: 0, visits: 0, light: 0, frames: 0, underruns: 0, dryMs: 0, minAhead: null, faults: 0, decisions: 0, ms: 0, played: 0 },
};
const W = watched;

/** Make the workers (they wait for the module). How many: two where there are cores for it, three on a big machine. */
export function startWatched(SEAW, cores) {
  W.SEAW = SEAW; W.on = true;
  const n = cores >= 8 ? 3 : cores >= 4 ? 2 : 1;
  for (let w = 0; w < n; w++) {
    const wk = new Worker(new URL('./watch.js', import.meta.url));
    wk.onmessage = (m) => hear(w, m.data);
    wk.onerror = (e) => { console.error('[watchful-eye] watch worker ' + w + ' failed: ' + e.message + ' (' + e.filename + ':' + e.lineno + ')'); retire(w); };
    W.workers.push({ wk, alive: true, ready: false });
  }
}

export function initWatched(module, book, setups) {
  W.workers.forEach((x) => x.wk.postMessage({ init: true, module, book, setups }));
}

function hear(w, d) {
  if (d.ready) { W.workers[w].ready = true; return; }
  if (d.batch) {
    const h = W.heroes[d.batch];
    measure(h, d);
    if (h) {
      for (let k = 0; k < d.snaps.length; k++) h.q.push([d.snaps[k], d.evs[k]]);
      h.got += d.snaps.length;
      if (!h.ready && W.speed != null && ahead(h) >= need(h, STAY)) { h.ready = true; h.since = performance.now(); W.stats.built++; if (W.stats.built === 1) mark('first watched match ready'); }
      if (d.fault) { W.stats.faults++; h.ended = true; console.error('[watchful-eye] watched match stopped: ' + d.fault); if (h.slot == null) drop(h); }
    }
    if (W.wait) W.wait();
    return;
  }
  if (d.trapped || d.dead) {
    W.stats.faults++;
    console.error('[watchful-eye] watch worker ' + w + (d.dead ? ' stopped: ' : ' restarted after: ') + (d.dead || d.trapped));
    // what was played before it is still good: a match on screen goes on to the end of what it has
    for (const k in W.heroes) { const h = W.heroes[k]; if (h.w === w) { h.ended = true; if (h.slot == null) drop(h); } }
    if (d.dead) retire(w);
    if (W.wait) W.wait();
  }
}

function retire(w) {
  const x = W.workers[w];
  x.alive = false; x.wk.terminate();
  if (!W.workers.some((y) => y.alive)) W.on = false;
}

function cost(h) { return (COST[h.band[0]] + COST[h.band[1]]) / 2; }

// how this device compares with the one COST was measured on, over the last half minute or so of play
function measure(h, d) {
  const s = d.snaps.length / FPS;
  W.stats.ms += d.ms; W.stats.played += s;
  for (const ev of d.evs) if (ev) W.stats.decisions += ev.length / W.SEAW.L.EVLEN;
  if (!h) return;
  // what each band really played (its pace and what it sent, over the time rounds were on): tools/bench/watch.mjs prints it
  const at = h.band.map((b) => W.pace[BANDS[b].band] || (W.pace[BANDS[b].band] = { seconds: 0, pieces: 0, sent: 0 }));
  let on = 0; for (const x of d.snaps) if (x[1] !== 1) on++;
  at.forEach((a) => { a.seconds += on / FPS; });
  for (const ev of d.evs) if (ev) for (let j = 0; j < ev.length; j += W.SEAW.L.EVLEN) { at[ev[j]].pieces++; at[ev[j]].sent += ev[j + 5]; }
  const keep = Math.pow(.5, s / 30);
  W._ms = W._ms * keep + d.ms / 1000; W._exp = W._exp * keep + s * cost(h);
  const k1 = Math.pow(.5, s / 5);   // and over the last few seconds: a machine busy with something else shows here first
  W._ms1 = W._ms1 * k1 + d.ms / 1000; W._exp1 = W._exp1 * k1 + s * cost(h); W.lately = W._ms1 > 1 ? W._exp1 / W._ms1 : null;
  // (not from a match's first moments, when both players think at once and nothing has been played yet: a few seconds of
  // play, or so much work for so little that no more is needed)
  W._s += s;
  if ((W._s >= 5 && (W._ms >= 2.5 || W._exp >= 2.5)) || W._ms >= 40) {
    W.speed = W._exp / W._ms;
    // (that is for good, so not on a page's first seconds, when the whole sea is starting: 25 seconds of play, or a
    // minute and a half of work)
    if (!W.slow && (W._s >= 25 || W.stats.ms >= 90000) && !BANDS.some((b, i) => plays(i))) {
      W.slow = true;
      console.warn('[watchful-eye] this device plays the watched matches at ' + W.speed.toFixed(2) + ' of the speed they were measured at, too slow for any rank: the camera watches the crowd\'s bots');
      for (const k in W.heroes) if (W.heroes[k].slot == null) drop(W.heroes[k]);
    }
  }
}

/** Seconds of a band's play one worker makes in a second. */
export function rateOf(band) { return (W.speed == null ? 1 : W.speed) / COST[band]; }
// what to count on for a match still to be played: a good deal less than measured, as one match costs more than another
// of its band and the worker finishes the decision it's on before it turns to a match running short
const COUNTED = .75;
function rate(h) { return COUNTED * (W.speed == null ? .7 : Math.min(W.speed, W.lately || W.speed)) / cost(h); }

/** Whether this device can show a band: its workers together keep up with one match always on screen, and one match
 *  doesn't take minutes to get ready. Until the speed is known, only the bands that cost least. */
export function plays(band) {
  if (W.speed == null) return COST[band] <= COST[0] * 1.2;
  const r = rateOf(band), n = W.workers.filter((x) => x.alive).length;
  return r >= .4 && r * n >= 1;
}

function ahead(h) { return h.q.length - h.at; }                     // frames played ahead of the display
function need(h, stay) { return Math.min(CAP, Math.max(0, stay * (1 - rate(h))) + MARGIN) * FPS; }

/** Whether another match should be got ready, and by whom: the worker with the least to do. */
export function wants() {
  if (!W.on || W.slow) return -1;
  let best = -1, bn = PER_WORKER;
  W.workers.forEach((x, w) => {
    if (!x.alive || !x.ready) return;
    const n = Object.values(W.heroes).filter((h) => h.w === w && !h.ended).length;
    if (n < bn) { bn = n; best = w; }
  });
  return best;
}

/** The ready match least worth going to makes way for another; the worker it leaves free. */
export function makeRoom() {
  const L = ready().sort((a, b) => worth(a) - worth(b)); if (!L.length) return -1;
  drop(L[0]); return L[0].w;
}

/** Start playing a match ahead. `m`: { tr: [a, b], band: [i, j], seed, forSlot } (forSlot: the light match on screen
 *  whose next round this would be). */
export function prepare(w, m) {
  const key = W.next++;
  const h = W.heroes[key] = { key, w, tr: m.tr, band: m.band, seed: m.seed, forSlot: m.forSlot, q: [], at: 0, got: 0, shown: 0, slot: null, ready: false, ended: false, playing: false, acc: 0, dry: false };
  W.workers[w].wk.postMessage({ start: key, switches: m.band.map((b) => WATCHED(b) + ' S.human.rank=' + BANDS[b].tr), seed: m.seed, limit: CAP * FPS });
  plan();
  return h;
}

function drop(h) {
  delete W.heroes[h.key];
  if (W.workers[h.w].alive) W.workers[h.w].wk.postMessage({ stop: h.key });
}

/** The matches ready to be visited: far enough ahead at the speed of now, not only at the one they were readied at. */
export function ready() { return Object.values(W.heroes).filter((h) => h.ready && h.slot == null && !h.ended && ahead(h) >= need(h, STAY) * .9); }

/** How good a match is to go and see, from what's known to be coming in it: the ranks, and the big moments ahead. */
export function worth(h) {
  let s = (h.band[0] + h.band[1]) * .35;
  for (let k = h.at; k < Math.min(h.q.length, h.at + STAY * FPS); k++) {
    const ev = h.q[k][1];
    if (ev && ((ev[2] && ev[1] >= 2) || ev[1] === 4 || ev[5] >= 6)) s += .25;
  }
  // (one that has waited goes up the list, so none is kept for ever: how likely each rank is was settled when it was drawn)
  return s + (performance.now() - h.since) / 20000;
}

/** Give a match a slot of the sea: from here the slot shows it, standing at its first frame until it's in view. */
export function bind(h, slot) {
  const S = W.SEAW;
  h.slot = slot; W.bound[slot] = h; S.bound[slot] = true;
  S.pause(slot, true); S.ev[slot] = [];
  S.snap[slot] = h.q[h.at][0];
}

/** A slot goes back to the crowd (its new match is the caller's to ask for). */
export function unbind(slot) {
  const h = W.bound[slot]; if (!h) return;
  delete W.bound[slot]; delete W.SEAW.bound[slot];
  drop(h);
}

/** Seconds the match in a slot can go on being watched: Infinity where the worker keeps up (or it isn't one of these). */
export function spare(slot) {
  const h = W.bound[slot]; if (!h) return Infinity;
  const r = h.ended ? 0 : rate(h);
  const s = ahead(h) / FPS - 1;   // (a second kept back: one slow decision)
  return r >= 1 && s > 0 ? Infinity : Math.max(0, s) / Math.max(.05, 1 - Math.min(.95, r));
}

/** Whether a match at the end of a round has the next one in hand; if not the crowd's bots take over there. */
export function goesOn(slot) {
  const h = W.bound[slot];
  return !h || (!h.ended && ahead(h) >= need(h, 10));
}

/** At the edge of a round between the crowd's bots: whether the same players' next round is ready here, and if so theirs
 *  is the match shown from now on. */
export function takeOver(slot) {
  if (W.bound[slot]) return false;
  const h = Object.values(W.heroes).find((x) => x.forSlot === slot && x.slot == null && !x.ended && ahead(x) >= need(x, 20));
  if (!h) return false;
  bind(h, slot); return true;
}

// one display frame's worth of a match in view: every frame due, in order
function play(h, n) {
  const S = W.SEAW, st = W.stats;
  if (h.dry) { if (ahead(h) < REFILL * FPS && !h.ended) return; h.dry = false; }
  for (; n > 0; n--) {
    if (h.ended && h.at + 1 >= h.q.length) {   // its worker stopped, and this is all there was: say so in the state, as the engine would (pair.js)
      if (!S.snap[h.slot][6]) { const s = S.snap[h.slot].slice(); s[6] = 1; S.snap[h.slot] = s; }
      break;
    }
    if (h.at + 1 >= h.q.length) { h.dry = true; st.underruns++; h.acc = 0; console.warn('[watchful-eye] a watched match ran dry (' + (h.shown / FPS).toFixed(1) + ' s in, ranks ' + h.band.map((b) => BANDS[b].band).join(' and ') + ')'); break; }
    h.q[h.at] = null; h.at++; h.shown++; st.frames++;
    const [s, ev] = h.q[h.at];
    S.snap[h.slot] = s;
    if (ev) { const q = S.ev[h.slot] || (S.ev[h.slot] = []); for (let j = 0; j + S.L.EVLEN <= ev.length; j += S.L.EVLEN) q.push(ev.subarray(j, j + S.L.EVLEN)); }
  }
  if (h.at > 1200) { h.q.splice(0, h.at); h.at = 0; }
  const a = ahead(h) / FPS; if (st.minAhead == null || a < st.minAhead) st.minAhead = a;
}

let lastT = -1, lastPlan = 0;
/** Every display frame: the matches in view (`inView(slot)`) play on by the time that has passed. */
export function tick(t, inView) {
  if (!W.on && !Object.keys(W.bound).length) return;
  // time the page wasn't drawing (a hidden tab, a long stall) isn't made up: the match goes on from where it was
  const dt = lastT < 0 ? 0 : Math.min(.25, Math.max(0, t - lastT)); lastT = t;
  for (const slot in W.bound) {
    const h = W.bound[slot];
    if (inView(+slot) && !h.playing) { h.playing = true; W.stats.visits++; }
    if (!h.playing || W.SEAW.manualMode) continue;
    if (h.dry) W.stats.dryMs += dt * 1000;
    h.acc += dt * FPS;
    const n = Math.floor(h.acc + .5); if (n > 0) { h.acc -= n; play(h, n); }
  }
  const now = performance.now(); if (now - lastPlan > 200) { lastPlan = now; plan(); }
}

// what each worker works on, in order: a match on screen that's running short, then what's nearest to being ready, then
// everything else up to its cap
function plan() {
  W.workers.forEach((x, w) => {
    if (!x.alive || !x.ready) return;
    const L = Object.values(W.heroes).filter((h) => h.w === w && !h.ended).map((h) => {
      const a = ahead(h), limit = h.got + CAP * FPS - a;
      const p = h.playing ? (a < need(h, STAY) ? 0 : 3) : h.forSlot != null && !h.ready ? 1 : !h.ready || a < need(h, STAY) ? 1.5 - Math.min(1, a / need(h, STAY)) * .4 : 4;
      return { key: h.key, limit, p };
    }).sort((a, b) => a.p - b.p);
    if (L.length) x.wk.postMessage({ order: L });
  });
}

/** The recorder's clock: every match in view on by exactly `n` frames, waiting for the workers where they're behind. */
export function advance(n) {
  const L = Object.values(W.bound).filter((h) => h.playing);
  return new Promise((res) => {
    const go = () => {
      if (L.some((h) => ahead(h) <= n && !h.ended)) { W.wait = go; plan(); return; }
      W.wait = null; L.forEach((h) => { if (W.bound[h.slot] === h) play(h, n); }); res();
    };
    go();
  });
}
