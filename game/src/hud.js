// Interface drawn on the game canvas: race HUD (lap counter, position,
// timing tower, speedometer, minimap), countdown lights, banners, the
// title menu with track and car choice, pause and the results table.
// Everything sits in panels at the edges so the road stays clear.

import { VIEW, RACE, COLOURS, PHYSICS, DRIFT, formatRaceTime, formatGap, formatDelta } from './config.js';
import { clamp } from './random.js';
import { currentLapTime, championshipTable } from './race.js';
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
  drawRaceProgress(ctx, race);
  if (race.phase === 'countdown') {
    drawCountdownLights(ctx, race);
    drawLaunchGauge(ctx, race);
  }
  if (race.splitFlash && race.time <= race.splitFlashUntil && race.phase === 'racing') {
    const flash = race.splitFlash;
    text(ctx, flash.text, VIEW.width / 2, 196, 26, flash.delta === null ? COLOURS.text : flash.good ? COLOURS.good : COLOURS.bad, 'center', 900);
  }
  if (player.drafting && race.phase === 'racing') {
    text(ctx, 'SLIPSTREAM', VIEW.width / 2, VIEW.height - 132, 20, COLOURS.draft, 'center', 900);
  }
  if (player.boostActive) {
    text(ctx, 'DRIFT BOOST!', VIEW.width / 2, VIEW.height - 132, 22, COLOURS.boost, 'center', 900);
  }
  if (race.banner && race.time <= race.bannerUntil) {
    text(ctx, race.banner, VIEW.width / 2, 150, 54, COLOURS.accent, 'center', 900);
  }
  if (race.wrongWay) {
    text(ctx, 'WRONG WAY!', VIEW.width / 2, 220, 34, COLOURS.bad, 'center', 900);
  }
  if (player.offroad && race.phase === 'racing') {
    text(ctx, 'OFF ROAD — SLOW', VIEW.width / 2, VIEW.height - 104, 20, '#ffd9a0', 'center', 800);
  }
  if (player.inPuddle && race.phase === 'racing') {
    text(ctx, 'STANDING WATER!', VIEW.width / 2, VIEW.height - 104, 20, '#a8d4f5', 'center', 800);
  }
}

function drawLaunchGauge(ctx, race) {
  const revs = race.launch.revs;
  const x = VIEW.width / 2 - 130;
  const y = 196;
  panel(ctx, x, y, 260, 44);
  text(ctx, 'HOLD THROTTLE — GREEN = PERFECT START', VIEW.width / 2, y + 12, 11, COLOURS.dim, 'center', 800);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(x + 14, y + 22, 232, 12);
  ctx.fillStyle = 'rgba(83,224,138,0.5)';
  ctx.fillRect(x + 14 + 232 * 0.55, y + 22, 232 * 0.3, 12);
  ctx.fillStyle = revs > 0.85 ? COLOURS.bad : revs >= 0.55 ? COLOURS.good : COLOURS.accent;
  ctx.fillRect(x + 14, y + 22, 232 * revs, 12);
}

function drawRaceProgress(ctx, race) {
  const w = 420;
  const x = VIEW.width / 2 - w / 2;
  const y = 22;
  panel(ctx, x - 10, y - 8, w + 20, 30);
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x, y + 7);
  ctx.lineTo(x + w, y + 7);
  ctx.stroke();
  const total = RACE.laps * race.track.length;
  for (const car of race.cars) {
    const frac = clamp(car.progress / total, 0, 1);
    ctx.fillStyle = car.paint.body;
    ctx.strokeStyle = car.isPlayer ? COLOURS.playerRing : 'rgba(0,0,0,0.4)';
    ctx.lineWidth = car.isPlayer ? 2.2 : 1;
    ctx.beginPath();
    ctx.arc(x + frac * w, y + 7, car.isPlayer ? 6 : 4.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  if (race.championship) {
    const roundNo = Math.min(race.championship.roundIndex + 1, race.championship.rounds.length);
    text(ctx, `CHAMPIONSHIP · ROUND ${roundNo} OF ${race.championship.rounds.length}`, VIEW.width / 2, y + 30, 13, COLOURS.accent, 'center', 800);
  }
}

function drawLapPanel(ctx, race) {
  const player = race.player;
  panel(ctx, 18, 16, 262, 150);
  text(ctx, `LAP ${Math.min(player.lap, RACE.laps)}/${RACE.laps}`, 36, 44, 34, COLOURS.text, 'left', 900);
  text(ctx, `P${race.playerPosition} of ${RACE.fieldSize}`, 36, 80, 21, COLOURS.accent, 'left', 800);
  text(ctx, `Time ${formatRaceTime(race.time)}`, 36, 106, 17, COLOURS.dim);
  text(ctx, `Lap ${formatRaceTime(currentLapTime(race, player))}`, 150, 106, 17, COLOURS.dim);
  text(ctx, player.bestLap ? `Best ${formatRaceTime(player.bestLap)}` : 'Best --:--.-', 36, 126, 15, COLOURS.dim);
  if (player.lastLap) text(ctx, `Last ${formatRaceTime(player.lastLap)}`, 150, 126, 15, COLOURS.dim);
  const ahead = race.gapAhead === null ? '—' : formatDelta(-race.gapAhead);
  const behind = race.gapBehind === null ? '—' : formatDelta(race.gapBehind);
  text(ctx, `▲ ${ahead}`, 36, 148, 15, COLOURS.draft, 'left', 800);
  text(ctx, `▼ ${behind}`, 150, 148, 15, '#ffb0b0', 'left', 800);
  if (race.ghost) text(ctx, 'GHOST ON', 214, 148, 12, COLOURS.draft, 'left', 800);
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
    const gap = i === 0 ? 'LEADER' : formatGap((race.positions[0].progress - car.progress) / Math.max(200, race.positions[0].spec.topSpeed * 0.8));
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
  const showBoost = player.boostCharge > 0.05 || player.boostActive;
  if (!player.drifting && player.driftScore < 80 && !showBoost) return;
  const x = VIEW.width / 2 - 130;
  const y = VIEW.height - 66;
  panel(ctx, x, y, 260, 50);
  text(ctx, `DRIFT ${Math.round(player.driftScore)}`, VIEW.width / 2, y + 15, 18, player.drifting ? COLOURS.accent : COLOURS.text, 'center', 900);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(x + 16, y + 30, 228, 9);
  const charge = player.boostActive ? clamp(player.boostTimer / DRIFT.boostSeconds, 0, 1) : player.boostCharge;
  ctx.fillStyle = player.boostActive ? COLOURS.boost : charge >= DRIFT.boostMinCharge ? COLOURS.good : COLOURS.dim;
  ctx.fillRect(x + 16, y + 30, 228 * clamp(charge, 0, 1), 9);
  text(ctx, player.boostActive ? 'BOOST' : 'BOOST CHARGE', VIEW.width / 2, y + 45, 10, COLOURS.dim, 'center', 800);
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
  text(ctx, 'APEX DRIFT GP', VIEW.width / 2, 64, 56, COLOURS.accent, 'center', 900);
  text(ctx, '4 circuits · championship or quick race · slipstream, drift-boost, ghost laps', VIEW.width / 2, 102, 18, COLOURS.text, 'center', 600);

  drawPills(ctx, 'MODE', menu.modeRects, ['QUICK RACE', 'CHAMPIONSHIP'], menu.modeIndex);
  drawPills(ctx, 'DIFFICULTY', menu.difficultyRects, menu.difficulties.map((d) => d.name.toUpperCase()), menu.difficultyIndex);
  if (menu.bestLapLabel) {
    text(ctx, menu.bestLapLabel, VIEW.width / 2, 186, 14, COLOURS.draft, 'center', 700);
  }

  panel(ctx, 90, 200, 520, 306);
  text(ctx, menu.modeIndex === 1 ? 'CHAMPIONSHIP — ALL 4 CIRCUITS' : 'CHOOSE YOUR TRACK', 116, 224, 17, COLOURS.dim, 'left', 800);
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
    text(ctx, def.name + (def.wet ? '  ·  RAIN' : ''), rect.x + 16, rect.y + 19, 19, active ? COLOURS.accent : COLOURS.text, 'left', 900);
    wrapText(ctx, def.blurb, rect.x + 16, rect.y + 40, rect.w - 30, 13, COLOURS.dim);
  });

  panel(ctx, 670, 200, 520, 306);
  text(ctx, 'CHOOSE YOUR CAR', 696, 224, 17, COLOURS.dim, 'left', 800);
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
    text(ctx, spec.name, rect.x + 16, rect.y + 20, 19, active ? COLOURS.accent : COLOURS.text, 'left', 900);
    drawStatBars(ctx, spec, rect.x + 342, rect.y + 8);
    wrapText(ctx, spec.blurb, rect.x + 16, rect.y + 42, 308, 13, COLOURS.dim);
  });
  text(ctx, menu.difficulties[menu.difficultyIndex].blurb, 696, 488, 13, COLOURS.dim, 'left', 600);

  text(ctx, 'PAINT', 116, 532, 15, COLOURS.dim, 'left', 800);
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

  text(ctx, 'Drive: Arrows / WASD · Drift: Space (hold to charge boost) · Pause: P · Restart: R · Mute: M', VIEW.width / 2, 612, 17, COLOURS.text, 'center', 600);
  text(ctx, 'Touch buttons appear on touch screens. Hold throttle in the green for a perfect start.', VIEW.width / 2, 638, 15, COLOURS.dim, 'center', 600);
}

function drawPills(ctx, label, rects, names, activeIndex) {
  if (!rects || rects.length === 0) return;
  text(ctx, label, rects[0].x - 8, rects[0].y + rects[0].h / 2, 13, COLOURS.dim, 'right', 800);
  rects.forEach((rect, i) => {
    const active = i === activeIndex;
    ctx.fillStyle = active ? COLOURS.accent : 'rgba(255,255,255,0.08)';
    ctx.strokeStyle = active ? COLOURS.accent : COLOURS.panelEdge;
    ctx.lineWidth = active ? 2.2 : 1.2;
    ctx.beginPath();
    ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 9);
    ctx.fill();
    ctx.stroke();
    text(ctx, names[i], rect.x + rect.w / 2, rect.y + rect.h / 2, 15, active ? '#14161c' : COLOURS.text, 'center', 900);
  });
}

// On-screen driving buttons for touch play: steer left/right bottom-left,
// brake, throttle and drift bottom-right. Drawn only while racing on a
// touch device; the same rects are hit-tested by the input layer.
export const TOUCH_BUTTONS = [
  { id: 'left', label: '◀', x: 24, y: 560, w: 84, h: 84 },
  { id: 'right', label: '▶', x: 122, y: 560, w: 84, h: 84 },
  { id: 'brake', label: 'BRAKE', x: 902, y: 560, w: 96, h: 84 },
  { id: 'drift', label: 'DRIFT', x: 1012, y: 560, w: 96, h: 84 },
  { id: 'gas', label: 'GAS', x: 1122, y: 560, w: 110, h: 84 },
];

export function drawTouchButtons(ctx, pressed) {
  for (const b of TOUCH_BUTTONS) {
    const active = pressed && pressed.has(b.id);
    ctx.fillStyle = active ? 'rgba(255,210,62,0.55)' : 'rgba(10,14,22,0.5)';
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(b.x, b.y, b.w, b.h, 14);
    ctx.fill();
    ctx.stroke();
    text(ctx, b.label, b.x + b.w / 2, b.y + b.h / 2, b.label.length > 2 ? 17 : 30, COLOURS.text, 'center', 900);
  }
}

export function drawChampionshipStandings(ctx, race, isFinal) {
  const champ = race.championship;
  if (!champ) return;
  const table = championshipTable(champ);
  ctx.fillStyle = 'rgba(6,9,15,0.5)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const leader = table[0];
  text(ctx, isFinal ? (leader && leader.isPlayer ? 'CHAMPION!' : 'CHAMPIONSHIP OVER') : `ROUND ${champ.roundIndex} OF ${champ.rounds.length} DONE`, VIEW.width / 2, 96, 46, COLOURS.accent, 'center', 900);
  panel(ctx, VIEW.width / 2 - 330, 136, 660, 70 + table.length * 40);
  text(ctx, 'CHAMPIONSHIP STANDINGS', VIEW.width / 2, 168, 20, COLOURS.text, 'center', 900);
  table.forEach((row, i) => {
    const y = 208 + i * 40;
    text(ctx, `${i + 1}. ${row.name}`, VIEW.width / 2 - 290, y, 20, row.isPlayer ? COLOURS.accent : COLOURS.text, 'left', row.isPlayer ? 900 : 600);
    text(ctx, `${row.wins}W · ${row.podiums} podiums`, VIEW.width / 2 + 40, y, 15, COLOURS.dim, 'left', 600);
    text(ctx, `${row.points} pts`, VIEW.width / 2 + 290, y, 19, COLOURS.text, 'right', 800);
  });
  text(ctx, isFinal ? 'Enter — back to menu' : 'Enter — next round', VIEW.width / 2, 208 + table.length * 40 + 30, 18, COLOURS.text, 'center', 700);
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
    text(ctx, row.bestLap ? `best ${formatRaceTime(row.bestLap)}` : '', VIEW.width / 2 + 232, y, 14, COLOURS.dim, 'right', 600);
    if (race.championship) text(ctx, `+${row.points}`, VIEW.width / 2 + 300, y, 16, COLOURS.accent, 'right', 800);
  });
  if (playerRow) {
    text(ctx, `Your drift score: ${playerRow.driftScore}${race.positionsFrozen ? '' : ' · rivals still finishing…'}`, VIEW.width / 2, 222 + rows.length * 40 + 16, 17, COLOURS.dim, 'center', 700);
  }
  text(ctx, race.championship ? 'Enter — championship standings · Q — menu' : 'R — race again · Q — back to menu', VIEW.width / 2, 222 + rows.length * 40 + 48, 18, COLOURS.text, 'center', 700);
}

export function menuHitTest(menu, pointer) {
  if (!pointer.clicked) return null;
  for (let i = 0; i < menu.trackRects.length; i++) if (pointInRect(pointer.x, pointer.y, menu.trackRects[i])) return { kind: 'track', index: i };
  for (let i = 0; i < menu.carRects.length; i++) if (pointInRect(pointer.x, pointer.y, menu.carRects[i])) return { kind: 'car', index: i };
  for (let i = 0; i < menu.paintRects.length; i++) if (pointInRect(pointer.x, pointer.y, menu.paintRects[i])) return { kind: 'paint', index: i };
  for (let i = 0; i < (menu.modeRects ?? []).length; i++) if (pointInRect(pointer.x, pointer.y, menu.modeRects[i])) return { kind: 'mode', index: i };
  for (let i = 0; i < (menu.difficultyRects ?? []).length; i++) if (pointInRect(pointer.x, pointer.y, menu.difficultyRects[i])) return { kind: 'difficulty', index: i };
  if (pointInRect(pointer.x, pointer.y, menu.startRect)) return { kind: 'start' };
  return null;
}
