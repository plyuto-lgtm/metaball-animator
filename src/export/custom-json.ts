import type { Project } from '../model/types';

/**
 * Export the project as a compact custom JSON format.
 * This stores keyframes + metaball params — requires the metaball renderer to play back.
 */
export function exportCustomJSON(proj: Project): string {
  const data = {
    version: 2,
    name: proj.name,
    fps: proj.fps,
    duration: proj.duration,
    viewport: proj.viewport,
    groups: proj.groups.map(g => ({
      id: g.id,
      name: g.name,
      color: g.color,
      connection: g.connection,
      circles: g.circles.map(c => ({
        id: c.id,
        name: c.name,
        keyframes: c.keyframes.map(kf => ({
          f: kf.frame,
          x: round(kf.x),
          y: round(kf.y),
          r: round(kf.radius),
          e: serializeEasing(kf.easing),
        })),
      })),
    })),
  };

  return JSON.stringify(data, null, 2);
}

function round(v: number): number {
  return Math.round(v * 100) / 100;
}

function serializeEasing(e: { type: string; bezier?: number[]; spring?: object }): string | object {
  if (e.type === 'linear' || e.type === 'ease-in' || e.type === 'ease-out' || e.type === 'ease-in-out') {
    return e.type;
  }
  if (e.type === 'custom' && e.bezier) {
    return { t: 'c', b: e.bezier };
  }
  if (e.type === 'spring' && e.spring) {
    return { t: 's', ...e.spring };
  }
  return e.type;
}
