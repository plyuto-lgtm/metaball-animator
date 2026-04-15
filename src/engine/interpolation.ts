import type { Keyframe, EasingConfig, CircleState } from '../model/types';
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
