// Interface drawn on the game canvas: race HUD (lap counter, position,
// timing tower, speedometer, minimap), countdown lights, banners, the
// title menu with track and car choice, pause and the results table.
// Everything sits in panels at the edges so the road stays clear.

import { VIEW, RACE, COLOURS, PHYSICS, formatRaceTime, formatGap } from './config.js';
import { clamp } from './random.js';
import { currentLapTime } from './race.js';
import { pointInRect } from './input.js';

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = COLOURS.panel;
  ctx.strokeStyle = COLOURS.panelEdge;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 12);
  ctx.fill();
  ctx.stroke();
}

function text(ctx, value, x, y, size, colour, align = 'left', weight = 700) {
  ctx.fillStyle = colour;
  ctx.font = `${weight} ${size}px system-ui, Segoe UI, Arial, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(value, x, y);
}

export function drawRaceHud(ctx, race) {
  const player = race.player;
  drawLapPanel(ctx, race);
  drawTimingTower(ctx, race);
  drawMinimap(ctx, race);
  drawSpeedometer(ctx, player);
  drawDriftMeter(ctx, player);
  if (race.phase === 'countdown') drawCountdownLights(ctx, race);
  if (race.banner && race.time <= race.bannerUntil) {
    text(ctx, race.banner, VIEW.width / 2, 150, 54, COLOURS.accent, 'center', 900);
  }
  if (race.wrongWay) {
    text(ctx, 'WRONG WAY!', VIEW.width / 2, 220, 34, COLOURS.bad, 'center', 900);
  }
  if (player.offroad && race.phase === 'racing') {
    text(ctx, 'OFF ROAD — SLOW', VIEW.width / 2, VIEW.height - 118, 20, '#ffd9a0', 'center', 800);
  }
}

function drawLapPanel(ctx, race) {
  const player = race.player;
  panel(ctx, 18, 16, 262, 118);
  text(ctx, `LAP ${Math.min(player.lap, RACE.laps)}/${RACE.laps}`, 36, 44, 34, COLOURS.text, 'left', 900);
  text(ctx, `P${race.playerPosition} of ${RACE.fieldSize}`, 36, 80, 21, COLOURS.accent, 'left', 800);
  text(ctx, `Time ${formatRaceTime(race.time)}`, 36, 106, 17, COLOURS.dim);
  text(ctx, `Lap ${formatRaceTime(currentLapTime(race, player))}`, 150, 106, 17, COLOURS.dim);
  text(ctx, player.bestLap ? `Best ${formatRaceTime(player.bestLap)}` : 'Best --:--.-', 36, 126, 15, COLOURS.dim);
}

function drawTimingTower(ctx, race) {
  const x = VIEW.width - 252;
  panel(ctx, x, 16, 234, 34 + race.positions.length * 26);
  text(ctx, 'POSITIONS', x + 14, 34, 14, COLOURS.dim, 'left', 800);
  race.positions.forEach((car, i) => {
    const y = 58 + i * 26;
    ctx.fillStyle = car.paint.body;
    ctx.fillRect(x + 14, y - 7, 14, 14);
    const label = `${i + 1}. ${car.name}`;
    text(ctx, label, x + 36, y, 16, car.isPlayer ? COLOURS.accent : COLOURS.text, 'left', car.isPlayer ? 900 : 600);
    const gap = i === 0 ? 'LEADER' : formatGap((race.positions[0].progress - car.progress) / Math.max(200, car.spec.topSpeed * 0.8));
    text(ctx, car.finished ? 'FIN' : gap, x + 220, y, 14, COLOURS.dim, 'right', 600);
  });
}

function drawMinimap(ctx, race) {
  const w = 196;
  const h = 136;
  const x = VIEW.width - w - 18;
  const y = VIEW.height - h - 16;
  panel(ctx, x, y, w, h);
  const track = race.track;
  const sx = (v) => x + 12 + (v / 2600) * (w - 24);
  const sy = (v) => y + 10 + (v / 1800) * (h - 20);
  ctx.strokeStyle = 'rgba(244,247,255,0.85)';
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  track.samples.forEach((sm, i) => {
    if (i === 0) ctx.moveTo(sx(sm.x), sy(sm.y));
    else ctx.lineTo(sx(sm.x), sy(sm.y));
  });
  ctx.closePath();
  ctx.stroke();
  ctx.fillStyle = '#f5f7fa';
  ctx.fillRect(sx(track.start.x) - 4, sy(track.start.y) - 4, 8, 8);
  for (const car of race.cars) {
    ctx.fillStyle = car.paint.body;
    ctx.strokeStyle = car.isPlayer ? COLOURS.playerRing : 'rgba(0,0,0,0.4)';
    ctx.lineWidth = car.isPlayer ? 2.4 : 1;
    ctx.beginPath();
    ctx.arc(sx(car.x), sy(car.y), car.isPlayer ? 5.5 : 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  text(ctx, track.def.name.toUpperCase(), x + w / 2, y + h - 12, 11, COLOURS.dim, 'center', 800);
}

function drawSpeedometer(ctx, player) {
  const cx = 112;
  const cy = VIEW.height - 96;
  const kmh = Math.round(player.speed * PHYSICS.kmhPerPixelSecond);
  ctx.save();
  ctx.fillStyle = COLOURS.panel;
  ctx.strokeStyle = COLOURS.panelEdge;
  ctx.beginPath();
  ctx.arc(cx, cy, 78, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  const frac = clamp(player.speed / player.spec.topSpeed, 0, 1);
  ctx.strokeStyle = frac > 0.86 ? COLOURS.bad : COLOURS.accent;
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.arc(cx, cy, 64, Math.PI * 0.75, Math.PI * 0.75 + frac * Math.PI * 1.5);
  ctx.stroke();
  text(ctx, String(kmh), cx, cy - 8, 40, COLOURS.text, 'center', 900);
  text(ctx, 'km/h', cx, cy + 22, 15, COLOURS.dim, 'center', 700);
  text(ctx, player.forwardSpeed < -4 ? 'R' : 'D', cx, cy + 44, 15, COLOURS.accent, 'center', 900);
  ctx.restore();
}

function drawDriftMeter(ctx, player) {
  if (!player.drifting && player.driftScore < 80) return;
  const x = VIEW.width / 2 - 130;
  const y = VIEW.height - 52;
  panel(ctx, x, y, 260, 36);
  text(ctx, `DRIFT ${Math.round(player.driftScore)}`, VIEW.width / 2, y + 18, 18, player.drifting ? COLOURS.accent : COLOURS.text, 'center', 900);
}

function drawCountdownLights(ctx, race) {
  const lit = race.countdown > 2.1 ? 1 : race.countdown > 1.05 ? 2 : 3;
  const cx = VIEW.width / 2;
  const cy = 120;
  panel(ctx, cx - 120, cy - 34, 240, 68);
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = i < lit ? '#ff3b30' : 'rgba(255,255,255,0.14)';
    ctx.beginPath();
    ctx.arc(cx - 60 + i * 60, cy, 21, 0, Math.PI * 2);
    ctx.fill();
  }
  text(ctx, 'GET READY', cx, cy + 52, 16, COLOURS.text, 'center', 800);
}

export function drawMenu(ctx, menu) {
  ctx.fillStyle = 'rgba(6,9,15,0.55)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  text(ctx, 'APEX DRIFT GP', VIEW.width / 2, 84, 62, COLOURS.accent, 'center', 900);
  text(ctx, '3 laps · 6 cars · brake early, drift out, finish first', VIEW.width / 2, 126, 19, COLOURS.text, 'center', 600);

  panel(ctx, 90, 160, 520, 300);
  text(ctx, 'CHOOSE YOUR TRACK', 116, 188, 17, COLOURS.dim, 'left', 800);
  menu.tracks.forEach((def, i) => {
    const rect = menu.trackRects[i];
    const active = i === menu.trackIndex;
    ctx.fillStyle = active ? 'rgba(255,210,62,0.16)' : 'rgba(255,255,255,0.05)';
    ctx.strokeStyle = active ? COLOURS.accent : COLOURS.panelEdge;
    ctx.lineWidth = active ? 2.4 : 1.2;
    ctx.beginPath();
    ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 10);
    ctx.fill();
    ctx.stroke();
    text(ctx, def.name, rect.x + 16, rect.y + 24, 21, active ? COLOURS.accent : COLOURS.text, 'left', 900);
    wrapText(ctx, def.blurb, rect.x + 16, rect.y + 50, rect.w - 30, 14, COLOURS.dim);
  });

  panel(ctx, 670, 160, 520, 300);
  text(ctx, 'CHOOSE YOUR CAR', 696, 188, 17, COLOURS.dim, 'left', 800);
  menu.cars.forEach((spec, i) => {
    const rect = menu.carRects[i];
    const active = i === menu.carIndex;
    ctx.fillStyle = active ? 'rgba(255,210,62,0.16)' : 'rgba(255,255,255,0.05)';
    ctx.strokeStyle = active ? COLOURS.accent : COLOURS.panelEdge;
    ctx.lineWidth = active ? 2.4 : 1.2;
    ctx.beginPath();
    ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 10);
    ctx.fill();
    ctx.stroke();
    text(ctx, spec.name, rect.x + 16, rect.y + 22, 20, active ? COLOURS.accent : COLOURS.text, 'left', 900);
    drawStatBars(ctx, spec, rect.x + 342, rect.y + 10);
    wrapText(ctx, spec.blurb, rect.x + 16, rect.y + 48, 308, 13, COLOURS.dim);
  });

  text(ctx, 'PAINT', 116, 492, 15, COLOURS.dim, 'left', 800);
  menu.paints.forEach((paint, i) => {
    const rect = menu.paintRects[i];
    ctx.fillStyle = paint.body;
    ctx.strokeStyle = i === menu.paintIndex ? '#ffffff' : 'rgba(0,0,0,0.35)';
    ctx.lineWidth = i === menu.paintIndex ? 3.4 : 1.4;
    ctx.beginPath();
    ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 8);
    ctx.fill();
    ctx.stroke();
  });

  const start = menu.startRect;
  ctx.fillStyle = COLOURS.accent;
  ctx.beginPath();
  ctx.roundRect(start.x, start.y, start.w, start.h, 12);
  ctx.fill();
  text(ctx, 'START RACE', start.x + start.w / 2, start.y + start.h / 2, 26, '#14161c', 'center', 900);

  text(ctx, 'Drive: Arrows / WASD · Drift: Space · Pause: P · Restart: R · Mute: M', VIEW.width / 2, 612, 17, COLOURS.text, 'center', 600);
  text(ctx, 'Click a track and a car, then START RACE. Arrow keys + Enter work too.', VIEW.width / 2, 638, 15, COLOURS.dim, 'center', 600);
}

function drawStatBars(ctx, spec, x, y) {
  const rows = [['SPD', spec.stats.speed], ['ACC', spec.stats.accel], ['GRP', spec.stats.grip]];
  rows.forEach(([label, value], i) => {
    const yy = y + i * 15;
    text(ctx, label, x, yy + 5, 10, COLOURS.dim, 'left', 800);
    for (let k = 0; k < 5; k++) {
      ctx.fillStyle = k < value ? COLOURS.accent : 'rgba(255,255,255,0.16)';
      ctx.fillRect(x + 34 + k * 13, yy, 10, 8);
    }
  });
}

function wrapText(ctx, value, x, y, maxWidth, size, colour) {
  ctx.fillStyle = colour;
  ctx.font = `600 ${size}px system-ui, Segoe UI, Arial, sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const words = value.split(' ');
  let line = '';
  let yy = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      ctx.fillText(line, x, yy);
      line = word;
      yy += size + 4;
    } else line = trial;
  }
  if (line) ctx.fillText(line, x, yy);
}

export function drawPause(ctx) {
  ctx.fillStyle = 'rgba(6,9,15,0.62)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  text(ctx, 'PAUSED', VIEW.width / 2, 300, 54, COLOURS.text, 'center', 900);
  text(ctx, 'P or Esc to resume · R to restart · Q for menu', VIEW.width / 2, 348, 19, COLOURS.dim, 'center', 600);
}

export function drawResults(ctx, race) {
  ctx.fillStyle = 'rgba(6,9,15,0.5)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const rows = race.results ?? [];
  const playerRow = rows.find((r) => r.isPlayer);
  text(ctx, playerRow && playerRow.place === 1 ? 'YOU WIN!' : `FINISHED P${playerRow ? playerRow.place : '-'}`, VIEW.width / 2, 110, 52, COLOURS.accent, 'center', 900);
  panel(ctx, VIEW.width / 2 - 330, 150, 660, 70 + rows.length * 40);
  text(ctx, 'RESULTS — ' + race.track.def.name, VIEW.width / 2, 182, 20, COLOURS.text, 'center', 900);
  rows.forEach((row, i) => {
    const y = 222 + i * 40;
    ctx.fillStyle = row.paint.body;
    ctx.fillRect(VIEW.width / 2 - 300, y - 11, 22, 22);
    text(ctx, `${row.place}. ${row.name}`, VIEW.width / 2 - 264, y, 20, row.isPlayer ? COLOURS.accent : COLOURS.text, 'left', row.isPlayer ? 900 : 600);
    text(ctx, row.carName, VIEW.width / 2 - 110, y, 15, COLOURS.dim, 'left', 600);
    text(ctx, row.place === 1 ? formatRaceTime(row.total) : formatGap(row.gap), VIEW.width / 2 + 130, y, 17, COLOURS.text, 'right', 700);
    text(ctx, row.bestLap ? `best ${formatRaceTime(row.bestLap)}` : '', VIEW.width / 2 + 300, y, 14, COLOURS.dim, 'right', 600);
  });
  if (playerRow) {
    text(ctx, `Your drift score: ${playerRow.driftScore}`, VIEW.width / 2, 222 + rows.length * 40 + 16, 17, COLOURS.dim, 'center', 700);
  }
  text(ctx, 'R — race again · Q — back to menu', VIEW.width / 2, 222 + rows.length * 40 + 48, 18, COLOURS.text, 'center', 700);
}

export function menuHitTest(menu, pointer) {
  if (!pointer.clicked) return null;
  for (let i = 0; i < menu.trackRects.length; i++) if (pointInRect(pointer.x, pointer.y, menu.trackRects[i])) return { kind: 'track', index: i };
  for (let i = 0; i < menu.carRects.length; i++) if (pointInRect(pointer.x, pointer.y, menu.carRects[i])) return { kind: 'car', index: i };
  for (let i = 0; i < menu.paintRects.length; i++) if (pointInRect(pointer.x, pointer.y, menu.paintRects[i])) return { kind: 'paint', index: i };
  if (pointInRect(pointer.x, pointer.y, menu.startRect)) return { kind: 'start' };
  return null;
}
