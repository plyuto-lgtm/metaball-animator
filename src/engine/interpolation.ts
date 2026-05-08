import type {
  PositionKeyframe, SizeKeyframe, BridgeKeyframe,
  CircleState, CircleLayer,
} from '../model/types';
import { evaluateEasing } from './easing';

/** Default position when a layer has no position keyframes — keeps the
 *  circle anchored at the canvas origin instead of teleporting. */
const DEFAULT_X = 0;
const DEFAULT_Y = 0;
/** Default radius when a layer has no size keyframes. */
const DEFAULT_R = 50;

/** Sample the position channel — returns x and y at `frame`. */
export function interpolatePosition(kfs: PositionKeyframe[], frame: number): { x: number; y: number } {
  if (kfs.length === 0) return { x: DEFAULT_X, y: DEFAULT_Y };
  if (kfs.length === 1) return { x: kfs[0].x, y: kfs[0].y };
  if (frame <= kfs[0].frame) return { x: kfs[0].x, y: kfs[0].y };
  const last = kfs[kfs.length - 1];
  if (frame >= last.frame) return { x: last.x, y: last.y };

  let prevIdx = 0;
  for (let i = 0; i < kfs.length - 1; i++) {
    if (kfs[i].frame <= frame && kfs[i + 1].frame >= frame) { prevIdx = i; break; }
  }
  const prev = kfs[prevIdx];
  const next = kfs[prevIdx + 1];
  const dur = next.frame - prev.frame;
  if (dur === 0) return { x: next.x, y: next.y };
  const t = evaluateEasing(prev.easing, (frame - prev.frame) / dur);
  return { x: lerp(prev.x, next.x, t), y: lerp(prev.y, next.y, t) };
}

/** Sample the size channel — returns the radius at `frame`. */
export function interpolateSize(kfs: SizeKeyframe[], frame: number): { r: number } {
  if (kfs.length === 0) return { r: DEFAULT_R };
  if (kfs.length === 1) return { r: Math.max(1, kfs[0].radius) };
  if (frame <= kfs[0].frame) return { r: Math.max(1, kfs[0].radius) };
  const last = kfs[kfs.length - 1];
  if (frame >= last.frame) return { r: Math.max(1, last.radius) };

  let prevIdx = 0;
  for (let i = 0; i < kfs.length - 1; i++) {
    if (kfs[i].frame <= frame && kfs[i + 1].frame >= frame) { prevIdx = i; break; }
  }
  const prev = kfs[prevIdx];
  const next = kfs[prevIdx + 1];
  const dur = next.frame - prev.frame;
  if (dur === 0) return { r: Math.max(1, next.radius) };
  const t = evaluateEasing(prev.easing, (frame - prev.frame) / dur);
  return { r: Math.max(1, lerp(prev.radius, next.radius, t)) };
}

/** Compose a full CircleState from the layer's two channel timelines. */
export function sampleCircle(layer: CircleLayer, frame: number): CircleState {
  const { x, y } = interpolatePosition(layer.posKeyframes, frame);
  const { r } = interpolateSize(layer.sizeKeyframes, frame);
  return { x, y, r };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Sample a bridge progress timeline at `frame`. Same hold-and-ease shape
 *  as `interpolateKeyframes` but on a single scalar 0–1 value. Returns
 *  null when the timeline is empty so callers can fall back to a default. */
export function interpolateBridge(keys: BridgeKeyframe[] | undefined, frame: number): number | null {
  if (!keys || keys.length === 0) return null;
  if (keys.length === 1) return clamp01(keys[0].value);
  if (frame <= keys[0].frame) return clamp01(keys[0].value);
  if (frame >= keys[keys.length - 1].frame) return clamp01(keys[keys.length - 1].value);

  let prevIdx = 0;
  for (let i = 0; i < keys.length - 1; i++) {
    if (keys[i].frame <= frame && keys[i + 1].frame >= frame) { prevIdx = i; break; }
  }
  const prev = keys[prevIdx];
  const next = keys[prevIdx + 1];
  const dur = next.frame - prev.frame;
  if (dur === 0) return clamp01(next.value);
  const t = evaluateEasing(prev.easing, (frame - prev.frame) / dur);
  return clamp01(lerp(prev.value, next.value, t));
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
