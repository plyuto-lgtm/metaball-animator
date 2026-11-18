// ─── Glyph Grid ───
//
// A grid-construction mode for metaball groups. A glyph is a set of slots on
// a rows × cols grid plus explicit joins between neighbouring slots
// (straight or diagonal). `glyphToGroup` turns it into a regular
// MetaballGroup — one circle per slot, one relation per join — so the
// result is animated with the normal timeline like any other group.

import type { CircleLayer, EasingConfig, MetaballGroup } from '../model/types';
import { DEFAULT_CONNECTION, uid } from '../model/types';

export type Cell = [number, number]; // [row, col]

export interface Glyph {
  cols: number;
  rows: number;
  /** Slot diameter as a percentage of the grid pitch. */
  size: number;
  cells: Set<string>;
  edges: Set<string>;
  /** Slot that sizes radiate from when `scale === 'falloff'`. */
  center: string | null;
  scale: 'uniform' | 'falloff';
  /** Size lost per ring level, percent. */
  falloff: number;
  /** −100…100: bends how levels are spaced (ease-out < 0 < ease-in). */
  curve: number;
}

export const key = (r: number, c: number): string => `${r},${c}`;
export const parseKey = (k: string): Cell => k.split(',').map(Number) as Cell;
export const edgeKey = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);

export function emptyGlyph(): Glyph {
  return { cols: 7, rows: 7, size: 92, cells: new Set(), edges: new Set(), center: null, scale: 'uniform', falloff: 28, curve: 0 };
}

export function cloneGlyph(g: Glyph): Glyph {
  return { ...g, cells: new Set(g.cells), edges: new Set(g.edges) };
}

export const inGrid = (g: Glyph, r: number, c: number): boolean => r >= 0 && c >= 0 && r < g.rows && c < g.cols;
export const has = (g: Glyph, r: number, c: number): boolean => inGrid(g, r, c) && g.cells.has(key(r, c));

/** Cells inside the current grid (cells outside stay stored so growing the grid restores them). */
export function liveCells(g: Glyph): Cell[] {
  const out: Cell[] = [];
  g.cells.forEach(k => { const q = parseKey(k); if (inGrid(g, q[0], q[1])) out.push(q); });
  return out;
}
export function liveEdges(g: Glyph): [Cell, Cell][] {
  const out: [Cell, Cell][] = [];
  g.edges.forEach(e => {
    const [a, b] = e.split('|');
    const A = parseKey(a), B = parseKey(b);
    if (has(g, A[0], A[1]) && has(g, B[0], B[1])) out.push([A, B]);
  });
  return out;
}

// ─── Symmetry ───

export type SymmetryId = 'none' | 'x' | 'y' | 'xy' | 'r2' | 'r4' | 'k8';
type Op = 'i' | 'fx' | 'fy' | 'fxy' | 'r90' | 'r270' | 't' | 'at';

export const SYMMETRIES: { id: SymmetryId; label: string; ops: Op[]; square?: boolean }[] = [
  { id: 'none', label: 'Symmetry off', ops: ['i'] },
  { id: 'x', label: 'Mirror left and right', ops: ['i', 'fx'] },
  { id: 'y', label: 'Mirror top and bottom', ops: ['i', 'fy'] },
  { id: 'xy', label: 'Mirror both ways', ops: ['i', 'fx', 'fy', 'fxy'] },
  { id: 'r2', label: 'Half turn', ops: ['i', 'fxy'] },
  { id: 'r4', label: 'Quarter turns (square grid)', ops: ['i', 'r90', 'fxy', 'r270'], square: true },
  { id: 'k8', label: 'Kaleidoscope (square grid)', ops: ['i', 'r90', 'fxy', 'r270', 'fx', 'fy', 't', 'at'], square: true },
];

/** Apply one symmetry transform. Works on fractional coordinates too (used for drag trails). */
export function transform(g: Glyph, op: Op, r: number, c: number): Cell {
  const R = g.rows - 1, C = g.cols - 1;
  switch (op) {
    case 'fx': return [r, C - c];
    case 'fy': return [R - r, c];
    case 'fxy': return [R - r, C - c];
    case 'r90': return [c, C - r];
    case 'r270': return [R - c, r];
    case 't': return [c, r];
    case 'at': return [C - c, R - r];
    default: return [r, c];
  }
}

export function symmetryOps(g: Glyph, sym: SymmetryId): Op[] {
  const def = SYMMETRIES.find(s => s.id === sym) ?? SYMMETRIES[0];
  if (def.square && g.rows !== g.cols) return ['i'];
  return def.ops;
}

export function imagesOf(g: Glyph, sym: SymmetryId, r: number, c: number): Cell[] {
  const out: Cell[] = [];
  const seen = new Set<string>();
  for (const op of symmetryOps(g, sym)) {
    const q = transform(g, op, r, c);
    const k = key(q[0], q[1]);
    if (!seen.has(k) && inGrid(g, q[0], q[1])) { seen.add(k); out.push(q); }
  }
  return out;
}

// ─── Edits (all symmetry-aware) ───

export function addSlot(g: Glyph, sym: SymmetryId, r: number, c: number): void {
  for (const q of imagesOf(g, sym, r, c)) g.cells.add(key(q[0], q[1]));
}

export function removeSlot(g: Glyph, sym: SymmetryId, r: number, c: number): void {
  for (const q of imagesOf(g, sym, r, c)) {
    const k = key(q[0], q[1]);
    g.cells.delete(k);
    if (g.center === k) g.center = null;
    for (const e of [...g.edges]) if (e.split('|').includes(k)) g.edges.delete(e);
  }
}

function joinOne(g: Glyph, a: Cell, b: Cell): void {
  const dr = Math.abs(a[0] - b[0]), dc = Math.abs(a[1] - b[1]);
  if (dr > 1 || dc > 1 || (!dr && !dc)) return;
  if (!inGrid(g, a[0], a[1]) || !inGrid(g, b[0], b[1])) return;
  g.edges.add(edgeKey(key(a[0], a[1]), key(b[0], b[1])));
}

export function joinSlots(g: Glyph, sym: SymmetryId, a: Cell, b: Cell): void {
  for (const op of symmetryOps(g, sym)) joinOne(g, transform(g, op, a[0], a[1]), transform(g, op, b[0], b[1]));
}

export function cutJoin(g: Glyph, sym: SymmetryId, a: Cell, b: Cell): void {
  for (const op of symmetryOps(g, sym)) {
    const A = transform(g, op, a[0], a[1]), B = transform(g, op, b[0], b[1]);
    g.edges.delete(edgeKey(key(A[0], A[1]), key(B[0], B[1])));
  }
}

/** Snap a run from `anchor` toward `target` to one of eight directions, stopping at the grid edge. */
export function lineCells(g: Glyph, anchor: Cell, target: Cell): Cell[] {
  const dR = target[0] - anchor[0], dC = target[1] - anchor[1];
  if (!dR && !dC) return [anchor];
  const oct = Math.round(Math.atan2(dR, dC) / (Math.PI / 4));
  const dir: Cell = [Math.round(Math.sin(oct * Math.PI / 4)), Math.round(Math.cos(oct * Math.PI / 4))];
  let len = Math.round((dR * dir[0] + dC * dir[1]) / (dir[0] * dir[0] + dir[1] * dir[1]));
  while (len > 0 && !inGrid(g, anchor[0] + dir[0] * len, anchor[1] + dir[1] * len)) len--;
  const out: Cell[] = [anchor];
  for (let i = 1; i <= len; i++) out.push([anchor[0] + dir[0] * i, anchor[1] + dir[1] * i]);
  return out;
}

export function applyRun(g: Glyph, sym: SymmetryId, cells: Cell[]): void {
  cells.forEach((q, i) => {
    addSlot(g, sym, q[0], q[1]);
    if (i) joinSlots(g, sym, cells[i - 1], q);
  });
}

/** Mirror whatever is already drawn through the current symmetry. */
export function applySymmetryToDrawing(g: Glyph, sym: SymmetryId): void {
  const cells = liveCells(g), edges = liveEdges(g);
  cells.forEach(q => addSlot(g, sym, q[0], q[1]));
  edges.forEach(([a, b]) => joinSlots(g, sym, a, b));
}

// ─── Sizes ───

/** Ring distance from the centre in grid steps — a diagonal step counts as two. */
export function levelOf(g: Glyph, r: number, c: number, origin: string | null = g.center): number {
  if (!origin) return 0;
  const [cr, cc] = parseKey(origin);
  return Math.abs(r - cr) + Math.abs(c - cc);
}

export const centerActive = (g: Glyph): boolean => !!g.center && has(g, ...parseKey(g.center));

export function maxLevel(g: Glyph, origin: string | null = g.center): number {
  let m = 0;
  for (const [r, c] of liveCells(g)) m = Math.max(m, levelOf(g, r, c, origin));
  return m;
}

export function falloffScale(g: Glyph, level: number, maxL: number): number {
  const k = Math.pow(2, g.curve / 50), L = Math.max(1, maxL);
  return Math.max(0.12, Math.pow(1 - g.falloff / 100, L * Math.pow(level / L, k)));
}

/** Size multiplier (0–1) for a slot under the glyph's scale mode. */
export function scaleOf(g: Glyph, r: number, c: number): number {
  if (g.scale !== 'falloff' || !centerActive(g)) return 1;
  return falloffScale(g, levelOf(g, r, c), maxLevel(g));
}

// ─── Layout ───

export interface GridLayout {
  pitch: number;
  /** Canvas position of cell (0, 0). */
  ox: number;
  oy: number;
}

/** Fit either the whole grid or only the drawn mark into a w × h box with `pad` margin. */
export function layoutGlyph(g: Glyph, w: number, h: number, pad: number, fit: 'grid' | 'mark'): GridLayout {
  let r0 = 0, c0 = 0, r1 = g.rows - 1, c1 = g.cols - 1;
  if (fit === 'mark') {
    const cells = liveCells(g);
    if (cells.length) {
      r0 = Math.min(...cells.map(q => q[0])); r1 = Math.max(...cells.map(q => q[0]));
      c0 = Math.min(...cells.map(q => q[1])); c1 = Math.max(...cells.map(q => q[1]));
    }
  }
  const spanC = c1 - c0 + 1, spanR = r1 - r0 + 1;
  const pitch = Math.max(4, Math.min((w - pad * 2) / spanC, (h - pad * 2) / spanR));
  const ox = w / 2 - ((c0 + c1) / 2) * pitch;
  const oy = h / 2 - ((r0 + r1) / 2) * pitch;
  return { pitch, ox, oy };
}

export const cellCenter = (L: GridLayout, r: number, c: number): { x: number; y: number } => ({ x: L.ox + c * L.pitch, y: L.oy + r * L.pitch });

// ─── Conversion to a metaball group ───

export type IntroKind = 'none' | 'bloom' | 'pop';

export interface IntroOptions {
  kind: IntroKind;
  /** First frame of the intro (usually the playhead). */
  startFrame: number;
  /** Frames between consecutive ring levels. */
  stagger: number;
  /** Frames each slot takes to settle. */
  travel: number;
}

const SPRING: EasingConfig = { type: 'spring', spring: { stiffness: 110, damping: 13, mass: 1, velocity: 0 } };
const HOLD: EasingConfig = { type: 'ease-in-out' };

/** The slot animation radiates from: the centre if set, else the slot nearest the mark's middle. */
export function introOrigin(g: Glyph): string | null {
  if (centerActive(g)) return g.center;
  const cells = liveCells(g);
  if (!cells.length) return null;
  const mr = cells.reduce((s, q) => s + q[0], 0) / cells.length;
  const mc = cells.reduce((s, q) => s + q[1], 0) / cells.length;
  let best = cells[0], bd = Infinity;
  for (const q of cells) { const d = Math.hypot(q[0] - mr, q[1] - mc); if (d < bd) { bd = d; best = q; } }
  return key(best[0], best[1]);
}

export function glyphToGroup(
  g: Glyph,
  opts: { width: number; height: number; name: string; color: string; fit?: 'grid' | 'mark'; pad?: number; intro?: IntroOptions },
): { group: MetaballGroup; endFrame: number } {
  const L = layoutGlyph(g, opts.width, opts.height, opts.pad ?? Math.min(opts.width, opts.height) * 0.16, opts.fit ?? 'mark');
  const baseR = (L.pitch * g.size) / 200;
  const cells = liveCells(g).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const intro = opts.intro ?? { kind: 'none', startFrame: 0, stagger: 0, travel: 0 };
  const origin = intro.kind === 'none' ? null : introOrigin(g);
  const op = origin ? cellCenter(L, ...parseKey(origin)) : null;
  let endFrame = intro.startFrame;

  const ids = new Map<string, string>();
  const circles: CircleLayer[] = cells.map(([r, c]) => {
    const id = uid();
    ids.set(key(r, c), id);
    const { x, y } = cellCenter(L, r, c);
    const radius = baseR * scaleOf(g, r, c);
    const lvl = origin ? levelOf(g, r, c, origin) : 0;
    const t0 = intro.startFrame + lvl * intro.stagger;
    const t1 = t0 + intro.travel;
    let layer: Pick<CircleLayer, 'posKeyframes' | 'sizeKeyframes'>;
    if (intro.kind === 'bloom' && op && lvl > 0) {
      layer = {
        posKeyframes: [{ frame: t0, x: op.x, y: op.y, easing: { ...SPRING } }, { frame: t1, x, y, easing: { ...HOLD } }],
        sizeKeyframes: [{ frame: t0, radius: radius * 0.6, easing: { ...SPRING } }, { frame: t1, radius, easing: { ...HOLD } }],
      };
      endFrame = Math.max(endFrame, t1);
    } else if (intro.kind === 'pop') {
      layer = {
        posKeyframes: [{ frame: intro.startFrame, x, y, easing: { ...HOLD } }],
        sizeKeyframes: [{ frame: t0, radius: 0, easing: { ...SPRING } }, { frame: t1, radius, easing: { ...HOLD } }],
      };
      endFrame = Math.max(endFrame, t1);
    } else {
      layer = {
        posKeyframes: [{ frame: intro.startFrame, x, y, easing: { ...HOLD } }],
        sizeKeyframes: [{ frame: intro.startFrame, radius, easing: { ...HOLD } }],
      };
    }
    return {
      id,
      name: `Slot ${r + 1}·${c + 1}`,
      ...layer,
      visible: true,
      locked: false,
      relation: { targets: [] as string[] },
    };
  });

  const byId = new Map(circles.map(c => [c.id, c]));
  for (const [a, b] of liveEdges(g)) {
    const ia = ids.get(key(a[0], a[1]))!, ib = ids.get(key(b[0], b[1]))!;
    const ca = byId.get(ia)!, cb = byId.get(ib)!;
    if (!ca.relation.targets.includes(ib)) ca.relation.targets.push(ib);
    if (!cb.relation.targets.includes(ia)) cb.relation.targets.push(ia);
  }

  return {
    group: { id: uid(), name: opts.name, color: opts.color, circles, connection: { ...DEFAULT_CONNECTION }, visible: true },
    endFrame,
  };
}

// ─── Samples & generator ───

export interface GlyphSample { id: string; name: string; cols: number; rows: number; strokes: Cell[][]; center?: string; scale?: Glyph['scale']; falloff?: number }

export const SAMPLES: GlyphSample[] = [
  { id: 'g', name: 'G', cols: 7, rows: 6, strokes: [[[1, 4], [1, 3], [2, 2], [3, 2], [4, 3], [4, 4], [3, 4], [3, 5]], [[4, 3], [3, 4]]] },
  { id: 'n', name: 'N', cols: 7, rows: 7, strokes: [[[5, 1], [4, 1], [3, 1], [2, 1], [1, 1], [2, 2], [3, 3], [4, 4], [5, 5], [4, 5], [3, 5], [2, 5], [1, 5]]] },
  { id: 's', name: 'S', cols: 7, rows: 7, strokes: [[[1, 5], [1, 4], [1, 3], [1, 2], [2, 1], [3, 2], [3, 3], [3, 4], [4, 5], [5, 4], [5, 3], [5, 2], [5, 1]]] },
  { id: 'o', name: 'O', cols: 7, rows: 7, strokes: [[[1, 2], [1, 3], [1, 4], [2, 5], [3, 5], [4, 5], [5, 4], [5, 3], [5, 2], [4, 1], [3, 1], [2, 1], [1, 2]]] },
  {
    id: 'knot', name: 'Knot', cols: 7, rows: 7,
    strokes: [[[1, 1], [1, 2], [1, 3], [1, 4], [1, 5], [2, 5], [3, 5], [4, 5], [5, 5], [5, 4], [5, 3], [5, 2], [5, 1], [4, 1], [3, 1], [2, 1], [1, 1]], [[1, 1], [2, 2], [3, 3], [4, 4], [5, 5]], [[1, 5], [2, 4], [3, 3], [4, 2], [5, 1]]],
  },
  {
    id: 'bloom', name: 'Bloom', cols: 7, rows: 7, center: '3,3', scale: 'falloff', falloff: 24,
    strokes: [[[0, 3], [1, 3], [2, 3], [3, 3], [4, 3], [5, 3], [6, 3]], [[3, 0], [3, 1], [3, 2], [3, 3], [3, 4], [3, 5], [3, 6]], [[1, 1], [2, 2], [3, 3], [4, 4], [5, 5]], [[1, 5], [2, 4], [3, 3], [4, 2], [5, 1]]],
  },
];

export function glyphFromSample(s: GlyphSample, base: Glyph): Glyph {
  const g: Glyph = { ...base, cols: s.cols, rows: s.rows, cells: new Set(), edges: new Set(), center: s.center ?? null, scale: s.scale ?? 'uniform', falloff: s.falloff ?? base.falloff };
  for (const st of s.strokes) applyRun(g, 'none', st);
  return g;
}

const DIRS: Cell[] = [[0, 1], [1, 0], [0, -1], [-1, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]];

/** A random mark that follows the symmetry; fewer, shorter strokes when symmetry multiplies them. */
export function generateGlyph(base: Glyph, sym: SymmetryId, rand: () => number = Math.random): Glyph {
  const g: Glyph = { ...base, cells: new Set(), edges: new Set(), center: null };
  const rnd = (n: number) => Math.floor(rand() * n);
  const n = symmetryOps(g, sym).length;
  const strokes = n >= 4 ? 1 + rnd(2) : n === 2 ? 2 + rnd(2) : 3 + rnd(2);
  const span = Math.max(g.rows, g.cols);
  for (let s = 0; s < strokes; s++) {
    let cur: Cell = [1 + rnd(Math.max(1, g.rows - 2)), 1 + rnd(Math.max(1, g.cols - 2))];
    if (s > 0 && g.cells.size && rand() < 0.65) { const arr = [...g.cells]; cur = parseKey(arr[rnd(arr.length)]); }
    addSlot(g, sym, cur[0], cur[1]);
    let dir = DIRS[rand() < 0.72 ? rnd(4) : 4 + rnd(4)];
    const len = 2 + rnd(Math.max(2, Math.round((span * 0.75) / Math.sqrt(n))));
    for (let i = 0; i < len; i++) {
      if (rand() < 0.28) {
        const opts = DIRS.filter(d => !(d[0] === -dir[0] && d[1] === -dir[1]));
        const weighted = opts.flatMap(d => (d[0] && d[1] ? [d] : [d, d, d]));
        dir = weighted[rnd(weighted.length)];
      }
      let nx: Cell = [cur[0] + dir[0], cur[1] + dir[1]];
      if (!inGrid(g, nx[0], nx[1])) {
        const ok = DIRS.filter(d => inGrid(g, cur[0] + d[0], cur[1] + d[1]));
        if (!ok.length) break;
        dir = ok[rnd(ok.length)];
        nx = [cur[0] + dir[0], cur[1] + dir[1]];
      }
      addSlot(g, sym, nx[0], nx[1]);
      joinSlots(g, sym, cur, nx);
      cur = nx;
    }
  }
  return g;
}
