# Watchful Eye

An endless sea of Tetris matches, played by bots. Watched over by a wandering eye.

**Live:** https://ma1achy.github.io/watchful-eye/

## Embedding

```html
<iframe src="https://ma1achy.github.io/watchful-eye/?still" style="width:100%;aspect-ratio:16/9;border:0"
        title="Watchful Eye" loading="lazy"></iframe>
```

It fills whatever size it's given. Options in the address:

- `?seed=123`: a particular sea (otherwise a new one each visit)
- `?still`: no dragging or scrolling, so an embed never takes the page's scroll
- `?js`: the original JavaScript bots instead of the WebAssembly engine
- `?labels=0`: without the line at the foot that says who's playing
- `?timing`: the start-up timings, in a corner (they're always in the console)

## Who's playing

The players are TETRA LEAGUE's. Each gets a rating (TR) drawn from the league's real spread of ranks (35,715 ranked
players, 20 December 2026: `src/match/league.js`) and an opponent near it, as matchmaking gives. So most of the sea is
B to A and in no hurry, and an X+ is about one player in five hundred. Only totals by rank are used: nothing about any
player is here, and the page asks TETR.IO for nothing.

How a player plays follows from their band:

- **The matches the camera goes to** are played by Four's Superposition bot, as a person of that rank: the pace and where
  it slows, misdrops, wasted keys, how often it finds the best placement, all from the totals of people's League games by
  band. The camera's matches lean to the higher ranks (twice as likely for every two ranks up).
- **The crowd** is a light bot, thousands of times cheaper. It has the band's pace, near enough its share of wasted
  keys, and its attack a piece up to about .6 (people from U up make about .8). It can't misdrop at speed: from U up it
  makes no slips at all, and below that only with the stack high, fewer than people do (`src/match/traits.js`).

People's play was measured for the ranks around X+, X, U, S, A and B+: anyone between plays as the nearest. **Below B+
nothing was measured well enough, and that's over a third of the league. They play the B+ band's figures**, faster and
cleaner than they should be, and the line at the foot says so: `C+ (plays as B+)`.

## The watched matches

The Superposition bot thinks for a few hundred milliseconds a piece, on one thread, so these matches can't be played
live. Two workers of their own (one below four cores, three from eight) play them ahead, from an empty board; the page
keeps every frame and plays them back in order, on the display's clock, from when they come into view. A match is only
visited once it's far enough ahead to last. It's put on a tile out of view as the camera sets off, so nothing changes
where it can be seen; a match that's clicked on goes on with its own two bots and is taken over at the end of a round,
if the next is ready by then. If one runs low the camera moves on.

Which ranks a device can play is measured as it goes (`plays` in `src/engine/watched.js`). One too slow for any of
them says so in the console, stops those workers, and the camera watches the crowd.

What the bot is, search and all, is one line: `WATCHED`, in `src/engine/watched.js`. Up to S it has its full search; from U
up a smaller one, about half the work, which plays those ranks just as near to people. (Below U the smaller one attacks harder
than people of the rank do.)

## How it's put together

Every match runs in WebAssembly in a worker: the crowd's in a pool (one per spare core), the watched ones in their own.
Each is the engine and two bots. The page draws the latest snapshot each match has sent, with one fragment shader over a texture atlas of every board, and a
camera that roams the sea and picks what to look at.

```
index.html            the page shell: meta tags, preloads, one module script
css/sea.css
assets/               link-preview image and icons
engine/four_sea.wasm  the engine and bots (built from Four's crates/four-sea; see tools/sync-engine.sh)
data/                 the bots' opener book (book.txt) and setup library (setups.txt), Four's own, read by the module at
                      start-up. The others are what the library first grew from; nothing reads them
dist/                 the built scripts the page loads (npm run build; committed, since Pages serves them as they are)
src/
  main.js             start-up order, the frame loop, the preload and reveal
  options.js          what the address asks for
  caption.js          the line that says who's playing
  reveal.js           the preload state: boards hidden, then shown together
  engine/             the WebAssembly side
    module.js         the module as a worker holds it: started, given its data, and made to say why when it stops
    pool.js           the crowd's workers, matches added and replaced, snapshots and events in, the readiness rule
    worker.js         one of them: steps its matches on their own clocks, head starts first (built as dist/worker.js)
    watched.js        the watched matches: the bot they are, playing ahead, playing back, what the device can manage
    watch-worker.js   their worker (built as dist/watch.js)
    boot.js           compiling the module once and fetching the book and setups, all in parallel
    layout.js         the snapshot and event layout, confirmed by the module
    game-view.js      what the sea reads a game through (a snapshot dressed as the old game object)
    shapes.js         piece shapes for drawing holds, queues and the active piece
  match/              one pair of bots and everything the page adds on top
    league.js         ranks and ratings: the league's spread, the bands people were measured in
    traits.js         a band as the crowd's bots can play it, and what they can't
    pair.js           the match driver: players, rounds, reading snapshots and lock events, interest for the camera
    habits.js         habits a player has on for a spell; reading the other board late
    pace.js           human pace and slips (for the JavaScript bots)
    garbage.js        garbage waiting and ready
    reading.js        reading a board as a viewer would: surface, T-slots, intentions, a summary
  world/              the sea itself
    sea.js            tiles and which game each shows, the frame: what's in view, fidelity, painting, drawing
    paint.js          painting each game into the atlas
    slots.js          the tile-to-game hash (the shader has the same one)
  camera/
    camera.js         the director: flights, framing a board or a match, roaming, input
    flight.js         the shape of a camera move
  render/
    sea-shader.js     the sea's fragment shader, assembled from shaders/
    shaders/*.glsl    uniforms, noise, inks, cells, boards, and the far, middle and near prints
  gl/
    minigl.js         full-screen passes in WebGL 2, with background shader compiles
    shaders/          the common header and the vertex shader
  input/pointer.js    the pointer, for the sea's light
  debug/timing.js     start-up timings
  legacy/scantetris.js  the original JavaScript engine and bots (?js only; built as dist/legacy.js)
tools/
  build.mjs           bundles src/ into dist/ with esbuild
  sync-engine.sh      builds the module from a Four checkout, optimises it with wasm-opt, and takes Four's data with it
  export-data.cjs     writes out the JavaScript engine's own book and setups (data/*.raw.txt)
  shots.mjs           screenshots at several screen shapes, with timings and page errors
  bench/engine.html   how long the matches take to be ready, without drawing
  bench/decision.html what one of the watched bot's decisions costs in this browser
  bench/watch.mjs     the page left to itself: frames, the watched matches, anything that ran dry or changed in view
```

## Working on it

```sh
npm install
npm run build            # or: npm run watch
npm run serve            # http://localhost:8080/
npm run shots            # with the server running: screenshots in shots/
npm run engine -- ../Four   # engine/four_sea.wasm and its data from a Four checkout
```

Open `/tools/bench/engine.html?n=160` on the local server for the engine's start-up time on its own.
