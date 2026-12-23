// The page left to itself in headless Chromium for a while, and how it did: start-up, frames a second, the watched
// matches (watched.js) with their decisions' cost and any time one ran dry, memory, the pace each played at by band,
// and every fault or page error. Serve the site first (npm run serve). Usage:
//   node tools/bench/watch.mjs [base url] [seconds] [WxH]
// CHROMIUM names a browser to use instead of Playwright's own.
import { chromium } from 'playwright';

const base = process.argv[2] || 'http://localhost:8080/', secs = +(process.argv[3] || 60);
const [width, height] = (process.argv[4] || '1280x720').split('x').map(Number);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info'] });
const page = await browser.newPage({ viewport: { width, height } });
const errors = [], warnings = [];
page.on('pageerror', (e) => errors.push(e.stack || e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); if (m.type() === 'warning' && !m.text().includes('GL Driver Message')) warnings.push(m.text()); });
await page.addInitScript(() => {
  window.__frames = []; let last = 0;
  // and every match in view, frame by frame: it may only change (other bots, another game, a step back in time) with its
  // boards out of sight (hidden or fading in) or its round just over
  window.__jumps = []; window.__rests = []; window.__on = { watched: 0, crowd: 0, away: 0 }; let was = {}; const drawn = {};
  const look = (dt) => {
    const S = window.SEAW, C = window.__C; if (!S || !S.on || !C || !S.watched) return;
    const now = performance.now(), is = {};
    for (const id in S.seen) {
      if (S.seen[id].t === drawn[id] || !S.snap[id]) continue;   // (not drawn since the last frame)
      drawn[id] = S.seen[id].t;
      const s = window.__sea._pairs[id].shown(); if (!s) continue; const h = S.watched.bound[id], a = is[id] = { tile: window.__sea._tileOf(+id), key: h ? h.key : 0, frame: s[0], over: s[1] === 1, on: h && h.playing }, b = was[id];
      if (b && b.tile === a.tile && !b.over && (a.key !== b.key || a.frame < b.frame)) window.__jumps.push({ t: Math.round(now), id: +id, from: b, to: a, cs: +C.cam.cs.toFixed(2) });
    }
    was = is;
    const f = window.__sea.focusSlot(), on = C.resting() ? (S.bound[f] ? 'watched' : 'crowd') : 'away', last = window.__rests[window.__rests.length - 1];
    window.__on[on] += dt;
    if (on !== 'away') { const as = on + ' ' + f; if (!last || last.as !== as) window.__rests.push({ as, at: Math.round(now / 1000), tr: window.__sea.who().tr.map(Math.round), came: window.__mood || 'opening', ready: S.watched.ready, s: 0 }); window.__rests[window.__rests.length - 1].s += dt; }
  };
  const f = (t) => { if (last) { window.__frames.push(t - last); look((t - last) / 1000); } last = t; requestAnimationFrame(f); }; requestAnimationFrame(f);
});
await page.goto(base);
const t0 = Date.now(), q = (a, p) => a.length ? a[Math.min(a.length - 1, Math.floor(p * a.length))] : 0;
while (Date.now() - t0 < secs * 1000) {
  await page.waitForTimeout(Math.min(30000, secs * 1000 - (Date.now() - t0)));
  const r = await page.evaluate(() => {
    const w = window.SEAW && window.SEAW.watched, f = window.__frames.splice(0).sort((a, b) => a - b);
    return { f, load: window.SEAW && window.SEAW.load, nw: window.SEAW && window.SEAW.nw, stats: w && { ...w.stats }, speed: w && w.speed, slow: w && w.slow, faults: window.SEAW && window.SEAW.faults, on: window.__on, jumps: window.__jumps, rests: window.__rests,
      heroes: w && Object.values(w.heroes).map((h) => `${h.band}${h.slot == null ? (h.ready ? ' ready' : ' building') : h.playing ? ' on' : ' sent'} ${((h.q.length - h.at) / 60).toFixed(0)}s`), pace: w && w.pace, heap: performance.memory && performance.memory.usedJSHeapSize / 1e6, timing: window.__timing };
  });
  const s = r.stats;
  console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s: ${(r.f.length / r.f.reduce((a, b) => a + b, 0) * 1000).toFixed(1)} frames a second (median ${q(r.f, .5).toFixed(1)} ms, 99% ${q(r.f, .99).toFixed(0)} ms), crowd load ${(r.load || 0).toFixed(2)} on ${r.nw}, page heap ${(r.heap || 0).toFixed(0)} MB`);
  if (s) console.log(`   watched: speed ${r.speed && r.speed.toFixed(2)}${r.slow ? ' (too slow)' : ''}, ${s.built} built, ${s.visits} seen, ${(s.frames / 60).toFixed(0)} s shown, ${s.underruns} ran dry (${s.dryMs.toFixed(0)} ms), least ahead ${s.minAhead && s.minAhead.toFixed(1)} s, ${(s.ms / Math.max(1, s.decisions)).toFixed(0)} ms a piece, ${s.faults} faults; ${r.heroes.join(', ')}`);
  if (Date.now() - t0 >= secs * 1000 - 100) {
    console.log('start-up: ' + r.timing.map((e) => `${e[0]} ${e[1]}`).join(' | '));
    console.log(`the camera at rest: ${r.on.watched.toFixed(0)} s on watched matches, ${r.on.crowd.toFixed(0)} s on the crowd's; ${r.on.away.toFixed(0)} s travelling`);
    for (const v of r.rests) console.log(`   ${v.at} s: ${v.as.split(' ')[0]}, ${v.tr.join(' and ')} TR, ${v.s.toFixed(0)} s (${v.came}; ${v.ready} watched ready)`);
    console.log(`matches that changed in view: ${r.jumps.length}`, r.jumps.slice(0, 12).map((j) => JSON.stringify(j)).join('\n  '));
    if (r.pace) console.log('pace by band: ' + JSON.stringify(r.pace));
  }
}
await page.screenshot({ path: process.env.SHOT || '/dev/null' }).catch(() => {});
console.log(warnings.length ? 'warnings:\n  ' + warnings.join('\n  ') : 'no warnings');
console.log(errors.length ? 'errors:\n  ' + errors.join('\n  ') : 'no page errors');
await browser.close();
process.exit(errors.length ? 1 : 0);
