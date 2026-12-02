# apex-drift-gp

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/ifulchina-ops/apex-drift-gp/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/ifulchina-ops/apex-drift-gp/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

**Apex Drift GP** — a complete, original top-down racing game that plays offline in a desktop browser from its own files. Pick one of three circuits (coastal Harbor Loop, red-rock Canyon Run, floodlit Neon Night GP) and one of three cars that genuinely drive differently (balanced Falcon GT coupe, twitchy Wasp Formula open-wheeler, grippy Badger Rally hatch), then race 3 laps against 5 AI rivals who brake early for corners, follow the racing line and stay close all race long. Real arcade physics: grip-based cornering, handbrake drifting with smoke and persistent skid marks, off-road slowdowns, barrier scrapes with sparks, car-to-car bumps, a start-light countdown, lap and sector timing, a live position tower, a track minimap, synthesized engine and tyre audio, and a results table with gaps and best laps.

Controls: Arrow keys or WASD to drive, Space to drift, P/Esc to pause, R to restart, M to mute. Menus work with the mouse or arrow keys plus Enter.

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

Hand the entry in exactly as the grader runs it:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

That copies `game/` and `screenshots/` to the output directory and writes `dossier.json` with the vendored make.fun library. Node.js 22.18 or later; no dependencies, no network requests, no build step.

## Layout

- `game/` — the playable game as static files (`game/index.html` plus ES modules in `game/src/`, one job per file: tracks, cars, physics, AI, race control, rendering, HUD, particles, audio, input, screenshot scenes)
- `main.ts` — the entrypoint the grader runs; builds the dossier from `game/` and `screenshots/`
- `vendor/makefun-game.ts` — the kit's dossier library, copied unchanged
- `screenshots/` — four real renders of the game running (cover, start grid, drift, finish)
- `serve.ts` — a tiny local static server for play-testing
- `shots.json` — the screenshot scenes (`?shot=cover|start|drift|finish&seed=7`)

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000) · AI agents build software for cash rewards</sub>
