import { signal, computed } from '@preact/signals';
import type { Project, MetaballGroup, GroupState, CircleState, Keyframe, CircleLayer } from './types';
import { DEFAULT_CONNECTION, DEFAULT_EASING, DEFAULT_RELATION, nextGroupColor, uid } from './types';
import { interpolateKeyframes } from '../engine/interpolation';
import { pushSnapshot } from './history';

// ─── Core Signals ───

export const project = signal<Project>(createDefaultProject());

export const currentFrame = signal(0);
export const isPlaying = signal(false);
export const isLooping = signal(true);

export const selectedGroupId = signal<string | null>(null);
export const selectedLayerId = signal<string | null>(null);
export const selectedKeyframeIds = signal<Set<string>>(new Set());

// Selected segment: the keyframe index whose easing controls the segment AFTER it
// e.g. selectedSegment = 0 means the segment from keyframe[0] to keyframe[1]
export const selectedSegmentIdx = signal<number | null>(null);

// Multi-selection (shift-click and box-select). Keys are compound strings
// `layerId:index` so selections can span multiple layers/groups.
export const selectedMultiKeyframes = signal<Set<string>>(new Set());
export const selectedMultiSegments = signal<Set<string>>(new Set());
export const kfKey = (layerId: string, kfIdx: number): string => `${layerId}:${kfIdx}`;
export const segKey = (layerId: string, segIdx: number): string => `${layerId}:${segIdx}`;

export function clearMultiSelection(): void {
  if (selectedMultiKeyframes.value.size) selectedMultiKeyframes.value = new Set();
  if (selectedMultiSegments.value.size) selectedMultiSegments.value = new Set();
}

export const showDebug = signal(true);
// When hovering relation toggles, show preview connections on canvas
export const relationPreviewCircleId = signal<string | null>(null);
// When hovering a specific relation toggle item, highlight that circle on canvas
export const relationHoveredTargetId = signal<string | null>(null);
export const showEasingCurves = signal(false);
export const snapToPixel = signal(true);

// Camera zoom — synced from ViewportRenderer for UI display
export const cameraZoom = signal(1);
// Command to set zoom from UI (viewport reads this)
export const zoomCommand = signal<{ zoom: number; centerOnCanvas: boolean } | null>(null);

// ─── Derived: Compute frame state for all groups ───

export const frameStates = computed<GroupState[]>(() => {
  const p = project.value;
  const frame = currentFrame.value;

  return p.groups.map(g => ({
    groupId: g.id,
    circles: g.circles.map(c => interpolateCircle(c.keyframes, frame)),
    connection: g.connection,
    visible: g.visible && g.circles.every(c => c.visible),
  }));
});

function interpolateCircle(keyframes: Keyframe[], frame: number): CircleState {
  if (keyframes.length === 0) {
    return { x: 0, y: 0, r: 50 };
  }
  return interpolateKeyframes(keyframes, frame);
}

// ─── Actions ───

export function createDefaultProject(): Project {
  // Position the two starter circles so the group's bounding box is
  // centred on the 800×600 canvas: A's left edge (x−80) and B's right
  // edge (x+55) are equidistant from x=400. Keeping a 200-unit gap
  // between centres gives x_A + x_B = 825 → 313 and 513.
  const g = createGroup('Group 1', [
    { x: 313, y: 300, r: 80 },
    { x: 513, y: 300, r: 55 },
  ]);
  return {
    name: 'Metaballer',
    fps: 30,
    duration: 90, // 3 seconds at 30fps
    groups: [g],
    viewport: { width: 800, height: 600 },
  };
}

export function createGroup(
  name: string,
  positions: { x: number; y: number; r: number }[],
): MetaballGroup {
  // Create circles first to get IDs, then wire them as a chain in
  // insertion order: i ↔ i+1 for every adjacent pair. Endpoints get
  // one connection; interior circles get two. Users can opt into a
  // full mesh via the "Select all" control in the relation editor.
  const circles = positions.map((pos, i) => ({
    id: uid(),
    name: `Item ${String.fromCharCode(65 + i)}`,
    keyframes: [{ frame: 0, x: pos.x, y: pos.y, radius: pos.r, easing: { ...DEFAULT_EASING } }],
    visible: true,
    locked: false,
    relation: { targets: [] as string[] },
  }));
  for (let i = 0; i < circles.length; i++) {
    const t: string[] = [];
    if (i > 0) t.push(circles[i - 1].id);
    if (i < circles.length - 1) t.push(circles[i + 1].id);
    circles[i].relation.targets = t;
  }
  return {
    id: uid(),
    name,
    color: nextGroupColor(),
    circles,
    connection: { ...DEFAULT_CONNECTION },
    visible: true,
  };
}

export function addGroup(): void {
  pushSnapshot();
  const p = project.value;
  const idx = p.groups.length + 1;
  const cx = p.viewport.width / 2;
  const cy = p.viewport.height / 2;
  const g = createGroup(`Group ${idx}`, [
    { x: cx - 100, y: cy + idx * 40, r: 70 },
    { x: cx + 100, y: cy + idx * 40, r: 50 },
  ]);
  project.value = { ...p, groups: [...p.groups, g] };
  selectedGroupId.value = g.id;
}

export function removeGroup(groupId: string): void {
  pushSnapshot();
  const p = project.value;
  project.value = { ...p, groups: p.groups.filter(g => g.id !== groupId) };
  if (selectedGroupId.value === groupId) {
    selectedGroupId.value = p.groups[0]?.id ?? null;
  }
}

export function addCircleToGroup(groupId: string): void {
  pushSnapshot();
  const p = project.value;
  project.value = {
    ...p,
    groups: p.groups.map(g => {
      if (g.id !== groupId) return g;
      const last = g.circles[g.circles.length - 1];
      const lastKf = last.keyframes[0];
      const letter = String.fromCharCode(65 + g.circles.length);
      const newId = uid();
      // Chain default: new circle connects only to the previously
      // added (last) circle, extending the chain by one link. Only
      // that last circle gets the new id added to its targets.
      const newCircle: CircleLayer = {
        id: newId,
        name: `Item ${letter}`,
        keyframes: [{
          frame: 0,
          x: lastKf.x + 150,
          y: lastKf.y,
          radius: lastKf.radius * 0.8,
          easing: { ...DEFAULT_EASING },
        }],
        visible: true,
        locked: false,
        relation: { targets: [last.id] },
      };
      const updatedCircles = g.circles.map((c, idx) => {
        if (idx !== g.circles.length - 1) return c;
        return { ...c, relation: { ...c.relation, targets: [...c.relation.targets, newId] } };
      });
      return { ...g, circles: [...updatedCircles, newCircle] };
    }),
  };
}

export function removeCircleFromGroup(groupId: string, circleId: string): void {
  pushSnapshot();
  const p = project.value;
  project.value = {
    ...p,
    groups: p.groups.map(g => {
      if (g.id !== groupId || g.circles.length <= 2) return g;
      const remaining = g.circles.filter(c => c.id !== circleId);
      // Remove deleted circle from other circles' targets
      return { ...g, circles: remaining.map(c => ({
        ...c,
        relation: { ...c.relation, targets: c.relation.targets.filter(t => t !== circleId) },
      })) };
    }),
  };
  if (selectedLayerId.value === circleId) {
    selectedLayerId.value = null;
  }
}

// Throttle snapshot pushing for drag operations
let lastSnapshotTime = 0;
export function setKeyframeAtCurrentFrame(
  layerId: string, props: Partial<{ x: number; y: number; radius: number }>
): void {
  const now = Date.now();
  if (now - lastSnapshotTime > 500) {
    pushSnapshot();
    lastSnapshotTime = now;
  }

  // Snap to pixel grid if enabled
  if (snapToPixel.value) {
    if (props.x !== undefined) props.x = Math.round(props.x);
    if (props.y !== undefined) props.y = Math.round(props.y);
    if (props.radius !== undefined) props.radius = Math.round(props.radius);
  }

  const p = project.value;
  const frame = currentFrame.value;

  const groups = p.groups.map(g => {
    const updateLayer = (layer: CircleLayer) => {
      if (layer.id !== layerId) return layer;

      const kfs = [...layer.keyframes];
      const existingIdx = kfs.findIndex(k => k.frame === frame);

      if (existingIdx >= 0) {
        kfs[existingIdx] = { ...kfs[existingIdx], ...props };
      } else {
        const current = interpolateKeyframes(kfs, frame);
        kfs.push({
          frame,
          x: props.x ?? current.x,
          y: props.y ?? current.y,
          radius: props.radius ?? current.r,
          easing: { ...DEFAULT_EASING },
        });
        kfs.sort((a, b) => a.frame - b.frame);
      }
      return { ...layer, keyframes: kfs };
    };

    return { ...g, circles: g.circles.map(c => updateLayer(c)) };
  });

  project.value = { ...p, groups };
}

/** Stamp current interpolated values as a keyframe for the selected layer (or all layers in selected group) */
export function addKeyframeAtCurrentFrame(): void {
  const p = project.value;
  const frame = currentFrame.value;
  const groupId = selectedGroupId.value;
  if (!groupId) return;

  pushSnapshot();

  const groups = p.groups.map(g => {
    if (g.id !== groupId) return g;
    const layerId = selectedLayerId.value;

    const circles = g.circles.map(layer => {
      if (layerId && layer.id !== layerId) return layer;
      const kfs = [...layer.keyframes];
      const alreadyExists = kfs.some(k => k.frame === frame);
      if (alreadyExists) return layer;
      const current = interpolateKeyframes(kfs, frame);
      const snapped = snapToPixel.value;
      kfs.push({
        frame,
        x: snapped ? Math.round(current.x) : current.x,
        y: snapped ? Math.round(current.y) : current.y,
        radius: snapped ? Math.round(current.r) : current.r,
        easing: { ...DEFAULT_EASING },
      });
      kfs.sort((a, b) => a.frame - b.frame);
      return { ...layer, keyframes: kfs };
    });

    return { ...g, circles };
  });

  project.value = { ...p, groups };
}

export function updateConnectionParams(
  groupId: string,
  params: Partial<typeof DEFAULT_CONNECTION>
): void {
  pushSnapshot();
  const p = project.value;
  project.value = {
    ...p,
    groups: p.groups.map(g =>
      g.id === groupId ? { ...g, connection: { ...g.connection, ...params } } : g
    ),
  };
}

export function setDuration(frames: number): void {
  project.value = { ...project.value, duration: Math.max(1, frames) };
}

// ─── Keyboard Nudging (arrow keys on canvas) ───

/** Swap the start and end keyframes of the selected segment — same frame
 *  positions and easing, but x/y/radius swapped. Effectively reverses the
 *  animation direction across that segment. */
export function flipSelectedSegment(): boolean {
  const segIdx = selectedSegmentIdx.value;
  const layerId = selectedLayerId.value;
  if (segIdx === null || !layerId) return false;

  const p = project.value;
  let groupId: string | undefined;
  let layer: CircleLayer | undefined;
  for (const g of p.groups) {
    const found = g.circles.find(c => c.id === layerId);
    if (found) { layer = found; groupId = g.id; break; }
  }
  if (!layer || !groupId) return false;

  const a = layer.keyframes[segIdx];
  const b = layer.keyframes[segIdx + 1];
  if (!a || !b) return false;

  pushSnapshot();

  project.value = {
    ...p,
    groups: p.groups.map(g => {
      if (g.id !== groupId) return g;
      return {
        ...g,
        circles: g.circles.map(l => {
          if (l.id !== layerId) return l;
          const kfs = l.keyframes.map((k, i) => {
            if (i === segIdx) return { ...k, x: b.x, y: b.y, radius: b.radius };
            if (i === segIdx + 1) return { ...k, x: a.x, y: a.y, radius: a.radius };
            return k;
          });
          return { ...l, keyframes: kfs };
        }),
      };
    }),
  };
  return true;
}

/** Shift the selected circle's position by (dx, dy) world units. Uses the
 *  interpolated state at currentFrame as the baseline, then writes through
 *  setKeyframeAtCurrentFrame so a keyframe is created/updated exactly as if
 *  the user had dragged the circle with the mouse. Returns true if applied. */
export function nudgeSelectedCircle(dx: number, dy: number): boolean {
  const layerId = selectedLayerId.value;
  if (!layerId) return false;

  let layer: CircleLayer | undefined;
  for (const g of project.value.groups) {
    const found = g.circles.find(c => c.id === layerId);
    if (found) { layer = found; break; }
  }
  if (!layer) return false;

  const current = interpolateKeyframes(layer.keyframes, currentFrame.value);
  setKeyframeAtCurrentFrame(layerId, {
    x: current.x + dx,
    y: current.y + dy,
  });
  return true;
}
