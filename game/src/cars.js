// Car classes and their top-down silhouettes. Three cars that genuinely play
// differently: a balanced GT coupe, a twitchy open-wheel formula car that
// loves to drift, and a grippy rally hatch that brakes late and launches hard.
// Silhouettes are drawn with canvas paths, told apart by shape, not just paint.

export const CAR_CLASSES = [
  {
    id: 'falcon',
    name: 'Falcon GT',
    blurb: 'Balanced coupe. Forgiving grip, honest speed everywhere.',
    topSpeed: 512, accel: 238, brake: 430, grip: 7.2, driftGrip: 2.1,
    steerRate: 2.55, length: 44, width: 22, shape: 'coupe',
    stats: { speed: 3, accel: 3, grip: 3 },
  },
  {
    id: 'wasp',
    name: 'Wasp Formula',
    blurb: 'Open-wheel rocket. Fastest in a line, slides if you sneeze.',
    topSpeed: 566, accel: 262, brake: 398, grip: 5.4, driftGrip: 1.4,
    steerRate: 2.95, length: 48, width: 24, shape: 'formula',
    stats: { speed: 5, accel: 4, grip: 2 },
  },
  {
    id: 'badger',
    name: 'Badger Rally',
    blurb: 'All-grip hatch. Brakes latest, launches hardest, tops out sooner.',
    topSpeed: 472, accel: 286, brake: 486, grip: 8.8, driftGrip: 2.8,
    steerRate: 2.35, length: 42, width: 23, shape: 'hatch',
    stats: { speed: 2, accel: 5, grip: 5 },
  },
];

export const PAINTS = [
  { name: 'Solar', body: '#ffd23e', trim: '#20242e' },
  { name: 'Crimson', body: '#e23b3b', trim: '#f4f7ff' },
  { name: 'Lagoon', body: '#2ec4b6', trim: '#10202a' },
  { name: 'Violet', body: '#8b5cf6', trim: '#f4f7ff' },
  { name: 'Tangerine', body: '#ff8c42', trim: '#20242e' },
  { name: 'Ghost', body: '#e8edf5', trim: '#d8402e' },
];

function roundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawWheels(ctx, spec, steerAngle) {
  const hl = spec.length / 2;
  const hw = spec.width / 2;
  ctx.fillStyle = '#14161c';
  const wheel = (x, y, steered) => {
    ctx.save();
    ctx.translate(x, y);
    if (steered) ctx.rotate(steerAngle * 0.55);
    roundedRect(ctx, -5, -3, 10, 6, 2);
    ctx.fill();
    ctx.restore();
  };
  wheel(hl - 9, -hw - 1, true);
  wheel(hl - 9, hw + 1, true);
  wheel(-hl + 9, -hw - 1, false);
  wheel(-hl + 9, hw + 1, false);
}

function drawCoupe(ctx, spec, paint) {
  const hl = spec.length / 2;
  const hw = spec.width / 2;
  ctx.fillStyle = paint.body;
  ctx.beginPath();
  ctx.moveTo(hl, 0);
  ctx.quadraticCurveTo(hl - 4, -hw, hl - 14, -hw);
  ctx.lineTo(-hl + 6, -hw);
  ctx.quadraticCurveTo(-hl, -hw, -hl, 0);
  ctx.quadraticCurveTo(-hl, hw, -hl + 6, hw);
  ctx.lineTo(hl - 14, hw);
  ctx.quadraticCurveTo(hl - 4, hw, hl, 0);
  ctx.fill();
  ctx.fillStyle = '#1b2436';
  roundedRect(ctx, -8, -hw + 4, 18, spec.width - 8, 5);
  ctx.fill();
  ctx.fillStyle = paint.trim;
  ctx.fillRect(-hl + 2, -hw - 1, 5, spec.width + 2);
  ctx.fillRect(2, -2.5, hl - 8, 5);
}

function drawFormula(ctx, spec, paint) {
  const hl = spec.length / 2;
  const hw = spec.width / 2;
  ctx.fillStyle = paint.body;
  ctx.beginPath();
  ctx.moveTo(hl, 0);
  ctx.lineTo(hl - 16, -4);
  ctx.lineTo(-4, -6);
  ctx.lineTo(-hl + 10, -hw + 3);
  ctx.lineTo(-hl + 10, hw - 3);
  ctx.lineTo(-4, 6);
  ctx.lineTo(hl - 16, 4);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = paint.trim;
  ctx.fillRect(hl - 7, -hw - 2, 6, spec.width + 4);
  ctx.fillRect(-hl + 1, -hw - 1, 5, spec.width + 2);
  ctx.fillStyle = '#1b2436';
  ctx.beginPath();
  ctx.arc(-2, 0, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = paint.trim;
  ctx.fillRect(-12, -2, 26, 4);
}

function drawHatch(ctx, spec, paint) {
  const hl = spec.length / 2;
  const hw = spec.width / 2;
  ctx.fillStyle = paint.body;
  roundedRect(ctx, -hl, -hw, spec.length, spec.width, 7);
  ctx.fill();
  ctx.fillStyle = '#1b2436';
  roundedRect(ctx, -6, -hw + 3, 20, spec.width - 6, 5);
  ctx.fill();
  ctx.fillStyle = paint.trim;
  ctx.fillRect(hl - 8, -hw, 5, spec.width);
  ctx.fillRect(-hl + 3, -hw + 2, 4, spec.width - 4);
  ctx.fillRect(-2, -2.5, 16, 5);
}

export function drawCarSilhouette(ctx, car, steerAngle = 0) {
  const spec = car.spec;
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.heading);
  ctx.scale(1.24, 1.24);
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(2, 4, spec.length * 0.52, spec.width * 0.62, 0, 0, Math.PI * 2);
  ctx.fill();
  drawWheels(ctx, spec, steerAngle);
  if (spec.shape === 'formula') drawFormula(ctx, spec, car.paint);
  else if (spec.shape === 'hatch') drawHatch(ctx, spec, car.paint);
  else drawCoupe(ctx, spec, car.paint);
  if (car.braking) {
    ctx.fillStyle = '#ff3b30';
    ctx.fillRect(-spec.length / 2 - 1, -spec.width / 2 + 2, 3, 5);
    ctx.fillRect(-spec.length / 2 - 1, spec.width / 2 - 7, 3, 5);
  }
  ctx.restore();
}

export function makeCarState(spec, paint, name, isPlayer) {
  return {
    spec, paint, name, isPlayer,
    x: 0, y: 0, vx: 0, vy: 0, heading: 0,
    steer: 0, steerActual: 0, throttle: 0, brake: 0, handbrake: false,
    speed: 0, forwardSpeed: 0, slip: 0, slipAngle: 0, drifting: false, braking: false,
    offroad: false, scraping: false, inPuddle: false,
    drafting: false, draftStrength: 0, draftTarget: null,
    boostCharge: 0, boostTimer: 0, boostActive: false,
    sampleIndex: -1, s: 0, lateral: 0, progress: 0,
    lap: 1, sector: 0, sectorsDone: 0,
    lapStart: 0, lastLap: null, bestLap: null, finished: false, finishTime: null,
    splitIndex: 0, splitStart: 0, splitTimes: [], bestSplits: [null, null, null],
    driftScore: 0, driftChain: 0,
    ai: null,
  };
}
