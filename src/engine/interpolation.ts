import type { Keyframe, BridgeKeyframe, CircleState } from '../model/types';
import { evaluateEasing } from './easing';

/**
 * Interpolate a list of keyframes at a given frame number.
 * Returns the interpolated circle state { x, y, r }.
 */
export function interpolateKeyframes(keyframes: Keyframe[], frame: number): CircleState {
  if (keyframes.length === 0) {
    return { x: 0, y: 0, r: 50 };
  }

  if (keyframes.length === 1) {
    const k = keyframes[0];
    return { x: k.x, y: k.y, r: k.radius };
  }

  // Before first keyframe — hold first value
  if (frame <= keyframes[0].frame) {
    const k = keyframes[0];
    return { x: k.x, y: k.y, r: k.radius };
  }

  // After last keyframe — hold last value
  if (frame >= keyframes[keyframes.length - 1].frame) {
    const k = keyframes[keyframes.length - 1];
    return { x: k.x, y: k.y, r: k.radius };
  }

  // Find surrounding keyframes
  let prevIdx = 0;
  for (let i = 0; i < keyframes.length - 1; i++) {
    if (keyframes[i].frame <= frame && keyframes[i + 1].frame >= frame) {
      prevIdx = i;
      break;
    }
  }

  const prev = keyframes[prevIdx];
  const next = keyframes[prevIdx + 1];
  const segmentDuration = next.frame - prev.frame;

  if (segmentDuration === 0) {
    return { x: next.x, y: next.y, r: next.radius };
  }

  const linearT = (frame - prev.frame) / segmentDuration;
  const t = evaluateEasing(prev.easing, linearT);

  return {
    x: lerp(prev.x, next.x, t),
    y: lerp(prev.y, next.y, t),
    r: Math.max(1, lerp(prev.radius, next.radius, t)), // clamp radius to prevent disappearing
  };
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
