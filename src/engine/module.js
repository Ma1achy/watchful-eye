// The WebAssembly module as a worker holds it: started, given the bots' book and setup library, and made to say why
// when something goes wrong. Shared by the crowd's workers and the watched match's.
export const EVLEN = 498;

/** Start the module and load the bots' data. Throws, with the module's own reason, where any of it is refused. */
export async function openModule({ module, book, setups }) {
  const E = (await WebAssembly.instantiate(module, {})).exports;
  const words = (ptr, len) => new TextDecoder().decode(new Uint8Array(E.memory.buffer, ptr, len));
  const why = () => words(E.sea_error_ptr(), E.sea_error_len()) || 'no reason given';
  const put = (text) => { const b = new TextEncoder().encode(text); const p = E.sea_alloc(b.length); new Uint8Array(E.memory.buffer, p, b.length).set(b); };
  const it = {
    E, put, why, len: E.sea_snapshot_len(),
    // a call that trapped: what the module's panic said, and if it said nothing what the browser did
    reason(e) {
      const n = E.sea_panic_len();
      return (n ? words(E.sea_panic_ptr(), n) + ' ' : '') + '(' + (e && (e.stack || e.message) || e) + ')';
    },
    // why match `i` stopped by itself (an engine error, not a panic); '' while it runs
    fault(i) { const n = E.sea_fault(i); return n ? words(E.sea_error_ptr(), n) : ''; },
    // the match's state and its locks since the last call, copied out
    snapshot(i) { return new Int32Array(E.memory.buffer, E.sea_snapshot(i), it.len).slice(); },
    events(i) { const n = E.sea_drain(i); return n ? new Int32Array(E.memory.buffer, E.sea_events_ptr(), n * EVLEN).slice() : null; },
  };
  try {
    put(book); it.books = E.sea_book();
    if (!it.books) throw new Error('data/book.txt: no line in it could be read');
    put(setups); it.setups = E.sea_setups();
    if (!it.setups) throw new Error('data/setups.txt refused: ' + why());
  } catch (e) {
    throw e instanceof WebAssembly.RuntimeError ? new Error(it.reason(e)) : e;
  }
  return it;
}
