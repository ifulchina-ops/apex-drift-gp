// Apex Drift GP tuning: canvas size, race format, physics scales and the
// colour language shared by the renderer and the HUD. One place to balance
// the game without hunting numbers through the simulation code.

export const VIEW = { width: 1280, height: 720 };
export const WORLD = { width: 2600, height: 1800 };

export const RACE = {
  laps: 3,
  fieldSize: 6,
  countdownSeconds: 3.2,
  sectors: 10,
  splitSectors: 3,
  finishGraceSeconds: 25,
};

export const PHYSICS = {
  fixedStep: 1 / 60,
  maxFrameSteps: 5,
  kmhPerPixelSecond: 0.46,
  carRadius: 17,
  barrierMargin: 26,
  offroadDrag: 1.9,
  offroadTopSpeedFactor: 0.42,
  scrapeSpeedKeep: 0.62,
  collisionPush: 0.55,
  steerResponse: 9.5,
  steerReturn: 13,
};

export const DRIFT = {
  minSpeedForDrift: 150,
  scorePerSecond: 90,
  smokePerSecond: 26,
  boostChargeRate: 0.8,
  boostMinCharge: 0.25,
  boostSeconds: 1.15,
  boostAccel: 150,
  boostTopSpeedFactor: 1.09,
};

export const DRAFT = {
  range: 150,
  coneCos: 0.86,
  lateralMax: 34,
  minSpeed: 230,
  dragKeep: 0.42,
  topSpeedFactor: 1.07,
  accelBonus: 46,
};

export const WET = {
  gripFactor: 0.76,
  brakeFactor: 0.82,
  accelFactor: 0.9,
  puddleGripFactor: 0.5,
  aiCornerFactor: 0.9,
};

export const DIFFICULTIES = [
  {
    id: 'rookie', name: 'Rookie',
    blurb: 'Friendly rivals, big mistakes, generous rubber band.',
    aiPace: 0.94, cornerFactor: 0.93, bandUp: 0.085, bandDown: -0.07, mistakeRate: 0.5, aggressionScale: 0.75,
  },
  {
    id: 'pro', name: 'Pro',
    blurb: 'The intended race: quick, fair, and close to the flag.',
    aiPace: 1.0, cornerFactor: 1.0, bandUp: 0.055, bandDown: -0.045, mistakeRate: 0.3, aggressionScale: 1.0,
  },
  {
    id: 'apex', name: 'Apex',
    blurb: 'Relentless rivals. Almost no gifts, almost no rubber band.',
    aiPace: 1.045, cornerFactor: 1.06, bandUp: 0.02, bandDown: -0.018, mistakeRate: 0.12, aggressionScale: 1.2,
  },
];

export const CHAMPIONSHIP_POINTS = [10, 6, 4, 3, 2, 1];

export const COLOURS = {
  ink: '#10141d',
  panel: 'rgba(10, 14, 22, 0.78)',
  panelEdge: 'rgba(255, 255, 255, 0.16)',
  text: '#f4f7ff',
  dim: '#aeb9cf',
  accent: '#ffd23e',
  good: '#53e08a',
  bad: '#ff5d5d',
  playerRing: '#ffffff',
  draft: '#39e6ff',
  boost: '#ff8c42',
};

export const RIVAL_NAMES = ['MIRA', 'KODA', 'VESK', 'TALO', 'RUNE'];

export function formatRaceTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '--:--.-';
  const minutes = Math.floor(seconds / 60);
  const rest = seconds - minutes * 60;
  const whole = Math.floor(rest);
  const tenth = Math.floor((rest - whole) * 10);
  return `${minutes}:${String(whole).padStart(2, '0')}.${tenth}`;
}

export function formatGap(seconds) {
  if (!Number.isFinite(seconds)) return '+--.-';
  return `+${seconds.toFixed(1)}`;
}

export function formatDelta(seconds) {
  if (!Number.isFinite(seconds)) return '--.-';
  const sign = seconds < 0 ? '-' : '+';
  return `${sign}${Math.abs(seconds).toFixed(1)}`;
}
