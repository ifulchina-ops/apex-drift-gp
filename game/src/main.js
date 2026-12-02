// Apex Drift GP entry point: canvas setup, the menu / race / pause / results
// state machine and the fixed-step game loop. Simulation runs at 60 Hz
// regardless of display rate; rendering reads the latest state each frame.

import { VIEW, PHYSICS } from './config.js';
import { TRACK_DEFS } from './tracks.js';
import { CAR_CLASSES, PAINTS } from './cars.js';
import { createRace, updateRaceTiming } from './race.js';
import { stepCarPhysics, resolveCarCollisions } from './physics.js';
import { updateAiDriver, avoidTraffic } from './ai.js';
import { makeParticleSystem, emitDriftSmoke, emitOffroadDust, emitScrapeSparks, emitConfetti, updateParticles } from './particles.js';
import { buildTrackCanvas, makeCamera, updateCamera, renderWorld } from './render.js';
import { drawRaceHud, drawMenu, drawPause, drawResults, menuHitTest } from './hud.js';
import { makeInput, attachInput, readDrivingInput, wasPressed, endInputFrame } from './input.js';
import { makeAudioEngine, startAudio, updateAudio, beep, playFinishJingle, toggleMute } from './audio.js';
import { setupShotScene } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusLine = document.getElementById('status');
const input = makeInput();
attachInput(input, canvas, VIEW);
const audio = makeAudioEngine();

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seed = Number(params.get('seed') ?? 7) || 7;

const menu = {
  tracks: TRACK_DEFS,
  cars: CAR_CLASSES,
  paints: PAINTS,
  trackIndex: 0,
  carIndex: 0,
  paintIndex: 0,
  trackRects: TRACK_DEFS.map((_, i) => ({ x: 110, y: 206 + i * 82, w: 480, h: 74 })),
  carRects: CAR_CLASSES.map((_, i) => ({ x: 690, y: 206 + i * 82, w: 480, h: 74 })),
  paintRects: PAINTS.map((_, i) => ({ x: 110 + i * 62, y: 506, w: 52, h: 34 })),
  startRect: { x: 830, y: 492, w: 340, h: 58 },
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

function buildMenuBackdrop() {
  menuRace = createRace(TRACK_DEFS[menu.trackIndex], CAR_CLASSES[menu.carIndex], PAINTS[menu.paintIndex], seed);
  menuCanvas = buildTrackCanvas(menuRace.track);
  camera.x = menuRace.track.start.x;
  camera.y = menuRace.track.start.y;
  camera.zoom = 0.62;
}

function startRace() {
  race = createRace(TRACK_DEFS[menu.trackIndex], CAR_CLASSES[menu.carIndex], PAINTS[menu.paintIndex], seed);
  trackCanvas = buildTrackCanvas(race.track);
  particles = makeParticleSystem();
  camera = makeCamera();
  camera.x = race.player.x;
  camera.y = race.player.y;
  mode = 'race';
  lastBeepSecond = 99;
  finishCelebrated = false;
  announce(`Race started on ${race.track.def.name}. Lap 1 of 3.`);
}

function stepRace(dt) {
  const locked = race.phase === 'countdown';
  const driving = readDrivingInput(input);
  race.player.steer = driving.steer;
  race.player.throttle = driving.throttle;
  race.player.brake = driving.brake;
  race.player.handbrake = driving.handbrake;

  for (const car of race.cars) {
    if (!car.isPlayer && race.phase === 'racing') {
      updateAiDriver(car, race.track, dt, race.time, race.player.progress);
      avoidTraffic(car, race.cars, race.track);
    }
    stepCarPhysics(car, race.track, dt, locked);
  }
  resolveCarCollisions(race.cars);
  updateRaceTiming(race, dt);

  for (const car of race.cars) {
    emitDriftSmoke(particles, car, dt);
    emitOffroadDust(particles, car, dt);
    emitScrapeSparks(particles, car);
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
    announce(`Finished in position ${race.playerPosition} of 6.`);
  }
  updateAudio(audio, race.player, race.phase === 'racing');
}

function handleMenuInput() {
  const hit = menuHitTest(menu, input.pointer);
  if (hit) {
    if (hit.kind === 'track') { menu.trackIndex = hit.index; buildMenuBackdrop(); }
    if (hit.kind === 'car') menu.carIndex = hit.index;
    if (hit.kind === 'paint') menu.paintIndex = hit.index;
    if (hit.kind === 'start') startRace();
  }
  if (wasPressed(input, 'ArrowLeft')) menu.trackIndex = (menu.trackIndex + TRACK_DEFS.length - 1) % TRACK_DEFS.length;
  if (wasPressed(input, 'ArrowRight')) menu.trackIndex = (menu.trackIndex + 1) % TRACK_DEFS.length;
  if (wasPressed(input, 'ArrowUp')) menu.carIndex = (menu.carIndex + CAR_CLASSES.length - 1) % CAR_CLASSES.length;
  if (wasPressed(input, 'ArrowDown')) menu.carIndex = (menu.carIndex + 1) % CAR_CLASSES.length;
  if (wasPressed(input, 'Enter')) startRace();
}

function handleRaceKeys() {
  if (wasPressed(input, 'KeyP') || wasPressed(input, 'Escape')) {
    mode = mode === 'paused' ? 'race' : 'paused';
    announce(mode === 'paused' ? 'Paused.' : 'Racing.');
  }
  if (wasPressed(input, 'KeyR')) startRace();
  if (wasPressed(input, 'KeyQ')) {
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
  if (mode === 'paused') drawPause(ctx);
  if (race.phase === 'finished') drawResults(ctx, race);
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
    if (mode === 'race') {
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
  mode = 'race';
  render();
  window.__shotReady = true;
  window.APEX = { race, mode: () => mode };
} else {
  buildMenuBackdrop();
  window.APEX = { getRace: () => race, mode: () => mode, startRace, menu };
  requestAnimationFrame(frame);
}
