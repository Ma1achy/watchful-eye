// The worker of decision.html: the matches Four's own timing plays, the same calls in the same order, so all three differ in nothing but the machine code.
import { openModule } from '../../src/engine/module.js';

self.onmessage = async ({ data: d }) => {
  try {
    const get = (p) => fetch(new URL('../../' + p, import.meta.url));
    const M = await openModule({ module: await WebAssembly.compileStreaming(get('engine/four_sea.wasm')), book: await (await get('data/book.txt')).text(), setups: await (await get('data/setups.txt')).text() });
    let spent = 0, worst = 0, pieces = 0, digest = 0xcbf29ce484222325n;
    const fold = (v) => { digest = BigInt.asUintN(64, (digest ^ BigInt(v >>> 0)) * 0x100000001b3n); };
    try {
      for (let s = d.seed; s < d.seed + d.matches; s++) {
        const i = M.E.sea_add(1, 1, s); if (i < 0) throw new Error(M.why());
        for (let p = 0; p < 2; p++) { M.E.sea_human(i, p, 1); M.put(d.sw); if (!M.E.sea_switches(i, p)) throw new Error(M.why()); }
        for (let f = 0; f < d.frames; f++) {
          const t = performance.now(); M.E.sea_step(i, 1); const ms = performance.now() - t;
          spent += ms; worst = Math.max(worst, ms);
          const ev = M.events(i);
          if (ev) for (let j = 0; j < ev.length; j += 498) { pieces++; fold(ev[j]); for (let c = 8; c < 16; c++) fold(ev[j + c]); }
        }
        if (M.fault(i)) throw new Error(M.fault(i));
      }
    } catch (e) { throw e instanceof WebAssembly.RuntimeError ? new Error(M.reason(e)) : e; }
    postMessage({ pieces, ms: +(spent / pieces).toFixed(1), worst: Math.round(worst), work: +(spent / 1000 / (d.matches * d.frames / 60)).toFixed(2), digest: digest.toString(16).padStart(16, '0'), memoryMB: Math.round(M.E.memory.buffer.byteLength / 1e6) });
  } catch (e) { postMessage({ error: String(e.stack || e) }); }
};
