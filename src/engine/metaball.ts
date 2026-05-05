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
  v: number, hSize: number, thickRatio: number,
  /** Blend between a constant base-spread and a proximity-driven spread.
   *  0 = bridge width is independent of how close the circles are
   *  (effectiveV = v · thickRatio always). 1 = bridge collapses entirely
   *  when proximity → 0. Historic hardcoded value: 0.7. */
  proximityWeight: number = 0.7,
  /** Exponent applied to the proximity term before the weight blend.
   *  1 = linear (default), >1 collapses bridges late and sharply,
   *  <1 holds bridges near full width across most of the range. */
  proximityCurve: number = 1,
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
  // Blend a constant base-spread with proximity. Weights sum to 1 so
  // proximityWeight=0 disables proximity entirely (constant spread) while
  // proximityWeight=1 makes the bridge collapse fully as circles separate.
  const baseWeight = 1 - proximityWeight;
  const shapedProximity = proximityCurve === 1 ? proximity : Math.pow(proximity, proximityCurve);
  const effectiveV = v * thickRatio * (baseWeight + shapedProximity * proximityWeight);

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
  breakEasing?: EasingConfig,
  /** Optional hard cap on cone length along the circle→target axis. Caller
   *  supplies this to prevent two opposing cones of a pair from crossing
   *  each other (a within-pair cone intersection). Spread/viability/
   *  handle-length all re-derive from the capped length, so the cone stays
   *  self-consistent. */
  maxConeLen?: number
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
  let coneLen = maxExtend * (1 - easedT);
  if (typeof maxConeLen === 'number' && maxConeLen >= 0 && coneLen > maxConeLen) {
    coneLen = maxConeLen;
  }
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

// ─── Bridge handle non-crossing cap ───
//
// On one bridge, the two near-end handle segments [pA → hA] and [pB → hB]
// both leave the same circle. If they physically cross each other, the
// two bezier sides of the bridge cross too — producing the X-pinch
// artefact where Ca1h and Ca2h end up on swapped sides of the chord.
// The fix is transverse: detect a ray-ray intersection within both
// segments, then shorten each handle to just before that intersection.

/** Cap two handle segments that share a circle so they can't cross each
 *  other. Mutates `hA` and `hB` in place. `safety` ∈ (0,1] pulls the caps
 *  a bit in from the exact crossing (default 0.85). */
export function capHandlePairNoCrossing(
  pA: Point, hA: Point,
  pB: Point, hB: Point,
  safety = 0.85,
): void {
  const dxA = hA.x - pA.x, dyA = hA.y - pA.y;
  const dxB = hB.x - pB.x, dyB = hB.y - pB.y;
  const ex  = pB.x - pA.x, ey  = pB.y - pA.y;
  const det = dxB * dyA - dxA * dyB;
  if (Math.abs(det) < 1e-9) return; // parallel — no crossing
  const tA = (dxB * ey - ex * dyB) / det;
  const tB = (dxA * ey - ex * dyA) / det;
  // Only act when both rays cross within their own length (i.e. the
  // handles, not some phantom extension, would actually overlap).
  if (tA <= 0 || tA >= 1 || tB <= 0 || tB >= 1) return;
  const sA = tA * safety;
  const sB = tB * safety;
  hA.x = pA.x + dxA * sA;
  hA.y = pA.y + dyA * sA;
  hB.x = pB.x + dxB * sB;
  hB.y = pB.y + dyB * sB;
}

/** Apply the non-crossing cap to both ends of a bridge: (h1/h2 on circle
 *  A) and (h3/h4 on circle B). */
export function capBridgeHandles(mb: MetaballResult, safety = 0.85): void {
  capHandlePairNoCrossing(mb.p1, mb.h1, mb.p2, mb.h2, safety);
  capHandlePairNoCrossing(mb.p3, mb.h3, mb.p4, mb.h4, safety);
}

/** Apply the non-crossing cap to a conical stub's wide-end tangent
 *  handles. The tip handles both sit on the same point (the tip) so
 *  they can't cross — only the circle-end pair needs checking. */
export function capConeHandles(stub: ConicalStubResult, safety = 0.85): void {
  capHandlePairNoCrossing(stub.p1, stub.h1, stub.p2, stub.h2, safety);
}

// ─── Tangent merging (bridges + cones) ───
//
// When several connectors share a circle (bridges, cones, or a mix), each
// places its two tangent points independently. If two neighbouring connectors
// sit angularly close, their facing tangent points crowd into each other —
// creating a visible V-shaped crease or a narrow pocket. This module detects
// such adjacencies and merges the facing tangents to a shared point on the
// circle, re-aligning both handles tangent to the circle and rescaling the
// bezier "far" handles so the whole curve adapts.
//
// It works uniformly on bridges and cones via a generic `MergeSource` that
// exposes the tangent/handle keys on its underlying result object, plus the
// "far" point (p3/p4 for bridges, tip for cones) of each bezier.

/** A single connector, as seen from one circle. Exposes mutable references
 *  into whatever result object holds the tangent/handle fields. */
export interface MergeSource {
  /** Unique id — sources with the same id won't merge with each other. */
  unitId: string;
  /** Index into the `circles[]` array. */
  circleIdx: number;
  /** Direction (radians) from this circle toward the connector's target. */
  centerAngle: number;
  /** The result object (mb or stub) whose fields will be mutated. */
  obj: any;
  /** Tangent on the CCW side of centerAngle (handle sign −1). */
  ccw: MergeSlot;
  /** Tangent on the CW  side of centerAngle (handle sign +1). */
  cw: MergeSlot;
}

export interface MergeSlot {
  nearKey: string;    // e.g. 'p1' on a bridge, 'p1' on a stub
  nearHKey: string;   // e.g. 'h1'
  farKey: string;     // far-end point of the same bezier ('p3' / 'tip')
  farHKey: string;    // far-end handle ('h3' / 'tipHandle1')
  sign: number;       // −1 (CCW side) or +1 (CW side)
}

/** Build sources for a full (non-broken) bridge between circles i and j. */
export function bridgeSources(
  pairIdx: number,
  i: number, j: number,
  circles: Circle[],
  mb: MetaballResult,
): [MergeSource, MergeSource] {
  const ci = circles[i], cj = circles[j];
  return [
    {
      unitId: `b${pairIdx}`,
      circleIdx: i,
      centerAngle: Math.atan2(cj.y - ci.y, cj.x - ci.x),
      obj: mb,
      ccw: { nearKey: 'p1', nearHKey: 'h1', farKey: 'p3', farHKey: 'h3', sign: -1 },
      cw:  { nearKey: 'p2', nearHKey: 'h2', farKey: 'p4', farHKey: 'h4', sign: +1 },
    },
    {
      unitId: `b${pairIdx}`,
      circleIdx: j,
      centerAngle: Math.atan2(ci.y - cj.y, ci.x - cj.x),
      obj: mb,
      ccw: { nearKey: 'p4', nearHKey: 'h4', farKey: 'p2', farHKey: 'h2', sign: -1 },
      cw:  { nearKey: 'p3', nearHKey: 'h3', farKey: 'p1', farHKey: 'h1', sign: +1 },
    },
  ];
}

/** Build a source for one half of a conical-stub pair: the stub that sits
 *  on `circleIdx` and points toward the other circle. */
export function stubSource(
  unitId: string,
  circleIdx: number,
  centerAngle: number,
  stub: ConicalStubResult,
): MergeSource {
  return {
    unitId,
    circleIdx,
    centerAngle,
    obj: stub,
    ccw: { nearKey: 'p1', nearHKey: 'h1', farKey: 'tip', farHKey: 'tipHandle1', sign: -1 },
    cw:  { nearKey: 'p2', nearHKey: 'h2', farKey: 'tip', farHKey: 'tipHandle2', sign: +1 },
  };
}

/** Merge adjacent tangents on shared circles across an arbitrary mix of
 *  bridges and cones. */
export function mergeTangents(
  circles: Circle[],
  sources: MergeSource[],
  /** Exponent on the chord-ratio scale applied to handles.
   *  0 = no scaling, 1 = linear (default), >1 = amplified. */
  scaleExp = 1,
  /** Extra angular tolerance (radians) on top of the geometric overlap
   *  test — merge also when the uncovered arc between adjacent facing
   *  tangents is smaller than this value. */
  extraGap = 0,
  /** Max fraction of sibling-tangent distance the near handle is allowed
   *  to span (prevents the two sides of one bridge from crossing after
   *  merge). 0.5 is a balanced default. */
  sibClamp = 0.5,
  /** Easing applied to the linear blend → effective sib clamp ramp.
   *  Lets the user shape how abruptly the clamp engages. Defaults to
   *  identity (linear) when not provided. */
  sibClampEasing?: EasingConfig,
): void {
  const HALF_PI = Math.PI / 2;
  const TWO_PI = Math.PI * 2;
  const norm = (a: number) => ((a % TWO_PI) + TWO_PI) % TWO_PI;

  const byCircle = new Map<number, MergeSource[]>();
  for (const s of sources) {
    s.centerAngle = norm(s.centerAngle);
    const list = byCircle.get(s.circleIdx);
    if (list) list.push(s); else byCircle.set(s.circleIdx, [s]);
  }

  for (const [ci, items] of byCircle) {
    if (items.length < 2) continue;
    const c = circles[ci];
    items.sort((a, b) => a.centerAngle - b.centerAngle);

    for (let k = 0; k < items.length; k++) {
      const M = items[k];
      const N = items[(k + 1) % items.length];
      if (M.unitId === N.unitId) continue;

      let gap = N.centerAngle - M.centerAngle;
      if (gap <= 0) gap += TWO_PI;

      // Skip back-side / wrap-around adjacencies — bridges on opposite
      // halves of the circle aren't really "facing" each other and
      // shouldn't merge even if `extraGap` is large.
      if (gap >= Math.PI) continue;

      const mSlot = M.ccw;  // sign −1
      const nSlot = N.cw;   // sign +1

      // Read current tangent angles from the objects (values may have
      // been mutated by an earlier merge iteration).
      const mNearP = M.obj[mSlot.nearKey] as Point;
      const nNearP = N.obj[nSlot.nearKey] as Point;
      const mAng = Math.atan2(mNearP.y - c.y, mNearP.x - c.x);
      const nAng = Math.atan2(nNearP.y - c.y, nNearP.x - c.x);

      let sM = norm(mAng) - M.centerAngle;
      if (sM < 0) sM += TWO_PI;
      if (sM > Math.PI) sM -= TWO_PI;
      let sN = N.centerAngle - norm(nAng);
      if (sN < 0) sN += TWO_PI;
      if (sN > Math.PI) sN -= TWO_PI;

      const intrudeM = Math.max(0, sM);
      const intrudeN = Math.max(0, sN);
      const tangentGap = gap - intrudeM - intrudeN;
      if (tangentGap > extraGap) continue;

      // Smooth merge: fade the rescale in over a transition band instead
      // of snapping on/off at the threshold. The band grows with the
      // user's mergeGap tolerance so the easing has room to shape a wide
      // range of static configs — with a fixed-width band, dense hubs
      // sit at `blend = 1` and any easing curve looks identical.
      const TRANSITION = Math.max(0.2, extraGap);
      const rawBlend = Math.min(1, (extraGap - tangentGap) / Math.max(TRANSITION, 1e-6));
      if (rawBlend <= 0) continue;
      // Optional easing reshapes the entire merge ramp — affects angle
      // blend toward the midpoint, handle chord rescale, AND the sib
      // clamp engagement. Without that, the easing only retunes the clamp
      // ratio inside an already-narrow transition band, making its effect
      // hard to feel. With the eased blend driving everything, the curve
      // visibly shapes how the bridge collapses into a merge.
      const blend = sibClampEasing ? evaluateEasing(sibClampEasing, rawBlend) : rawBlend;

      // Midpoint angle — the fully-merged target
      const a1 = norm(mAng), a2 = norm(nAng);
      let delta = a2 - a1;
      if (delta < -Math.PI) delta += TWO_PI;
      if (delta >  Math.PI) delta -= TWO_PI;
      const mid = norm(a1 + delta / 2);

      // Effective clamp fades from 1 (no clamp) → sibClamp as blend ramps up.
      const effSibClamp = 1 - (1 - sibClamp) * blend;

      const rescale = (source: MergeSource, slot: MergeSlot, oldAng: number) => {
        const obj = source.obj;
        const oldNear  = obj[slot.nearKey]   as Point;
        const oldNearH = obj[slot.nearHKey]  as Point;
        const farP     = obj[slot.farKey]    as Point;
        const farH     = obj[slot.farHKey]   as Point;

        // Blend this tangent's angle toward the merged midpoint
        let dA = mid - oldAng;
        if (dA < -Math.PI) dA += TWO_PI;
        if (dA >  Math.PI) dA -= TWO_PI;
        const newAng = norm(oldAng + dA * blend);
        const newP = getVector(c, newAng, c.r);

        const oldHLen  = dist(oldNear, oldNearH);
        const oldChord = dist(oldNear, farP);
        const newChord = dist(newP, farP);
        const rawK = oldChord > 1e-6 ? (newChord / oldChord) : 1;
        const k = Math.pow(rawK, scaleExp);

        // The sibling tangent is the OTHER side (ccw⇔cw) of the same
        // connector on the same circle. Read its current position
        // (it may have been mutated earlier).
        const sibling = slot === source.ccw ? source.cw : source.ccw;
        const sibP = obj[sibling.nearKey] as Point;
        // Straight-line distance to the sibling tangent on this circle —
        // the near handle must stay well inside this to prevent the
        // connector's own two bezier sides from crossing.
        const sibDist = dist(newP, sibP);

        const rawNearHLen = oldHLen * k;
        const nearHLen = Math.min(rawNearHLen, sibDist * effSibClamp);

        obj[slot.nearKey]  = newP;
        obj[slot.nearHKey] = getVector(newP, newAng + slot.sign * HALF_PI, nearHLen);

        // Scale the far handle by the same ratio that was actually applied
        // to the near handle (after clamping) — keeps the bezier balanced
        // without over-flattening the far side.
        const effectiveK = oldHLen > 1e-6 ? nearHLen / oldHLen : k;
        const farDir    = Math.atan2(farH.y - farP.y, farH.x - farP.x);
        const farOldLen = dist(farH, farP);
        obj[slot.farHKey] = getVector(farP, farDir, farOldLen * effectiveK);
      };

      rescale(M, mSlot, mAng);
      rescale(N, nSlot, nAng);
    }
  }
}
