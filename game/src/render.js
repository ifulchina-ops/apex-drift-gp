// World rendering. The circuit itself is painted once onto an off-screen
// canvas (ground, runoff, asphalt, curbs, start line, dressing), then each
// frame blits the visible window under the cars, skid marks and particles.
// A speed-aware camera with lookahead sells velocity without hiding the road.

import { VIEW, WORLD, PHYSICS } from './config.js';
import { clamp } from './random.js';
import { drawCarSilhouette } from './cars.js';
import { drawSkidMarks, drawParticles } from './particles.js';

export function makeCamera() {
  return { x: WORLD.width / 2, y: WORLD.height / 2, zoom: 1, shake: 0 };
}

export function updateCamera(camera, player, dt) {
  const lookX = player.x + player.vx * 0.32;
  const lookY = player.y + player.vy * 0.32;
  const follow = 1 - Math.exp(-4.2 * dt);
  camera.x += (lookX - camera.x) * follow;
  camera.y += (lookY - camera.y) * follow;
  const targetZoom = clamp(1.08 - player.speed / 2600, 0.82, 1.08);
  camera.zoom += (targetZoom - camera.zoom) * (1 - Math.exp(-2.4 * dt));
  camera.shake = Math.max(0, camera.shake - dt * 2.4);
  if (player.scraping || player.bumped) camera.shake = Math.min(1, camera.shake + 0.35);
  player.bumped = false;
}

function traceCentreline(ctx, track, offset) {
  const samples = track.samples;
  ctx.beginPath();
  for (let i = 0; i <= samples.length; i++) {
    const sm = samples[i % samples.length];
    const nx = -Math.sin(sm.angle);
    const ny = Math.cos(sm.angle);
    const x = sm.x + nx * offset;
    const y = sm.y + ny * offset;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function paintGround(ctx, track) {
  const theme = track.def.theme;
  ctx.fillStyle = theme.ground;
  ctx.fillRect(0, 0, WORLD.width, WORLD.height);
  ctx.fillStyle = theme.groundAlt;
  const rng = (i) => {
    const v = Math.sin(i * 127.1) * 43758.5453;
    return v - Math.floor(v);
  };
  for (let i = 0; i < 260; i++) {
    const x = rng(i * 3 + 1) * WORLD.width;
    const y = rng(i * 3 + 2) * WORLD.height;
    const r = 26 + rng(i * 3 + 3) * 70;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.6, rng(i) * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  if (track.def.id === 'harbor') {
    ctx.fillStyle = theme.water;
    ctx.beginPath();
    ctx.ellipse(WORLD.width - 120, 130, 420, 190, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(90, WORLD.height - 80, 360, 150, -0.3, 0, Math.PI * 2);
    ctx.fill();
  }
}

function paintDecor(ctx, track) {
  const theme = track.def.theme;
  for (const d of track.decor) {
    if (d.kind === 'palm') {
      ctx.strokeStyle = '#6b4a2b';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(d.x + d.lean * 14, d.y - d.size * 0.7);
      ctx.stroke();
      ctx.fillStyle = d.shade > 0.5 ? '#2f7a3d' : '#3c8f4c';
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2 + d.lean;
        ctx.beginPath();
        ctx.ellipse(d.x + d.lean * 14 + Math.cos(a) * d.size * 0.42, d.y - d.size * 0.7 + Math.sin(a) * d.size * 0.2, d.size * 0.44, d.size * 0.16, a, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (d.kind === 'rock') {
      ctx.fillStyle = d.shade > 0.5 ? '#8a4f30' : '#9c5f38';
      ctx.beginPath();
      ctx.moveTo(d.x - d.size, d.y + d.size * 0.5);
      ctx.lineTo(d.x - d.size * 0.3, d.y - d.size * 0.8);
      ctx.lineTo(d.x + d.size * 0.5, d.y - d.size * 0.4);
      ctx.lineTo(d.x + d.size, d.y + d.size * 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,220,180,0.35)';
      ctx.beginPath();
      ctx.moveTo(d.x - d.size * 0.3, d.y - d.size * 0.8);
      ctx.lineTo(d.x + d.size * 0.5, d.y - d.size * 0.4);
      ctx.lineTo(d.x, d.y + d.size * 0.1);
      ctx.closePath();
      ctx.fill();
    } else {
      const w = d.size * 2.1;
      const h = d.size * 1.6;
      ctx.fillStyle = '#101830';
      ctx.fillRect(d.x - w / 2, d.y - h / 2, w, h);
      ctx.strokeStyle = d.shade > 0.5 ? 'rgba(57,230,255,0.75)' : 'rgba(255,79,216,0.75)';
      ctx.lineWidth = 2.4;
      ctx.strokeRect(d.x - w / 2, d.y - h / 2, w, h);
      ctx.fillStyle = 'rgba(255,240,180,0.9)';
      for (let wy = -h / 2 + 6; wy < h / 2 - 4; wy += 9) {
        for (let wx = -w / 2 + 6; wx < w / 2 - 4; wx += 10) {
          if (((wx * 7 + wy * 13 + d.size * 31) % 5) < 2.4) ctx.fillRect(d.x + wx, d.y + wy, 4, 4);
        }
      }
    }
  }
  for (const s of track.stacks) {
    ctx.fillStyle = '#22262e';
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e8e8e8';
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.size * 0.45, 0, Math.PI * 2);
    ctx.fill();
  }
}

function paintRoad(ctx, track) {
  const theme = track.def.theme;
  const half = track.def.width / 2;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  traceCentreline(ctx, track, 0);
  ctx.strokeStyle = theme.runoff;
  ctx.lineWidth = track.def.width + PHYSICS.barrierMargin * 2 + 26;
  ctx.stroke();

  for (const side of [-1, 1]) {
    const samples = track.samples;
    for (let i = 0; i < samples.length; i += 3) {
      const a = samples[i];
      const b = samples[(i + 3) % samples.length];
      const off = side * (half + 5);
      ctx.strokeStyle = (Math.floor(i / 3) % 2 === 0) ? theme.curbA : theme.curbB;
      ctx.lineWidth = 11;
      ctx.beginPath();
      ctx.moveTo(a.x - Math.sin(a.angle) * off, a.y + Math.cos(a.angle) * off);
      ctx.lineTo(b.x - Math.sin(b.angle) * off, b.y + Math.cos(b.angle) * off);
      ctx.stroke();
    }
  }

  traceCentreline(ctx, track, 0);
  ctx.strokeStyle = theme.asphalt;
  ctx.lineWidth = track.def.width;
  ctx.stroke();

  traceCentreline(ctx, track, 0);
  ctx.strokeStyle = theme.asphaltAlt;
  ctx.lineWidth = track.def.width * 0.55;
  ctx.stroke();

  ctx.strokeStyle = theme.line;
  ctx.lineWidth = 3;
  ctx.setLineDash([26, 30]);
  traceCentreline(ctx, track, 0);
  ctx.stroke();
  ctx.setLineDash([]);

  for (const side of [-1, 1]) {
    traceCentreline(ctx, track, side * (half - 4));
    ctx.strokeStyle = theme.line;
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  paintStartLine(ctx, track);
  paintDirectionArrows(ctx, track);
  if (track.def.wet) paintPuddles(ctx, track);
}

// Standing water and a wet sheen down the racing surface: darker pools
// with a pale sky reflection, exactly where physics cuts the grip.
function paintPuddles(ctx, track) {
  for (const p of track.puddles) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    ctx.fillStyle = 'rgba(24,38,58,0.55)';
    ctx.beginPath();
    ctx.ellipse(0, 0, p.rx, p.ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(190,215,240,0.28)';
    ctx.beginPath();
    ctx.ellipse(-p.rx * 0.2, -p.ry * 0.25, p.rx * 0.55, p.ry * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.save();
  ctx.globalAlpha = 0.1;
  traceCentreline(ctx, track, 0);
  ctx.strokeStyle = '#cfe4f7';
  ctx.lineWidth = track.def.width * 0.4;
  ctx.stroke();
  ctx.restore();
}

function paintStartLine(ctx, track) {
  const start = track.start;
  const half = track.def.width / 2;
  ctx.save();
  ctx.translate(start.x, start.y);
  ctx.rotate(start.angle);
  const cols = 8;
  const rows = 3;
  const cellW = 12;
  const cellH = (half * 2) / cols;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#f5f7fa' : '#14161c';
      ctx.fillRect(-cellW * rows / 2 + r * cellW, -half + c * cellH, cellW, cellH);
    }
  }
  ctx.restore();
}

function paintDirectionArrows(ctx, track) {
  const samples = track.samples;
  ctx.fillStyle = 'rgba(245,247,250,0.5)';
  for (let i = 20; i < samples.length; i += 46) {
    const sm = samples[i];
    if (sm.curve > 0.5) continue;
    ctx.save();
    ctx.translate(sm.x, sm.y);
    ctx.rotate(sm.angle);
    ctx.beginPath();
    ctx.moveTo(16, 0);
    ctx.lineTo(-8, -9);
    ctx.lineTo(-8, 9);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

export function buildTrackCanvas(track) {
  const canvas = document.createElement('canvas');
  canvas.width = WORLD.width;
  canvas.height = WORLD.height;
  const ctx = canvas.getContext('2d');
  paintGround(ctx, track);
  paintRoad(ctx, track);
  paintDecor(ctx, track);
  return canvas;
}

export function renderWorld(ctx, race, trackCanvas, particles, camera) {
  const player = race.player;
  const shakeX = camera.shake > 0 ? (Math.random() - 0.5) * camera.shake * 7 : 0;
  const shakeY = camera.shake > 0 ? (Math.random() - 0.5) * camera.shake * 7 : 0;

  ctx.save();
  ctx.fillStyle = race.track.def.theme.ground;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.translate(VIEW.width / 2 + shakeX, VIEW.height / 2 + shakeY);
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(-camera.x, -camera.y);

  ctx.drawImage(trackCanvas, 0, 0);
  drawSkidMarks(ctx, particles);

  if (race.track.def.theme.night) drawHeadlights(ctx, race.cars);
  if (race.ghostFrame) drawGhostCar(ctx, race);
  for (const car of race.cars) {
    if (!car.isPlayer) drawCarSilhouette(ctx, car, car.steerActual ?? car.steer);
  }
  drawCarSilhouette(ctx, player, player.steerActual ?? player.steer);
  drawPlayerMarker(ctx, player, race.time);
  drawParticles(ctx, particles);

  ctx.restore();
  if (race.track.def.theme.rain) drawRain(ctx, race.time);
  drawSpeedVeil(ctx, player);
}

// The best-lap ghost: a translucent echo of your fastest lap, racing
// beside you so every corner shows whether you are up or down.
function drawGhostCar(ctx, race) {
  const g = race.ghostFrame;
  const ghostCar = {
    x: g.x, y: g.y, heading: g.heading,
    spec: race.player.spec,
    paint: { body: 'rgba(190,225,255,0.4)', trim: 'rgba(120,180,240,0.4)' },
    braking: false,
  };
  ctx.save();
  ctx.globalAlpha = 0.55;
  drawCarSilhouette(ctx, ghostCar, 0);
  ctx.restore();
}

// Screen-space rain: fast slanted streaks over the whole view, heavier
// the faster the world scrolls beneath them.
function drawRain(ctx, time) {
  ctx.save();
  ctx.strokeStyle = 'rgba(190,215,240,0.4)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  const drops = 130;
  for (let i = 0; i < drops; i++) {
    const seed = i * 137.5;
    const speed = 620 + (i % 7) * 60;
    const x = ((seed * 7.3 + time * 140) % (VIEW.width + 120)) - 60;
    const y = ((seed * 3.1 + time * speed) % (VIEW.height + 60)) - 30;
    ctx.moveTo(x, y);
    ctx.lineTo(x - 5, y + 15);
  }
  ctx.stroke();
  ctx.restore();
}

function drawHeadlights(ctx, cars) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const car of cars) {
    const grad = ctx.createRadialGradient(car.x, car.y, 6, car.x + Math.cos(car.heading) * 120, car.y + Math.sin(car.heading) * 120, 150);
    grad.addColorStop(0, 'rgba(255,244,190,0.20)');
    grad.addColorStop(1, 'rgba(255,244,190,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(car.x, car.y);
    ctx.arc(car.x, car.y, 150, car.heading - 0.42, car.heading + 0.42);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawPlayerMarker(ctx, player, time) {
  const bob = Math.sin(time * 5) * 3;
  ctx.save();
  ctx.translate(player.x, player.y - 34 + bob);
  ctx.fillStyle = '#ffd23e';
  ctx.strokeStyle = '#10141d';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 8);
  ctx.lineTo(-7, -4);
  ctx.lineTo(7, -4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawSpeedVeil(ctx, player) {
  const speed = Math.abs(player.forwardSpeed);
  if (speed < 330) return;
  const alpha = clamp((speed - 330) / 900, 0, 0.22);
  ctx.save();
  const grad = ctx.createRadialGradient(VIEW.width / 2, VIEW.height / 2, VIEW.height * 0.32, VIEW.width / 2, VIEW.height / 2, VIEW.height * 0.75);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, `rgba(6,8,14,${alpha.toFixed(3)})`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.restore();
}
