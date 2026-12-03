// Particles and skid marks: the visible half of feel. Drift smoke, off-road
// dust, barrier sparks and finish-line confetti, plus persistent tyre marks
// that record every slide for the rest of the race.

import { clamp } from './random.js';

export function makeParticleSystem() {
  return { particles: [], skids: [], skidBudget: 2600 };
}

export function spawnParticle(sys, p) {
  if (sys.particles.length > 900) sys.particles.splice(0, sys.particles.length - 900);
  sys.particles.push({
    x: p.x, y: p.y, vx: p.vx ?? 0, vy: p.vy ?? 0,
    life: p.life ?? 0.7, age: 0, size: p.size ?? 6,
    grow: p.grow ?? 14, colour: p.colour ?? 'rgba(230,230,230,0.5)',
    kind: p.kind ?? 'smoke', gravity: p.gravity ?? 0, spin: p.spin ?? 0, angle: p.angle ?? 0,
  });
}

export function emitDriftSmoke(sys, car, dt) {
  if (!car.drifting) return;
  const rearX = car.x - Math.cos(car.heading) * 16;
  const rearY = car.y - Math.sin(car.heading) * 16;
  const count = Math.max(1, Math.round(dt * 30));
  for (let i = 0; i < count; i++) {
    spawnParticle(sys, {
      x: rearX + (Math.random() - 0.5) * 12,
      y: rearY + (Math.random() - 0.5) * 12,
      vx: -car.vx * 0.12 + (Math.random() - 0.5) * 24,
      vy: -car.vy * 0.12 + (Math.random() - 0.5) * 24,
      life: 0.55 + Math.random() * 0.5, size: 5 + Math.random() * 5, grow: 22,
      colour: 'rgba(238,240,245,0.55)', kind: 'smoke',
    });
  }
  addSkidSegment(sys, car);
}

export function emitOffroadDust(sys, car, dt) {
  if (!car.offroad || car.speed < 70) return;
  const count = Math.max(1, Math.round(dt * 18));
  for (let i = 0; i < count; i++) {
    spawnParticle(sys, {
      x: car.x - Math.cos(car.heading) * 14 + (Math.random() - 0.5) * 14,
      y: car.y - Math.sin(car.heading) * 14 + (Math.random() - 0.5) * 14,
      vx: -car.vx * 0.08, vy: -car.vy * 0.08 - 12,
      life: 0.5 + Math.random() * 0.4, size: 4 + Math.random() * 4, grow: 16,
      colour: 'rgba(196,164,110,0.5)', kind: 'smoke',
    });
  }
}

export function emitScrapeSparks(sys, car) {
  if (!car.scraping) return;
  for (let i = 0; i < 5; i++) {
    spawnParticle(sys, {
      x: car.x, y: car.y,
      vx: -car.vx * 0.25 + (Math.random() - 0.5) * 160,
      vy: -car.vy * 0.25 + (Math.random() - 0.5) * 160,
      life: 0.18 + Math.random() * 0.16, size: 2.2, grow: -4,
      colour: '#ffd23e', kind: 'spark',
    });
  }
}

// Wet-weather roostertail: spray thrown up behind a fast car on a wet
// circuit, heavier through standing water.
export function emitSpray(sys, car, dt) {
  if (car.speed < 150) return;
  const heavy = car.inPuddle ? 2.2 : 1;
  const count = Math.max(1, Math.round(dt * 26 * heavy));
  for (let i = 0; i < count; i++) {
    spawnParticle(sys, {
      x: car.x - Math.cos(car.heading) * 18 + (Math.random() - 0.5) * 16,
      y: car.y - Math.sin(car.heading) * 18 + (Math.random() - 0.5) * 16,
      vx: -car.vx * 0.3 + (Math.random() - 0.5) * 40,
      vy: -car.vy * 0.3 + (Math.random() - 0.5) * 40,
      life: 0.35 + Math.random() * 0.4, size: 3 + Math.random() * 5, grow: 20,
      colour: 'rgba(205,225,245,0.5)', kind: 'smoke',
    });
  }
}

// Drift-boost exhaust flames while the boost is firing.
export function emitBoostFlames(sys, car, dt) {
  if (!car.boostActive) return;
  const count = Math.max(1, Math.round(dt * 40));
  for (let i = 0; i < count; i++) {
    spawnParticle(sys, {
      x: car.x - Math.cos(car.heading) * 20,
      y: car.y - Math.sin(car.heading) * 20,
      vx: -Math.cos(car.heading) * 160 + (Math.random() - 0.5) * 30,
      vy: -Math.sin(car.heading) * 160 + (Math.random() - 0.5) * 30,
      life: 0.16 + Math.random() * 0.12, size: 4.5, grow: -10,
      colour: Math.random() < 0.5 ? '#ff8c42' : '#ffd23e', kind: 'spark',
    });
  }
}

// Slipstream wind streaks streaming past a drafting car.
export function emitDraftStreaks(sys, car, dt) {
  if (!car.drafting || car.draftStrength < 0.25) return;
  const count = Math.max(1, Math.round(dt * 22 * car.draftStrength));
  for (let i = 0; i < count; i++) {
    const side = (Math.random() - 0.5) * 44;
    const rx = -Math.sin(car.heading);
    const ry = Math.cos(car.heading);
    spawnParticle(sys, {
      x: car.x + Math.cos(car.heading) * 26 + rx * side,
      y: car.y + Math.sin(car.heading) * 26 + ry * side,
      vx: -car.vx * 0.85, vy: -car.vy * 0.85,
      life: 0.22, size: 2.4, grow: 0,
      colour: 'rgba(160,225,255,0.75)', kind: 'spark',
    });
  }
}

export function emitConfetti(sys, x, y, count = 90) {
  const colours = ['#ffd23e', '#ff5d5d', '#53e08a', '#39e6ff', '#ff4fd8', '#f4f7ff'];
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 60 + Math.random() * 260;
    spawnParticle(sys, {
      x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 120,
      life: 1.1 + Math.random() * 1.3, size: 3 + Math.random() * 3, grow: 0,
      colour: colours[i % colours.length], kind: 'confetti',
      gravity: 260, spin: (Math.random() - 0.5) * 14, angle: Math.random() * 6,
    });
  }
}

function addSkidSegment(sys, car) {
  const rx = -Math.sin(car.heading);
  const ry = Math.cos(car.heading);
  const bx = car.x - Math.cos(car.heading) * 14;
  const by = car.y - Math.sin(car.heading) * 14;
  const half = car.spec.width / 2 - 3;
  sys.skids.push({ x1: bx - rx * half, y1: by - ry * half, x2: bx + rx * half, y2: by + ry * half, a: clamp(car.slip / 260, 0.2, 0.65) });
  if (sys.skids.length > sys.skidBudget) sys.skids.splice(0, sys.skids.length - sys.skidBudget);
}

export function updateParticles(sys, dt) {
  for (let i = sys.particles.length - 1; i >= 0; i--) {
    const p = sys.particles[i];
    p.age += dt;
    if (p.age >= p.life) { sys.particles.splice(i, 1); continue; }
    p.vy += p.gravity * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.angle += p.spin * dt;
    p.size = Math.max(0.6, p.size + p.grow * dt);
  }
}

export function drawSkidMarks(ctx, sys) {
  ctx.save();
  ctx.lineCap = 'round';
  for (const s of sys.skids) {
    ctx.strokeStyle = `rgba(18,18,22,${s.a.toFixed(3)})`;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(s.x1, s.y1);
    ctx.lineTo(s.x2, s.y2);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawParticles(ctx, sys) {
  for (const p of sys.particles) {
    const fade = 1 - p.age / p.life;
    if (p.kind === 'confetti') {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.globalAlpha = clamp(fade * 1.4, 0, 1);
      ctx.fillStyle = p.colour;
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      ctx.restore();
    } else if (p.kind === 'spark') {
      ctx.save();
      ctx.globalAlpha = clamp(fade * 1.6, 0, 1);
      ctx.fillStyle = p.colour;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else {
      ctx.save();
      ctx.globalAlpha = clamp(fade * 0.85, 0, 1);
      ctx.fillStyle = p.colour;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
  ctx.globalAlpha = 1;
}
