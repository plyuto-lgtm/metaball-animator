import type { Project } from '../model/types';
import { bakeFrames, isEllipse, type BakedFrame, type BakedPath, type BakedShape, type BakedEllipse } from './bake';

export function exportLottie(proj: Project): object {
  const frames = bakeFrames(proj);
  const { width, height } = proj.viewport;

  return {
    v: '5.7.4',
    fr: proj.fps,
    ip: 0,
    op: proj.duration,
    w: width,
    h: height,
    nm: proj.name,
    ddd: 0,
    assets: [],
    layers: buildLayers(proj, frames),
  };
}

function buildLayers(proj: Project, frames: BakedFrame[]): object[] {
  const layers: object[] = [];

  for (const group of proj.groups) {
    if (!group.visible) continue;

    const groupFrames = frames.map(f => {
      const gf = f.groups.find(g => g.groupId === group.id);
      return gf?.shapes ?? [];
    });

    // Categorize shapes by slot: each slot is either always-ellipse or always-path
    const maxShapes = Math.max(...groupFrames.map(sf => sf.length));
    const shapeItems: object[] = [];

    for (let si = 0; si < maxShapes; si++) {
      const firstShape = findFirstShape(groupFrames, si);
      if (!firstShape) continue;

      if (isEllipse(firstShape)) {
        // Build animated ellipse
        shapeItems.push(buildAnimatedEllipse(groupFrames, si, proj.duration));
      } else {
        // Build animated path
        shapeItems.push(buildAnimatedPath(groupFrames, si, proj.duration));
      }
    }

    // Fill
    shapeItems.push({
      ty: 'fl',
      c: { a: 0, k: hexToLottieColor('#e8e4de') },
      o: { a: 0, k: 100 },
      r: 1,
    });

    // Transform
    shapeItems.push({
      ty: 'tr',
      p: { a: 0, k: [0, 0] },
      a: { a: 0, k: [0, 0] },
      s: { a: 0, k: [100, 100] },
      r: { a: 0, k: 0 },
      o: { a: 0, k: 100 },
    });

    layers.push({
      ddd: 0,
      ind: layers.length,
      ty: 4,
      nm: group.name,
      sr: 1,
      ks: {
        o: { a: 0, k: 100 },
        r: { a: 0, k: 0 },
        p: { a: 0, k: [0, 0, 0] },
        a: { a: 0, k: [0, 0, 0] },
        s: { a: 0, k: [100, 100, 100] },
      },
      ao: 0,
      shapes: [{ ty: 'gr', it: shapeItems, nm: group.name }],
      ip: 0,
      op: proj.duration,
      st: 0,
    });
  }

  return layers;
}

function findFirstShape(groupFrames: BakedShape[][], idx: number): BakedShape | null {
  for (const frame of groupFrames) {
    if (frame[idx]) return frame[idx];
  }
  return null;
}

// ─── Animated Ellipse ───

function buildAnimatedEllipse(groupFrames: BakedShape[][], idx: number, duration: number): object {
  const ellipses = groupFrames.map(f => {
    const s = f[idx];
    return (s && isEllipse(s)) ? s : null;
  });

  const first = ellipses.find(e => e !== null)!;

  // Check if static
  const isStatic = ellipses.every(e =>
    e !== null &&
    Math.abs(e.cx - first.cx) < 0.1 && Math.abs(e.cy - first.cy) < 0.1 &&
    Math.abs(e.rx - first.rx) < 0.1
  );

  if (isStatic) {
    return {
      ty: 'el',
      d: 1,
      p: { a: 0, k: [first.cx, first.cy] },
      s: { a: 0, k: [first.rx * 2, first.ry * 2] },
    };
  }

  // Animated position and size
  const posKfs: object[] = [];
  const sizeKfs: object[] = [];

  for (let f = 0; f < duration; f++) {
    const e = ellipses[f] ?? first;
    posKfs.push({ t: f, s: [e.cx, e.cy], h: 1 });
    sizeKfs.push({ t: f, s: [e.rx * 2, e.ry * 2], h: 1 });
  }

  return {
    ty: 'el',
    d: 1,
    p: { a: 1, k: posKfs },
    s: { a: 1, k: sizeKfs },
  };
}

// ─── Animated Path ───

function buildAnimatedPath(groupFrames: BakedShape[][], idx: number, duration: number): object {
  const paths = groupFrames.map(f => {
    const s = f[idx];
    return (s && !isEllipse(s)) ? s as BakedPath : null;
  });

  const refPath = paths.find(p => p !== null);
  if (!refPath) {
    return { ty: 'sh', d: 1, ks: { a: 0, k: { v: [[0, 0]], i: [[0, 0]], o: [[0, 0]], c: false } } };
  }

  const zeroPath = makeZeroPath(refPath);

  const isStatic = paths.every(p => p !== null && pathsEqual(refPath, p));

  if (isStatic) {
    return { ty: 'sh', d: 1, ks: { a: 0, k: pathToLottie(refPath) } };
  }

  const keyframes: object[] = [];
  for (let f = 0; f < duration; f++) {
    let p = paths[f];
    if (!p || p.vertices.length !== refPath.vertices.length) {
      p = zeroPath;
    }
    keyframes.push({ t: f, s: [pathToLottie(p)], h: 1 });
  }

  return { ty: 'sh', d: 1, ks: { a: 1, k: keyframes } };
}

function makeZeroPath(ref: BakedPath): BakedPath {
  const cx = ref.vertices.reduce((s, v) => s + v[0], 0) / ref.vertices.length;
  const cy = ref.vertices.reduce((s, v) => s + v[1], 0) / ref.vertices.length;
  return {
    vertices: ref.vertices.map(() => [cx, cy] as [number, number]),
    inTangents: ref.vertices.map(() => [0, 0] as [number, number]),
    outTangents: ref.vertices.map(() => [0, 0] as [number, number]),
    closed: ref.closed,
  };
}

function pathToLottie(p: BakedPath): object {
  return { v: p.vertices, i: p.inTangents, o: p.outTangents, c: p.closed };
}

function pathsEqual(a: BakedPath, b: BakedPath): boolean {
  if (a.vertices.length !== b.vertices.length) return false;
  for (let i = 0; i < a.vertices.length; i++) {
    if (Math.abs(a.vertices[i][0] - b.vertices[i][0]) > 0.1) return false;
    if (Math.abs(a.vertices[i][1] - b.vertices[i][1]) > 0.1) return false;
  }
  return true;
}

function hexToLottieColor(hex: string): number[] {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  return [r, g, b];
}
