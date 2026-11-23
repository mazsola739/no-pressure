# Architecture

No Pressure is a React app that hosts a single 2D canvas game. React handles only loading, the
input area and the end screen. Everything inside the canvas is drawn by plain TypeScript every frame.

```mermaid
flowchart TD
  main[main.tsx] --> App[App.tsx<br/>loading · end screen]
  App -->|loadAssets| assets[assets.ts<br/>font · sprites · kitten · sounds]
  App --> GameView[components/GameView.tsx<br/>canvas + press area]
  GameView -->|new Game| Game[Game.ts<br/>loop · blur · reset]
  Game --> Time[time.ts<br/>game clock + timeouts]
  Game --> Actors[Actors.ts<br/>button travel · creatures · endings]
  Game --> Console[Console.ts<br/>runs the steps · lights · endings]
  Game --> Stage[Stage.ts<br/>draws each frame]
  Console --> puzzles[puzzles.ts<br/>the 39-step run]
  Console --> Screen[ButtonScreen.ts<br/>the cap's display]
  Console --> audio[audio.ts]
  puzzles --> Screen
  puzzles --> Actors
  Stage --> scenery[draw/scenery.ts<br/>wall · porthole · gauge · sea]
  Stage --> creatures[draw/creatures.ts<br/>rat · spider]
  Stage --> layout[layout.ts<br/>positions · painting frames]
  assets -.->|drawn art, if any| Stage
```

## Module cards

### `main.tsx` · entry
Mounts `<App />` in React strict mode and loads `styles.css`.

### `App.tsx` · shell
- **Does:** loads the assets once, shows "LOADING" (or the error), mounts the game, unlocks audio
  on the first gesture, and shows "THE END" with the author link and about text.
- **Talks to:** `assets.ts`, `audio.ts`, `GameView`, `resources.credits`.

### `components/GameView.tsx` · bridge
- **Does:** creates the `Game` on a canvas and disposes it on unmount. Pointer input on the
  invisible press area (the column over the button) is forwarded one pointer at a time as
  `pointerDown(id)` / `pointerUp(id)`:
  - the left mouse button (followed by its button bit, so chords with other buttons work), a pen,
    or any number of fingers;
  - each pointer is captured, so a release outside the column still arrives;
  - switching windows or hiding the tab sends `releaseAll()`;
  - `touch-action: none` keeps long holds from turning into scrolls, zooms or long-press menus.
- **Note:** the game is created once per asset set; callbacks are read through a ref, so changing
  them doesn't restart the game.

### `game/Game.ts` · loop
- **Owns:** `Time`, `Actors`, `Console` and `Stage`.
- **Does:** runs `requestAnimationFrame`, steps the world (`actors` → `console` → `stage.draw`),
  resizes the canvas (device pixel ratio capped at 2), applies the CSS blur (fading and
  underwater), and pauses the sound while the tab is hidden (the game gets no frames then).
- **API:** `pointerDown`, `pointerUp`, `releaseAll`, `setHeld` (one virtual pointer, for the dev
  console), `reset`, `setBlurAmount`, `setUnderwater`, `step(seconds)`, `dispose`.
- **Dev:** exposes itself as `window.game` in development builds.

### `game/Console.ts` · rules and timeline
- **Owns:** the run (`puzzles`), the current step, the cap's screen, and the light state read by
  the stage: `theme`, `glow`, `glowColor`, `lampFraction`, `gauge`, and `blackout` (a power cut a
  step sets: the stage puts out the room light, the work lamps, the lamp ring and the screen).
- **Does:** counts presses, ticks once per lamp that goes out, judges the current step, and plays
  the fail (`lose`) and escape (`win`) timelines.
- **Input:**
  - The button is held while a pointer that went down during the current step is down. Pointers
    already down when a step starts, or during an info screen, are ignored (`stalePointers`),
    so another finger can still press and let go.
  - A press counts the moment it starts. Presses that arrive between two frames are all counted
    (`pendingDowns`), even if they were let go before the frame; they show as one press.
  - When a step is decided, the button goes dark 80 ms later, so the deciding press still sinks
    lit.
- **Implements:** `PuzzleHost`, the interface puzzles use to talk back.

### `game/puzzles.ts` · content
- **Exports:** `Puzzle`, `PuzzleHost` and `createPuzzles(host)`.
- **Does:** builds a randomized run of 39 steps from 28 groups (`GROUP_ORDER`).
- **See:** [PUZZLES.md](PUZZLES.md) for every step and its solution.

### `game/Actors.ts` · moving things
- **State only, no drawing:**
  - the button travel (`buttonHeight`; the cap goes all the way down on every press, only for show);
  - the rat scene (`walk`, `stand`, `leave`, `ending`);
  - the spider's spring drop;
  - the kitten timer;
  - flood, hatch and climb timers;
  - screen shake.
- **API used by puzzles:** `animateRat`, `jumpscare`. (`spiderScare` and `hideSpider` still work, but no step uses the spider at the moment.)

### `game/Stage.ts` · renderer
- **Does:** draws a frame from `Console` and `Actors`.
- **Caches:**
  - the painted wall and porthole ring, redrawn when the window is resized;
  - a grain tile.
- **Order:**
  1. wall
  2. darkness
  3. drips
  4. the button's flickering coloured light
  5. gauge and valve wheel, each under its own work lamp
  6. hatch light
  7. walking rat
  8. porthole, lamps and cap with the screen
  9. rat on the button
  10. spider
  11. flood
  12. outside scene while climbing
  13. kitten
  14. underwater tint
  15. vignette
  16. grain

### `game/layout.ts` · where things are
- `porthole(w, h)`: the porthole's centre and radius `r`, which everything is sized from.
- `wallFeatures(w, h)`: the pipes, valve wheel, gauge, floor, drip line and the rat's ground line.
  On near-square and 3:4 portrait screens there's no room above the porthole, so the gauge moves
  out into the corner (and up over the pipes if needed) until it clears the ring.
- `Frame`: a reference area mapped onto the screen.
  - Code-drawn wall: the identity.
  - Painted wall or sunrise: the painting scaled to cover the screen. The features follow the
    painting.
- `keepOnScreen`: pulls the wheel and gauge inside the screen if a crop would cut them.
- `placeRound`: uses the painted position for the wheel or gauge unless it would land under the
  porthole (near-square screens); then it falls back to the code-drawn wall's spot for that
  screen.
- `Stage.ratGround()`: the painted floor line, but never lower than 94% of the screen height.

### Drawn art (`assets.ts` → `Stage`)
`loadArt()` reads `public/art/manifest.json` (written by `scripts/import-art.py`) and loads the
listed pictures. If the manifest is missing or broken, or a picture fails, the game falls back
to the code drawing for that piece. `Stage` passes each picture to the function that would
otherwise draw it:
- `paintBezel(…, ring)`
- `paintBulkhead(…, wall)`
- `drawValveWheel(…, art)`
- `drawGauge(…, face)`
- `drawSpider(…, art)`
- `drawRat(…, ratArt)`
- `drawSunrise(…, painting)`

Anchors and canvases are in [ART-BRIEF.md](ART-BRIEF.md).

### `game/draw/scenery.ts` · backdrops
- `paintBulkhead`: the riveted wall, rust, grime, pipes and floor grating (static).
- `paintBezel`: the bronze porthole ring with patina, bolts and lamp sockets (static).
- `drawGauge`: the gauge with a trembling needle.
- `drawValveWheel`: the red valve wheel with its 5 spokes. It is drawn every frame, after the
  room's darkness, under its own lamp, because a step asks the player to count its spokes.
- `drawSunrise`, `drawHatchRim`: the outside scene.
- `DRIPS`: where water drips.
- `seeded()`: repeatable random numbers.

### `game/draw/creatures.ts` · creatures
- `drawRat(ctx, x, y, size, pose)`: the clockwork rat, seen from the side. It walks, rears up,
  and has a silhouette mode for the sunrise.
- `drawSpider(ctx, x, y, size, seconds, rim)`: the hanging spider, seen from the front, with
  twitching legs.

### `game/ButtonScreen.ts` · the cap's display
A 512×512 offscreen canvas: glowing text, lines, circles and sprites from the sprite sheet. The
stage draws it onto the cap with scan lines and flicker.

### `game/audio.ts` · sound
- **Does:** plays sounds with the Web Audio API.
  - Every sound is decoded once into an `AudioBuffer`. Each play is a buffer source through its
    own gain into a master gain.
  - A sound overlaps itself up to its `count`; one more play stops its oldest voice.
  - Tags (`music`, `flood`, `underwater`) let a playing voice be stopped.
  - The `AudioContext` is created and resumed on the first user gesture (a mouse press, a
    finger lifted, a key). Until then, and while it is paused, sounds are dropped, not queued;
    only a looping sound (the music) asked for while it is paused starts once it runs.
  - It is suspended while the tab is hidden. Every later gesture resumes it if it stopped (iOS
    stops it after a call or a trip to the background).
  - On iOS before 16.4 the ring/silent switch silences Web Audio; from 16.4 the game asks for the
    playback audio session, so it sounds like `<audio>` elements would.
- **Why not `<audio>` elements:** iOS unlocks those one by one and only inside a gesture, while
  the game starts sounds from its frame loop; iOS also ignores their volume.

### `game/time.ts` · clock
Game time with timeouts that advance only as the game steps. Timelines freeze with the game
and never drift from it.

### `game/resources.ts` · settings
- `config`: volume, mute, max time step.
- `credits`: the end-screen link and text.
- `resources`: the font, images and every sound with its volume and how often it may overlap.

## A frame

```mermaid
sequenceDiagram
  participant RAF as requestAnimationFrame
  participant G as Game
  participant A as Actors
  participant C as Console
  participant P as Current puzzle
  participant S as Stage
  RAF->>G: update(timestamp)
  G->>G: time.addElapsedSeconds (fires due timeouts)
  G->>A: update(dt): button travel, creatures, timers
  G->>C: update(time)
  C->>C: lamps tick, read held and new presses
  C->>P: update(...), getState(...)
  P-->>C: null / pass / fail
  G->>S: draw(console, actors, seconds)
```

## A step's life

```mermaid
stateDiagram-v2
  [*] --> Active: nextPuzzle() → setup()
  Active --> Active: undecided
  Active --> Pause: decided (pass or fail)
  Pause --> Active: passed → chime, next step
  Pause --> Lose: failed
  Pause --> Win: final step passed
  Lose --> [*]: reset after 11.5 s
  Win --> [*]: THE END after 46 s
```

## The two endings

**Failing** (`Console.lose`):

| Time | What happens |
|---:|---|
| 0 s | Wrong sound, music stops, red alarm, the lamps blink, a death message and skull on the screen, shake |
| 0.9 s | Big shake; water starts rising (`sound__flood`) |
| 5.2 s | Underwater: blue tint, blur, `sound__underwater` |
| 7 s | The light dies |
| 11.5 s | Reset (in dev builds: resume at the failed step) |

**Escaping** (`Console.win`):

| Time | What happens |
|---:|---|
| 0 s | Music stops |
| 1 s | Rushing water sound |
| 2–8.5 s | "SURFACING" with the depth counting down 65 → 0 m. The lamp ring fills, a tick at each step, small shakes. |
| 9.5 s | "YOU MADE IT!" with the smile |
| 13 s | "UNLOCKING HATCH" |
| 18 s | Lights off |
| 21 s | Surfacing sound |
| 24 s | The hatch opens: a shaft of daylight |
| 25 s | Creak; a slow daylight blur |
| 28 s | The view climbs out into the sunrise |
| 30 s | Ending music |
| 36 s | The clockwork rat climbs onto the hatch rim |
| 46 s | THE END with the author link |

## Layout

Everything is sized from **`r`, the porthole's outer radius**:
`r = min(width × 0.42, height × 0.36)`. The porthole is centred at `(width / 2, height × 0.47)`.

| Part | Where |
|---|---|
| Lamp ring | radius 0.725 r, 24 lamps, lamp 0 at the top, counting anticlockwise |
| Bolts | radius 0.86 r, 8 |
| Cap | radius 0.535 r; the screen fills 87% of its width |
| Gauge | right of the porthole on wide screens; above it on tall ones |
| Valve wheel | left of the porthole on wide screens; below it on tall ones |
| Floor | from 0.88 × height |

The press area is a centred column over the porthole: 72 % of the screen height wide, but never
wider than the screen.

## Development helpers

These exist only in `npm run dev` builds:

- **Checkpoint:** after a failure, the run resumes at the failed step.
- **`window.game`:** the running game. Useful calls:
  - `game.actors.jumpscare()`, `game.actors.spiderScare()`, `game.actors.startFlood()`,
    `game.actors.animateRat('RatWalk')`
  - `game.console.win()` plays the whole escape ending.
  - `game.step(1 / 60)` advances one frame by hand. This is handy when the tab is hidden and the
    browser has stopped animating it.
