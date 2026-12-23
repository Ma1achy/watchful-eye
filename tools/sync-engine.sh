#!/usr/bin/env bash
# Builds the WebAssembly module from a checkout of Four and takes the bots' data with it: engine/four_sea.wasm
# (optimised with wasm-opt), data/book.txt and data/setups.txt, all of one commit, so the three always agree.
# Usage: tools/sync-engine.sh /path/to/Four
set -euo pipefail
FOUR="$(cd "${1:?usage: tools/sync-engine.sh /path/to/Four}" && pwd)"
HERE="$(cd "$(dirname "$0")/.." && pwd)"
# the newest stable compiler, not the one Four pins for its own checks: the module comes out about a third faster
TOOLCHAIN="${SEA_TOOLCHAIN:-stable}"
# the machine's own paths are kept out of the module (a panic names its source file: it's Four's own path for it)
export RUSTFLAGS="${RUSTFLAGS:-} --remap-path-prefix=$FOUR=four --remap-path-prefix=${CARGO_HOME:-$HOME/.cargo}=cargo"
# (without its default features: the page's build, which has the bots and none of the words Four keeps about them)
( cd "$FOUR" && cargo "+$TOOLCHAIN" build --locked --release -p four-sea --lib --no-default-features --target wasm32-unknown-unknown )
mkdir -p "$HERE/engine"
OUT="$HERE/engine/four_sea.wasm"
( cd "$HERE" && npx --no-install wasm-opt -O3 --strip-debug \
  --enable-bulk-memory --enable-sign-ext --enable-nontrapping-float-to-int --enable-mutable-globals \
  "${CARGO_TARGET_DIR:-$FOUR/target}/wasm32-unknown-unknown/release/four_sea.wasm" -o "$OUT" )
# the opener book and the setup library as Four has them (it checks every line and shape in its own tests)
# less their comments, but for the first line, which says what the columns are
for f in book setups; do sed '2,${/^#/d;}' "$FOUR/crates/four-sea/data/$f.txt" > "$HERE/data/$f.txt"; done
# Four's own check that a page's module says nothing it shouldn't
node "$FOUR/crates/four-sea/tools/page_module.mjs" "$OUT"
# nothing of this machine, and none of the test data, may be in what's published
for no in "$FOUR" "$HOME/" people_corpus; do
  if grep -aqF -- "$no" "$OUT"; then echo "sync-engine: '$no' is in the module" >&2; exit 1; fi
done
echo "engine/four_sea.wasm: $(wc -c < "$OUT") bytes, data/book.txt: $(wc -c < "$HERE/data/book.txt"), data/setups.txt: $(wc -c < "$HERE/data/setups.txt"), from Four $(git -C "$FOUR" rev-parse --short HEAD)"
