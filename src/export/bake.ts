import type { Project, ConnectionParams } from '../model/types';
import { getCirclePairsFromRelations } from '../model/types';
import { interpolateKeyframes } from '../engine/interpolation';
import {
  metaball, conicalStub, dist, maxConnectionDist,
  type Circle, type Point,
} from '../engine/metaball';

export interface BakedPath {
  vertices: [number, number][];
  inTangents: [number, number][];
  outTangents: [number, number][];
  closed: boolean;
}

/** Special marker: render as a Lottie ellipse instead of a path */
export interface BakedEllipse {
  type: 'ellipse';
  cx: number;
  cy: number;
  rx: number;
  ry: number;
}

export type BakedShape = BakedPath | BakedEllipse;

export function isEllipse(s: BakedShape): s is BakedEllipse {
  return 'type' in s && s.type === 'ellipse';
}

export interface BakedGroupFrame {
  groupId: string;
  shapes: BakedShape[];
}

export interface BakedFrame {
  frame: number;
  groups: BakedGroupFrame[];
}

export function bakeFrames(proj: Project): BakedFrame[] {
  const frames: BakedFrame[] = [];
  for (let f = 0; f < proj.duration; f++) frames.push(bakeFrame(proj, f));
  return frames;
}

/** Bake a single frame's geometry. Cheaper path for one-shot renders
 *  (e.g. SVG of the current frame) that don't need the whole timeline. */
export function bakeFrame(proj: Project, f: number): BakedFrame {
  const groups: BakedGroupFrame[] = [];
  for (const group of proj.groups) {
    if (!group.visible) continue;

    const circles: Circle[] = group.circles.map(c => {
      const cs = interpolateKeyframes(c.keyframes, f);
      return { x: cs.x, y: cs.y, r: cs.r };
    });
    const conn = group.connection;
    const pairs = getCirclePairsFromRelations(group.circles);
    const shapes = computeGroupShapes(circles, conn, pairs);
    groups.push({ groupId: group.id, shapes });
  }
  return { frame: f, groups };
}

function computeGroupShapes(circles: Circle[], conn: ConnectionParams, pairs: [number, number][]): BakedShape[] {
  const shapes: BakedShape[] = [];

  // Add ellipses for all circles
  for (const c of circles) {
    shapes.push({ type: 'ellipse', cx: c.x, cy: c.y, rx: c.r, ry: c.r });
  }
  for (const [i, j] of pairs) {
    const c1 = circles[i], c2 = circles[j];
    const d = dist(c1, c2);
    const maxDist = maxConnectionDist(c1.r, c2.r);
    const breakZone = (c1.r + c2.r) * conn.breakZoneFactor;
    const mb = metaball(c1, c2, conn.vFactor, conn.handleSize, conn.lineThickRatio, conn.proximityWeight ?? 0.7);

    if (mb) {
      shapes.push(metaballBridgePath(mb));
    } else if (d <= maxDist + breakZone && d > Math.abs(c1.r - c2.r)) {
      const breakT = Math.max(0, Math.min(1, (d - maxDist) / breakZone));
      const stub1 = conicalStub(c1, c2, breakT, conn.lineThickRatio, conn.vFactor, conn.breakReach, conn.breakEasePow, conn.breakEasing);
      const stub2 = conicalStub(c2, c1, breakT, conn.lineThickRatio, conn.vFactor, conn.breakReach, conn.breakEasePow);
      if (stub1.coneLen >= 0.5 && stub1.spread >= 0.001) {
        shapes.push(stubBridgePath(c1, stub1));
      }
      if (stub2.coneLen >= 0.5 && stub2.spread >= 0.001) {
        shapes.push(stubBridgePath(c2, stub2));
      }
    }
  }

  return shapes;
}

// ─── Bridge path (just the connector, no circle arcs) ───

function metaballBridgePath(mb: NonNullable<ReturnType<typeof metaball>>): BakedPath {
  const { p1, p2, p3, p4, h1, h2, h3, h4 } = mb;

  return {
    vertices: [
      [p1.x, p1.y],
      [p3.x, p3.y],
      [p4.x, p4.y],
      [p2.x, p2.y],
    ],
    outTangents: [
      [h1.x - p1.x, h1.y - p1.y],
      [0, 0],
      [h4.x - p4.x, h4.y - p4.y],
      [0, 0],
    ],
    inTangents: [
      [0, 0],
      [h3.x - p3.x, h3.y - p3.y],
      [0, 0],
      [h2.x - p2.x, h2.y - p2.y],
    ],
    closed: true,
  };
}

// ─── Stub bridge path (teardrop without circle arc) ───

function stubBridgePath(circle: Circle, stub: ReturnType<typeof conicalStub>): BakedPath {
  const { p1, p2, tip, h1, h2, tipHandle1, tipHandle2 } = stub;

  return {
    vertices: [
      [p1.x, p1.y],
      [tip.x, tip.y],
      [p2.x, p2.y],
    ],
    outTangents: [
      [h1.x - p1.x, h1.y - p1.y],
      [tipHandle2.x - tip.x, tipHandle2.y - tip.y],
      [0, 0],
    ],
    inTangents: [
      [0, 0],
      [tipHandle1.x - tip.x, tipHandle1.y - tip.y],
      [h2.x - p2.x, h2.y - p2.y],
    ],
    closed: true,
  };
}
