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

// ─── Layers & Groups ───

export type RelationMode = 'all' | 'single' | 'multi';

export interface CircleRelation {
  mode: RelationMode;
  targets: string[]; // circle IDs — used by 'single' (1 id) and 'multi' (many ids), ignored by 'all'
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
}

export interface MetaballGroup {
  id: string;
  name: string;
  color: string;
  circles: CircleLayer[];
  connection: ConnectionParams;
  visible: boolean;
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
    if (rel.mode === 'all') {
      // Connect with every other circle
      for (let j = 0; j < circles.length; j++) {
        if (j !== i) addPair(i, j);
      }
    } else {
      // 'single' or 'multi' — connect with specified targets
      for (const targetId of rel.targets) {
        const j = circles.findIndex(c => c.id === targetId);
        if (j >= 0 && j !== i) addPair(i, j);
      }
    }
  }

  return pairs;
}

// ─── Defaults ───

export const DEFAULT_CONNECTION: ConnectionParams = {
  vFactor: 0.9,
  handleSize: 2,
  lineThickRatio: 1.1,
  breakZoneFactor: 0.8,
  breakReach: 1,
  breakEasePow: 5,
  breakEasing: { type: 'custom', bezier: [0.05, 0.5, 0, 1] },
  mode: 'chain',
};

export const DEFAULT_EASING: EasingConfig = { type: 'ease-in-out' };

export const DEFAULT_RELATION: CircleRelation = { mode: 'all', targets: [] };

const GROUP_COLORS = [
  '#e8e4de', '#4ecdc4', '#ff6b35', '#ffe66d',
  '#c792ea', '#82aaff', '#c3e88d', '#89ddff',
];

let colorIdx = 0;
export function nextGroupColor(): string {
  return GROUP_COLORS[colorIdx++ % GROUP_COLORS.length];
}

let idCounter = 0;
export function uid(): string {
  return `${Date.now().toString(36)}-${(idCounter++).toString(36)}`;
}
