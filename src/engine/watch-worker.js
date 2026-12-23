// The watched matches' worker: the Superposition bot on both seats, played ahead of the display. One decision can take
// most of a second here, so nothing on screen ever waits on it: each match is run on into the future, every frame's
// state and locks are sent to the page, and the page plays them back on its own clock (watched.js). Built as its own
// file (dist/watch.js), so it never holds up a crowd worker.
//
// The page says which matches there are, how far each may run (`limit`, in frames) and in what order to work on them.
import { openModule } from './module.js';

const BATCH_FRAMES = 30, BATCH_MS = 120;   // a batch goes to the page at whichever comes first (a decision isn't cut)
let M = null, given = null, restarts = 0;
let matches = {}, order = [], free = [], running = false, pending = [];
const ch = new MessageChannel();
ch.port1.onmessage = work;

self.onmessage = (e) => {
  const d = e.data;
  if (d.init) { given = d; open(); return; }
  if (!M) { pending.push(d); return; }
  guard(() => handle(d));
};

function open() {
  openModule(given).then((m) => {
    M = m; free = [];
    postMessage({ ready: true, len: M.len });
    const q = pending; pending = [];
    guard(() => { q.forEach(handle); });
  }, (e) => postMessage({ dead: String(e && e.message || e) }));
}

// anything that goes wrong is told in full; a panic ends the module, so a new one is started (a few times, not for ever)
function guard(f) {
  try { f(); } catch (e) {
    const why = M.reason(e), trap = e instanceof WebAssembly.RuntimeError;
    const lost = Object.keys(matches).map(Number);
    matches = {}; order = []; running = false;
    if (!trap || restarts >= 3) { postMessage({ dead: why, lost }); M = null; return; }
    restarts++; M = null;
    postMessage({ trapped: why, lost });
    open();
  }
}

function handle(d) {
  if (d.start) {
    // two people of these ratings, from an empty board: the bot's switches, then the band each plays by
    let i = free.pop();
    if (i == null) { i = M.E.sea_add(1, 1, d.seed); if (i < 0) throw new Error('match refused: ' + M.why()); }
    else if (M.E.sea_replace(i, 1, 1, d.seed) < 0) throw new Error('match refused: ' + M.why());
    d.switches.forEach((sw, p) => {
      M.E.sea_human(i, p, 1);
      M.put(sw);
      if (!M.E.sea_switches(i, p)) throw new Error('switches refused: ' + M.why());
    });
    matches[d.start] = { key: d.start, i, frame: 0, limit: d.limit };
    order.push(d.start);
  }
  if (d.stop && matches[d.stop]) { free.push(matches[d.stop].i); delete matches[d.stop]; order = order.filter((k) => k !== d.stop); }
  if (d.order) {
    order = d.order.map((o) => o.key).filter((k) => matches[k]);
    d.order.forEach((o) => { if (matches[o.key]) matches[o.key].limit = o.limit; });
  }
  if (!running) { running = true; ch.port2.postMessage(0); }
}

function work() {
  if (!M) { running = false; return; }
  const m = order.map((k) => matches[k]).find((x) => x.frame < x.limit);
  if (!m) { running = false; return; }
  guard(() => {
    const t0 = performance.now(), snaps = [], evs = [];
    let ms = 0;
    while (m.frame < m.limit && snaps.length < BATCH_FRAMES && ms < BATCH_MS) {
      M.E.sea_step(m.i, 1); m.frame++;
      snaps.push(M.snapshot(m.i)); evs.push(M.events(m.i));
      ms = performance.now() - t0;
    }
    const fault = M.fault(m.i);
    postMessage({ batch: m.key, snaps, evs, ms, fault }, snaps.concat(evs.filter(Boolean)).map((a) => a.buffer));
    if (fault) { delete matches[m.key]; order = order.filter((k) => k !== m.key); }
    ch.port2.postMessage(0);   // the page's messages get in between batches
  });
}
