// ─── Easing ───

export type EasingType = 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out' | 'spring' | 'custom';

export interface EasingConfig {
  type: EasingType;
  bezier?: [number, number, number, number]; // [x1, y1, x2, y2] for custom
  spring?: { stiffness: number; damping: number; mass: number; velocity: number };
}

// ─── Keyframes ───

export interface Keyframe {
  frame: number;
  x: number;
  y: number;
  radius: number;
  easing: EasingConfig; // easing OUT of this keyframe (toward next)
}

/** Per-bridge progress keyframe. Bridges connect a pair of circles inside
 *  a group; their 0–1 progress is independently animatable so a connection
 *  can fade in/out on its own timeline without affecting other bridges. */
export interface BridgeKeyframe {
  frame: number;
  value: number; // 0 = no bridge, 1 = full
  easing: EasingConfig;
}

// ─── Layers & Groups ───

export interface CircleRelation {
  targets: string[]; // circle IDs this circle connects to
}

export interface CircleLayer {
  id: string;
  name: string;
  keyframes: Keyframe[];
  visible: boolean;
  locked: boolean;
  relation: CircleRelation;
}

export type ConnectionMode = 'chain' | 'all';

export interface ConnectionParams {
  vFactor: number;
  handleSize: number;
  lineThickRatio: number;
  breakZoneFactor: number;
  breakReach: number;
  breakEasePow: number; // legacy — kept for backwards compat
  breakEasing: EasingConfig; // easing curve for the break transition
  mode: ConnectionMode;
  /** Exponent on the chord-ratio scale applied to handles when two
   *  neighbouring bridges on a shared circle are merged.
   *    0 → no scaling (handles keep original length)
   *    1 → linear (scale by chord ratio — default, physically consistent)
   *   >1 → amplified (shrink/stretch handles faster than chord changes) */
  mergeScale: number;
  /** Extra angular tolerance (radians) for triggering a tangent merge.
   *  0 → merge only when neighbouring tangents geometrically overlap.
   *  >0 → also merge when the arc between adjacent facing tangents is
   *       smaller than this value, fixing the "thin bridges leave a
   *       narrow crease" case. */
  mergeGap: number;
  /** Max fraction of sibling-tangent distance the near handle is allowed
   *  to span after merging (prevents a bridge from self-intersecting).
   *  0.5 = balanced default. */
  mergeSibClamp: number;
  /** Easing curve applied to the sib-clamp ramp as adjacent tangents
   *  come into the merge transition band. Lets the user shape how
   *  abruptly the clamp engages — linear fades feel rubbery on fast
   *  motion; an ease-in curve holds the bridge open longer before
   *  pulling the handle in. */
  mergeSibClampEasing: EasingConfig;
  /** Hole-fill threshold: fill the enclosed triangular hole between three
   *  mutually connected circles only when the centroid lies within this
   *  fraction of each circle's radius outside its edge. 0 = centroid
   *  must be on/inside every circle; higher = allows filling bigger
   *  holes. */
  holeFillThreshold: number;
  /** Blend weight between a constant base-spread and a proximity-driven
   *  spread when computing how far the bridge tangents wrap around each
   *  neighbour circle. 0 = constant spread regardless of distance (bridge
   *  keeps its width as circles separate); 1 = spread fully tracks
   *  proximity (bridge thins out fast as circles drift apart). The
   *  hardcoded value used to be 0.7. */
  proximityWeight: number;
  /** Exponent applied to the proximity term before the weight blend. 1 =
   *  linear (default). >1 makes the bridge collapse faster as circles
   *  separate (full width holds briefly, then drops sharply). <1 keeps
   *  the bridge near full width across most of the range and only thins
   *  near maximum reach. Pairs with `proximityWeight` for finer tuning of
   *  how a neighbour's distance shapes the connector. */
  proximityCurve: number;
}

export interface MetaballGroup {
  id: string;
  name: string;
  color: string;
  circles: CircleLayer[];
  connection: ConnectionParams;
  visible: boolean;
  /** 0–1 scalar that fades the connection between circles. 0 = bare
   *  circles, no bridges or stubs; 1 = full connection (current default).
   *  Acts as the *default* — when a pair has its own `bridges[pair]`
   *  keyframes, those override this value for that pair only. */
  connectionProgress?: number;
  /** Per-pair bridge timelines. Keyed by `bridgePairKey(idA, idB)` so the
   *  pair (A,B) and (B,A) share a single timeline. Empty / missing entries
   *  fall back to the group-level `connectionProgress`. */
  bridges?: Record<string, BridgeKeyframe[]>;
}

/** Stable key for a circle pair regardless of order. */
export function bridgePairKey(idA: string, idB: string): string {
  return idA < idB ? `${idA}__${idB}` : `${idB}__${idA}`;
}

// ─── Project ───

export interface Project {
  name: string;
  fps: number;
  duration: number; // total frames
  groups: MetaballGroup[];
  viewport: { width: number; height: number };
}

// ─── Interpolated state (computed per frame) ───

export interface CircleState {
  x: number;
  y: number;
  r: number;
}

export interface GroupState {
  groupId: string;
  circles: CircleState[];
  connection: ConnectionParams;
  visible: boolean;
}

// ─── Utilities ───

/** Legacy: group-level connection mode pairs */
export function getCirclePairs(count: number, mode: ConnectionMode): [number, number][] {
  const pairs: [number, number][] = [];
  if (mode === 'chain') {
    for (let i = 0; i < count - 1; i++) pairs.push([i, i + 1]);
  } else {
    for (let i = 0; i < count; i++)
      for (let j = i + 1; j < count; j++) pairs.push([i, j]);
  }
  return pairs;
}

/** Per-circle relation-based pairs — deduplicates bidirectional links */
export function getCirclePairsFromRelations(circles: CircleLayer[]): [number, number][] {
  const pairSet = new Set<string>();
  const pairs: [number, number][] = [];

  const addPair = (i: number, j: number) => {
    const key = i < j ? `${i}-${j}` : `${j}-${i}`;
    if (!pairSet.has(key)) {
      pairSet.add(key);
      pairs.push(i < j ? [i, j] : [j, i]);
    }
  };

  for (let i = 0; i < circles.length; i++) {
    const rel = circles[i].relation;
    for (const targetId of rel.targets) {
      const j = circles.findIndex(c => c.id === targetId);
      if (j >= 0 && j !== i) addPair(i, j);
    }
  }

  return pairs;
}

// ─── Defaults ───

export const DEFAULT_CONNECTION: ConnectionParams = {
  vFactor: 0.8,
  handleSize: 2,
  lineThickRatio: 0.9,
  breakZoneFactor: 0.8,
  breakReach: 1,
  breakEasePow: 5,
  breakEasing: { type: 'custom', bezier: [0.05, 0.5, 0, 1] },
  mode: 'chain',
  mergeScale: 0.8,
  mergeGap: 0.5,
  mergeSibClamp: 0.4,
  mergeSibClampEasing: { type: 'custom', bezier: [0.4, 0, 0.6, 1] },
  holeFillThreshold: 0.85,
  proximityWeight: 0.7,
  proximityCurve: 0.8,
};

export const DEFAULT_EASING: EasingConfig = { type: 'ease-in-out' };

export const DEFAULT_RELATION: CircleRelation = { targets: [] };

const GROUP_COLORS = [
  '#e8e4de', '#4ecdc4', '#ff6b35', '#ffe66d',
  '#c792ea', '#82aaff', '#c3e88d', '#89ddff', '#e2eb35',
];

let colorIdx = 0;
export function nextGroupColor(): string {
  return GROUP_COLORS[colorIdx++ % GROUP_COLORS.length];
}

let idCounter = 0;
export function uid(): string {
  return `${Date.now().toString(36)}-${(idCounter++).toString(36)}`;
}
