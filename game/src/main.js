// Apex Drift GP entry point: canvas setup, the menu / race / pause /
// results / championship state machine and the fixed-step game loop.
// Simulation runs at 60 Hz regardless of display rate; rendering reads
// the latest state each frame. Best laps and best-lap ghosts persist in
// localStorage per circuit, so every return visit races your own ghost.

import { VIEW, PHYSICS, DIFFICULTIES, formatRaceTime } from './config.js';
import { TRACK_DEFS } from './tracks.js';
import { CAR_CLASSES, PAINTS } from './cars.js';
import {
  createRace, updateRaceTiming, updateLaunch, ghostPositionAt,
  createChampionship, recordChampionshipRound,
} from './race.js';
import { stepCarPhysics, resolveCarCollisions, updateDrafting } from './physics.js';
import { updateAiDriver, avoidTraffic } from './ai.js';
import {
  makeParticleSystem, emitDriftSmoke, emitOffroadDust, emitScrapeSparks,
  emitConfetti, emitSpray, emitBoostFlames, emitDraftStreaks, updateParticles,
} from './particles.js';
import { buildTrackCanvas, makeCamera, updateCamera, renderWorld } from './render.js';
import {
  drawRaceHud, drawMenu, drawPause, drawResults, drawChampionshipStandings,
  drawTouchButtons, TOUCH_BUTTONS, menuHitTest,
} from './hud.js';
import { makeInput, attachInput, readDrivingInput, refreshTouchButtons, wasPressed, endInputFrame } from './input.js';
import { makeAudioEngine, startAudio, updateAudio, beep, playFinishJingle, toggleMute } from './audio.js';
import { setupShotScene } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusLine = document.getElementById('status');
const input = makeInput();
attachInput(input, canvas, VIEW);
input.touchButtons = TOUCH_BUTTONS;
const audio = makeAudioEngine();

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seed = Number(params.get('seed') ?? 7) || 7;

const menu = {
  tracks: TRACK_DEFS,
  cars: CAR_CLASSES,
  paints: PAINTS,
  difficulties: DIFFICULTIES,
  trackIndex: 0,
  carIndex: 0,
  paintIndex: 0,
  modeIndex: 0,
  difficultyIndex: 1,
  bestLapLabel: '',
  trackRects: TRACK_DEFS.map((_, i) => ({ x: 110, y: 238 + i * 64, w: 480, h: 56 })),
  carRects: CAR_CLASSES.map((_, i) => ({ x: 690, y: 238 + i * 64, w: 480, h: 56 })),
  paintRects: PAINTS.map((_, i) => ({ x: 110 + i * 62, y: 522, w: 52, h: 34 })),
  modeRects: [
    { x: 360, y: 126, w: 170, h: 34 },
    { x: 542, y: 126, w: 200, h: 34 },
  ],
  difficultyRects: [
    { x: 862, y: 126, w: 110, h: 34 },
    { x: 984, y: 126, w: 110, h: 34 },
    { x: 1106, y: 126, w: 110, h: 34 },
  ],
  startRect: { x: 830, y: 512, w: 340, h: 56 },
};

let mode = 'menu';
let race = null;
let trackCanvas = null;
let particles = makeParticleSystem();
let camera = makeCamera();
let menuRace = null;
let menuCanvas = null;
let lastBeepSecond = 99;
let finishCelebrated = false;
let championship = null;
let standingsRecorded = false;

function resizeCanvas() {
  const scale = Math.min(window.innerWidth / VIEW.width, window.innerHeight / VIEW.height);
  canvas.width = VIEW.width;
  canvas.height = VIEW.height;
  canvas.style.width = `${Math.floor(VIEW.width * scale)}px`;
  canvas.style.height = `${Math.floor(VIEW.height * scale)}px`;
  canvas.style.left = `${Math.floor((window.innerWidth - VIEW.width * scale) / 2)}px`;
  canvas.style.top = `${Math.floor((window.innerHeight - VIEW.height * scale) / 2)}px`;
  canvas.style.position = 'fixed';
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

function announce(message) {
  if (statusLine) statusLine.textContent = message;
}

// --- persistence: best lap + ghost per circuit (localStorage, guarded).

function storageGet(key) {
  try { return window.localStorage.getItem(key); } catch { return null; }
}
function storageSet(key, value) {
  try { window.localStorage.setItem(key, value); } catch { /* private mode: play on without saving */ }
}

function loadGhost(trackId) {
  const raw = storageGet(`apex-ghost-${trackId}`);
  if (!raw) return null;
  try {
    const ghost = JSON.parse(raw);
    if (ghost && Array.isArray(ghost.frames) && ghost.frames.length > 20) return ghost;
  } catch { /* corrupt save: ignore */ }
  return null;
}

function saveGhost(raceToSave) {
  const ghost = raceToSave.ghost;
  if (!ghost || !ghost.frames || ghost.frames.length <= 20) return;
  const previous = loadGhost(raceToSave.track.def.id);
  if (previous && previous.lapTime <= ghost.lapTime) return;
  storageSet(`apex-ghost-${raceToSave.track.def.id}`, JSON.stringify(ghost));
  storageSet(`apex-bestlap-${raceToSave.track.def.id}`, String(ghost.lapTime));
}

function refreshBestLapLabel() {
  const def = TRACK_DEFS[menu.trackIndex];
  const raw = storageGet(`apex-bestlap-${def.id}`);
  menu.bestLapLabel = raw
    ? `${def.name} best lap ${formatRaceTime(Number(raw))} — your ghost is waiting`
    : `${def.name}: no best lap yet — set one and race your ghost`;
}

function buildMenuBackdrop() {
  menuRace = createRace(TRACK_DEFS[menu.trackIndex], CAR_CLASSES[menu.carIndex], PAINTS[menu.paintIndex], seed, DIFFICULTIES[menu.difficultyIndex].id);
  menuCanvas = buildTrackCanvas(menuRace.track);
  camera.x = menuRace.track.start.x;
  camera.y = menuRace.track.start.y;
  camera.zoom = 0.62;
  refreshBestLapLabel();
}

function startRace(trackIndex = menu.trackIndex) {
  const def = TRACK_DEFS[trackIndex];
  race = createRace(def, CAR_CLASSES[menu.carIndex], PAINTS[menu.paintIndex], seed, DIFFICULTIES[menu.difficultyIndex].id, {
    championship,
    ghost: loadGhost(def.id),
  });
  trackCanvas = buildTrackCanvas(race.track);
  particles = makeParticleSystem();
  camera = makeCamera();
  camera.x = race.player.x;
  camera.y = race.player.y;
  mode = 'race';
  lastBeepSecond = 99;
  finishCelebrated = false;
  standingsRecorded = false;
  announce(`Race started on ${race.track.def.name}. Lap 1 of 3.`);
}

function startFromMenu() {
  if (menu.modeIndex === 1) {
    championship = createChampionship(TRACK_DEFS);
    startRace(0);
  } else {
    championship = null;
    startRace(menu.trackIndex);
  }
}

function stepRace(dt) {
  const locked = race.phase === 'countdown';
  refreshTouchButtons(input);
  const driving = readDrivingInput(input);
  race.player.steer = driving.steer;
  race.player.throttle = driving.throttle;
  race.player.brake = driving.brake;
  race.player.handbrake = driving.handbrake;
  if (locked) updateLaunch(race, driving.throttle, dt);

  updateDrafting(race.cars);
  for (const car of race.cars) {
    if (!car.isPlayer && (race.phase === 'racing' || race.phase === 'finished')) {
      updateAiDriver(car, race.track, dt, race.time, race.player.progress, race);
      avoidTraffic(car, race.cars, race.track);
    }
    stepCarPhysics(car, race.track, dt, locked);
  }
  resolveCarCollisions(race.cars);
  updateRaceTiming(race, dt);
  race.ghostFrame = ghostPositionAt(race);

  const wet = Boolean(race.track.def.wet);
  for (const car of race.cars) {
    emitDriftSmoke(particles, car, dt);
    emitOffroadDust(particles, car, dt);
    emitScrapeSparks(particles, car);
    emitBoostFlames(particles, car, dt);
    emitDraftStreaks(particles, car, dt);
    if (wet) emitSpray(particles, car, dt);
  }
  updateParticles(particles, dt);
  updateCamera(camera, race.player, dt);

  if (race.phase === 'countdown') {
    const second = Math.ceil(race.countdown);
    if (second !== lastBeepSecond && second >= 1 && second <= 3) {
      beep(audio, 440, 0.14, 0.1);
      lastBeepSecond = second;
    }
  }
  if (race.phase === 'racing' && lastBeepSecond !== 0) {
    beep(audio, 880, 0.3, 0.12);
    lastBeepSecond = 0;
  }
  if (race.phase === 'finished' && !finishCelebrated) {
    finishCelebrated = true;
    playFinishJingle(audio);
    emitConfetti(particles, race.player.x, race.player.y - 24, 120);
    saveGhost(race);
    announce(`Finished in position ${race.playerPosition} of 6.`);
  }
  updateAudio(audio, race.player, race.phase === 'racing', wet);
}

function handleMenuInput() {
  const hit = menuHitTest(menu, input.pointer);
  if (hit) {
    if (hit.kind === 'track') { menu.trackIndex = hit.index; buildMenuBackdrop(); }
    if (hit.kind === 'car') menu.carIndex = hit.index;
    if (hit.kind === 'paint') menu.paintIndex = hit.index;
    if (hit.kind === 'mode') menu.modeIndex = hit.index;
    if (hit.kind === 'difficulty') menu.difficultyIndex = hit.index;
    if (hit.kind === 'start') startFromMenu();
  }
  if (wasPressed(input, 'ArrowLeft')) { menu.trackIndex = (menu.trackIndex + TRACK_DEFS.length - 1) % TRACK_DEFS.length; buildMenuBackdrop(); }
  if (wasPressed(input, 'ArrowRight')) { menu.trackIndex = (menu.trackIndex + 1) % TRACK_DEFS.length; buildMenuBackdrop(); }
  if (wasPressed(input, 'ArrowUp')) menu.carIndex = (menu.carIndex + CAR_CLASSES.length - 1) % CAR_CLASSES.length;
  if (wasPressed(input, 'ArrowDown')) menu.carIndex = (menu.carIndex + 1) % CAR_CLASSES.length;
  if (wasPressed(input, 'KeyC')) menu.modeIndex = menu.modeIndex === 1 ? 0 : 1;
  if (wasPressed(input, 'KeyD')) menu.difficultyIndex = (menu.difficultyIndex + 1) % DIFFICULTIES.length;
  if (wasPressed(input, 'Enter')) startFromMenu();
}

function handleRaceKeys() {
  if (mode === 'standings') {
    if (wasPressed(input, 'Enter') || input.pointer.clicked) {
      if (championship && championship.complete) {
        championship = null;
        mode = 'menu';
        buildMenuBackdrop();
      } else if (championship) {
        startRace(championship.roundIndex);
      }
    }
    if (wasPressed(input, 'KeyQ')) {
      championship = null;
      mode = 'menu';
      buildMenuBackdrop();
    }
    return;
  }
  if (wasPressed(input, 'KeyP') || wasPressed(input, 'Escape')) {
    mode = mode === 'paused' ? 'race' : 'paused';
    announce(mode === 'paused' ? 'Paused.' : 'Racing.');
  }
  if (race && race.phase === 'finished' && championship && (wasPressed(input, 'Enter') || input.pointer.clicked)) {
    if (!standingsRecorded) {
      recordChampionshipRound(championship, race.results, race.track.def.name);
      standingsRecorded = true;
    }
    mode = 'standings';
    announce('Championship standings.');
    return;
  }
  if (wasPressed(input, 'KeyR')) startRace(championship ? championship.roundIndex : menu.trackIndex);
  if (wasPressed(input, 'KeyQ')) {
    championship = null;
    mode = 'menu';
    buildMenuBackdrop();
    announce('Back to the menu.');
  }
  if (wasPressed(input, 'KeyM')) {
    const muted = toggleMute(audio);
    announce(muted ? 'Sound off.' : 'Sound on.');
  }
}

function render() {
  ctx.fillStyle = '#0b0e14';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  if (mode === 'menu') {
    if (menuRace && menuCanvas) {
      const drift = performance.now() / 9000;
      camera.x = menuRace.track.start.x + Math.sin(drift) * 60;
      camera.y = menuRace.track.start.y - 40 + Math.cos(drift * 0.7) * 30;
      renderWorld(ctx, menuRace, menuCanvas, particles, camera);
    }
    drawMenu(ctx, menu);
    return;
  }
  if (!race || !trackCanvas) return;
  renderWorld(ctx, race, trackCanvas, particles, camera);
  drawRaceHud(ctx, race);
  if (input.isTouch && mode === 'race' && race.phase !== 'finished') drawTouchButtons(ctx, input.touchPressed);
  if (mode === 'paused') drawPause(ctx);
  if (race.phase === 'finished' && mode !== 'standings') drawResults(ctx, race);
  if (mode === 'standings') drawChampionshipStandings(ctx, race, championship ? championship.complete : false);
}

let accumulator = 0;
let lastTimestamp = performance.now();
function frame(now) {
  const elapsed = Math.min(0.12, (now - lastTimestamp) / 1000);
  lastTimestamp = now;
  if (input.anyInput && !audio.started) startAudio(audio);

  if (mode === 'menu') {
    handleMenuInput();
  } else {
    handleRaceKeys();
    if (mode === 'race' || mode === 'standings') {
      accumulator += elapsed;
      let steps = 0;
      while (accumulator >= PHYSICS.fixedStep && steps < PHYSICS.maxFrameSteps) {
        stepRace(PHYSICS.fixedStep);
        accumulator -= PHYSICS.fixedStep;
        steps++;
      }
      if (steps === PHYSICS.maxFrameSteps) accumulator = 0;
    }
  }
  render();
  endInputFrame(input);
  requestAnimationFrame(frame);
}

if (shotName) {
  const scene = setupShotScene(shotName, seed);
  race = scene.race;
  particles = scene.particles;
  camera = scene.camera;
  trackCanvas = buildTrackCanvas(race.track);
  mode = scene.mode ?? 'race';
  if (scene.championship) championship = scene.championship;
  render();
  window.__shotReady = true;
  window.APEX = { race, mode: () => mode };
} else {
  buildMenuBackdrop();
  window.APEX = { getRace: () => race, mode: () => mode, startRace, startFromMenu, menu };
  requestAnimationFrame(frame);
}
