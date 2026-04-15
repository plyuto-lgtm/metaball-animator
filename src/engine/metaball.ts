// ─── Geometry Helpers ───

export interface Point {
  x: number;
  y: number;
}

export interface Circle extends Point {
  r: number;
}

export function dist(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function angleBetween(a: Point, b: Point): number {
  return Math.atan2(a.y - b.y, a.x - b.x);
}

export function getVector(center: Point, angle: number, r: number): Point {
  return { x: center.x + Math.cos(angle) * r, y: center.y + Math.sin(angle) * r };
}

// ─── Metaball Result Types ───

export interface MetaballResult {
  p1: Point; p2: Point; p3: Point; p4: Point;
  h1: Point; h2: Point; h3: Point; h4: Point;
  r2: number;
  escaped: boolean;
  angleBtwn: number;
  maxSpread: number;
  effectiveV: number;
  proximity: number;
  d: number;
}

export interface ConicalStubResult {
  p1: Point; p2: Point; tip: Point;
  h1: Point; h2: Point;
  tipHandle1: Point; tipHandle2: Point;
  angle1: number; angle2: number; angleBtwn: number;
  spread: number; tipDist: number; coneLen: number;
  breakT: number; coneViability: number;
}

// ─── Core Metaball Algorithm ───
// Hiroyuki Sato / Varun Vachhar method
// Connects two circles with cubic Bézier curves.

export function metaball(
  c1: Circle, c2: Circle,
  v: number, hSize: number, thickRatio: number
): MetaballResult | null {
  const HALF_PI = Math.PI / 2;
  const r1 = c1.r, r2 = c2.r;
  const d = dist(c1, c2);

  const maxDist = r1 + r2 * 2.5;

  if (r1 === 0 || r2 === 0 || d > maxDist || d <= Math.abs(r1 - r2)) {
    return null;
  }

  let u1 = 0, u2 = 0;

  if (d < r1 + r2) {
    u1 = Math.acos((r1 * r1 + d * d - r2 * r2) / (2 * r1 * d));
    u2 = Math.acos((r2 * r2 + d * d - r1 * r1) / (2 * r2 * d));
  }

  const angleBtwn = angleBetween(c2, c1);
  const cosArg = Math.max(-1, Math.min(1, (r1 - r2) / d));
  const maxSpread = Math.acos(cosArg);
  const proximity = 1 - Math.max(0, Math.min(1, (d - (r1 + r2)) / (maxDist - (r1 + r2))));
  const effectiveV = v * (thickRatio * 0.3 + proximity * thickRatio * 0.7);

  const angle1 = angleBtwn + u1 + (maxSpread - u1) * effectiveV;
  const angle2 = angleBtwn - u1 - (maxSpread - u1) * effectiveV;
  const angle3 = angleBtwn + Math.PI - u2 - (Math.PI - u2 - maxSpread) * effectiveV;
  const angle4 = angleBtwn - Math.PI + u2 + (Math.PI - u2 - maxSpread) * effectiveV;

  const p1 = getVector(c1, angle1, r1);
  const p2 = getVector(c1, angle2, r1);
  const p3 = getVector(c2, angle3, r2);
  const p4 = getVector(c2, angle4, r2);

  const totalRadius = r1 + r2;
  const d2Base = Math.min(effectiveV * hSize, Math.hypot(p1.x - p3.x, p1.y - p3.y) / totalRadius);
  const d2 = d2Base * Math.min(1, (d * 2) / totalRadius);

  const hr1 = r1 * d2;
  const hr2 = r2 * d2;

  const h1 = getVector(p1, angle1 - HALF_PI, hr1);
  const h2 = getVector(p2, angle2 + HALF_PI, hr1);
  const h3 = getVector(p3, angle3 + HALF_PI, hr2);
  const h4 = getVector(p4, angle4 - HALF_PI, hr2);

  const escaped = d > r1;

  return {
    p1, p2, p3, p4,
    h1, h2, h3, h4,
    r2, escaped, angleBtwn,
    maxSpread, effectiveV, proximity, d,
  };
}

// ─── Conical Stub (break zone) ───

import type { EasingConfig } from '../model/types';
import { evaluateEasing } from './easing';

function easeOutPow(t: number, pow: number): number {
  return 1 - Math.pow(1 - t, pow);
}

export function conicalStub(
  circle: Circle, target: Circle,
  breakT: number, thickRatio: number, v: number,
  reach: number, easePow: number,
  breakEasing?: EasingConfig
): ConicalStubResult {
  const HALF_PI = Math.PI / 2;
  const r = circle.r;
  const tr = target.r;
  const d = dist(circle, target);
  const angleBtwn = Math.atan2(target.y - circle.y, target.x - circle.x);

  const gap = d - r - tr;
  const gapMid = r + Math.max(0, gap) / 2;
  const maxExtend = Math.max(0, gapMid - r) * reach;
  // Use breakEasing curve if provided, otherwise fall back to power easeOut
  const easedT = breakEasing ? evaluateEasing(breakEasing, breakT) : easeOutPow(breakT, easePow);
  const coneLen = maxExtend * (1 - easedT);
  const tipDist = r + coneLen;

  const coneViability = maxExtend > 0 ? Math.min(1, coneLen / (r * 0.3)) : 0;
  const spread = Math.max(0, thickRatio * v * 0.5 * (1 - breakT) * coneViability);

  const angle1 = angleBtwn + spread;
  const angle2 = angleBtwn - spread;
  const p1 = getVector(circle, angle1, r);
  const p2 = getVector(circle, angle2, r);
  const tip = getVector(circle, angleBtwn, tipDist);

  const handleLen = Math.max(0, coneLen * 0.7);
  const h1 = getVector(p1, angle1 - HALF_PI, handleLen);
  const h2 = getVector(p2, angle2 + HALF_PI, handleLen);

  const tipPull = coneLen * 0.4;
  const tipHandle1 = getVector(tip, angleBtwn + Math.PI, tipPull);
  const tipHandle2 = getVector(tip, angleBtwn + Math.PI, tipPull);

  return {
    p1, p2, tip,
    h1, h2, tipHandle1, tipHandle2,
    angle1, angle2, angleBtwn,
    spread, tipDist, coneLen,
    breakT, coneViability,
  };
}

/** Maximum connection distance for two circles */
export function maxConnectionDist(r1: number, r2: number): number {
  return r1 + r2 * 2.5;
}
