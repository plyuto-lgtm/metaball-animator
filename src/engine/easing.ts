import type { EasingConfig } from '../model/types';

// ─── Cubic Bézier ───

function cubicBezierSolve(x1: number, y1: number, x2: number, y2: number, x: number): number {
  let lo = 0, hi = 1;
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2;
    const bx = bezierAt(x1, x2, mid);
    if (bx < x) lo = mid;
    else hi = mid;
  }
  const t = (lo + hi) / 2;
  return bezierAt(y1, y2, t);
}

function bezierAt(p1: number, p2: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  const mt = 1 - t;
  const mt2 = mt * mt;
  return 3 * mt2 * t * p1 + 3 * mt * t2 * p2 + t3;
}

// ─── Presets ───

const PRESETS: Record<string, [number, number, number, number]> = {
  'ease-in':     [0.42, 0,    1,    1],
  'ease-out':    [0,    0,    0.58, 1],
  'ease-in-out': [0.42, 0,    0.58, 1],
};

// ─── Spring Solver ───

const springCache = new Map<string, Float64Array>();

/**
 * Simulate a damped harmonic oscillator and build a lookup table.
 * Runs until the spring settles (velocity and displacement error < threshold)
 * or hits a max iteration count, then resamples to 256 uniform entries.
 */
function springLUT(stiffness: number, damping: number, mass: number, velocity: number): Float64Array {
  const key = `${stiffness}:${damping}:${mass}:${velocity}`;
  const cached = springCache.get(key);
  if (cached) return cached;

  const SAMPLES = 256;
  const lut = new Float64Array(SAMPLES + 1);

  const dt = 1 / 240;
  const maxSteps = 240 * 10; // up to 10 seconds of simulation
  const settleThreshold = 0.0005;

  let x = 0;
  let v = velocity;

  const samples: number[] = [0];
  let settled = false;

  for (let step = 0; step < maxSteps; step++) {
    const springForce = -stiffness * (x - 1);
    const dampingForce = -damping * v;
    const acceleration = (springForce + dampingForce) / mass;
    v += acceleration * dt;
    x += v * dt;
    samples.push(x);

    // Check if settled (close to 1 with low velocity)
    if (step > 60 && Math.abs(x - 1) < settleThreshold && Math.abs(v) < settleThreshold) {
      settled = true;
      break;
    }
  }

  // If settled, pad remaining samples with 1.0
  // so the LUT smoothly ends at exactly 1.0
  const settledLen = samples.length;

  // Resample to uniform LUT
  for (let i = 0; i <= SAMPLES; i++) {
    const idx = (i / SAMPLES) * (settledLen - 1);
    const lo = Math.floor(idx);
    const hi = Math.min(lo + 1, settledLen - 1);
    const frac = idx - lo;
    lut[i] = samples[lo] + (samples[hi] - samples[lo]) * frac;
  }

  // Force the last entry to be exactly 1.0 to avoid discontinuity
  lut[SAMPLES] = 1.0;

  springCache.set(key, lut);
  return lut;
}

function evaluateSpring(cfg: NonNullable<EasingConfig['spring']>, t: number): number {
  const lut = springLUT(cfg.stiffness, cfg.damping, cfg.mass, cfg.velocity);
  const idx = t * 256;
  const lo = Math.floor(idx);
  const hi = Math.min(lo + 1, 256);
  const frac = idx - lo;
  return lut[lo] + (lut[hi] - lut[lo]) * frac;
}

// ─── Public API ───

export function evaluateEasing(config: EasingConfig, t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;

  switch (config.type) {
    case 'linear':
      return t;

    case 'ease-in':
    case 'ease-out':
    case 'ease-in-out': {
      const [x1, y1, x2, y2] = PRESETS[config.type];
      return cubicBezierSolve(x1, y1, x2, y2, t);
    }

    case 'custom': {
      if (!config.bezier) return t;
      const [x1, y1, x2, y2] = config.bezier;
      return cubicBezierSolve(x1, y1, x2, y2, t);
    }

    case 'spring': {
      const spring = config.spring ?? { stiffness: 180, damping: 12, mass: 1, velocity: 0 };
      return evaluateSpring(spring, t);
    }

    default:
      return t;
  }
}

/** Default spring config */
export const DEFAULT_SPRING = { stiffness: 180, damping: 12, mass: 1, velocity: 0 };
