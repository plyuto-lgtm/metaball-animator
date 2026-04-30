import { signal, computed } from '@preact/signals';
import type { Project, MetaballGroup, GroupState, CircleState, Keyframe, CircleLayer, EasingConfig, GenerativeMeta } from './types';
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

/** Multi-layer selection — circle IDs picked up via shift+click in the
 *  layer sidebar or on the canvas. Can span multiple groups. Powers the
 *  alignment controls: 1 target → align to canvas; 2+ targets → align
 *  within the selection bounds. */
export const selectedMultiLayers = signal<Set<string>>(new Set());

/** Effective multi-layer selection = explicit multi-layer set UNION any
 *  layer whose every keyframe is in the timeline's multi-keyframe set.
 *  Selecting every keyframe of a layer on the timeline should "elevate"
 *  that layer to a full selection, so 2+ such layers light up as a
 *  cross-layer multi-selection (useful for alignment).
 *
 *  Consumers (sidebar row styling, viewport rings, alignment buttons,
 *  right-side panel) all read this computed — the underlying signal
 *  stays clean and the derivation is purely read-only. */
export const effectiveMultiLayers = computed<Set<string>>(() => {
  const direct = selectedMultiLayers.value;
  const kfs = selectedMultiKeyframes.value;
  if (kfs.size === 0) return direct;

  // Group selected-kf indices by layerId.
  const byLayer = new Map<string, Set<number>>();
  for (const key of kfs) {
    const [lid, idxStr] = key.split(':');
    let s = byLayer.get(lid);
    if (!s) { s = new Set(); byLayer.set(lid, s); }
    s.add(parseInt(idxStr, 10));
  }

  const out = new Set(direct);
  const p = project.value;
  for (const g of p.groups) {
    for (const l of g.circles) {
      const s = byLayer.get(l.id);
      if (!s || s.size === 0) continue;
      // Any selected keyframe on the layer promotes it to multi-selected.
      // The alignment rail / per-kf alignment use this to know which
      // layers' keyframes should participate.
      out.add(l.id);
    }
  }
  return out;
});

export function clearMultiSelection(): void {
  if (selectedMultiKeyframes.value.size) selectedMultiKeyframes.value = new Set();
  if (selectedMultiSegments.value.size) selectedMultiSegments.value = new Set();
  if (selectedMultiLayers.value.size) selectedMultiLayers.value = new Set();
}

/** Toggle a layer in the multi-layer set. Also updates the single-layer
 *  selection to this layer so the editor panel follows the latest click.
 *
 *  Seeding: on the very first shift+click (multi-set empty), the
 *  currently-selected primary is added alongside the clicked layer so the
 *  user gets a proper 2-item selection — otherwise the first shift+click
 *  would silently "replace" the primary with the new layer, which reads
 *  as "nothing happened, I need to click twice". */
export function toggleMultiLayer(groupId: string, layerId: string): void {
  const multi = new Set(selectedMultiLayers.value);
  const primary = selectedLayerId.value;

  if (multi.size === 0 && primary && primary !== layerId) {
    multi.add(primary);
  }

  if (multi.has(layerId)) {
    multi.delete(layerId);
  } else {
    multi.add(layerId);
  }

  selectedMultiLayers.value = multi;
  selectedGroupId.value = groupId;
  selectedLayerId.value = layerId;
}

export const showDebug = signal(true);
// When hovering relation toggles, show preview connections on canvas
export const relationPreviewCircleId = signal<string | null>(null);
// When hovering a specific relation toggle item, highlight that circle on canvas
export const relationHoveredTargetId = signal<string | null>(null);
export const showEasingCurves = signal(false);
export const snapToPixel = signal(true);
/** When on, the viewport clips metaball rendering to the project canvas
 *  rect — a "preview-export" mode so anything outside the canvas is
 *  hidden on-screen the same way it would be in the final output. */
export const clipToCanvas = signal(true);

/** Arrow-key nudge steps (world pixels). `nudgeStep` is the plain arrow
 *  distance; `nudgeStepShift` kicks in when Shift is held. Exposed as
 *  signals so the Settings dropdown can rewire them live without
 *  threading props through App.tsx. */
export const nudgeStep = signal(1);
export const nudgeStepShift = signal(10);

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
  // Starter scene baked from the user's saved Metaballer.metaball.json:
  // five circles spawn from the canvas centre and fan outward (B↓, C←,
  // D→, E↑) on a staggered 5-frame cascade with a soft spring entrance,
  // then ease into their final positions by frame 70–85. Circle A is
  // the hub and stays put — the bridges from the others stretch through
  // it as they radiate. createGroup wires the relations as a simple
  // chain (A-B, B-C, C-D, D-E); switch to a hub topology in the
  // relation editor if you want every outer ball to bridge to A
  // directly. The original .metaball.json export format does not carry
  // relation links, so we can't auto-pick.
  const g = createGroup('Group 1', [
    { x: 400, y: 300, r: 80 },
    { x: 400, y: 300, r: 56 },
    { x: 400, y: 300, r: 56 },
    { x: 400, y: 300, r: 56 },
    { x: 400, y: 300, r: 56 },
  ]);

  const easeIO = (): EasingConfig => ({ type: 'ease-in-out' });
  const spring = (): EasingConfig => ({
    type: 'spring',
    spring: { stiffness: 100, damping: 12, mass: 1, velocity: 0 },
  });
  // Smooth in/out bezier used for the snap-back segment so each outer
  // ball decelerates into the canvas centre and the loop reads cleanly.
  const inOut = (): EasingConfig => ({
    type: 'custom',
    bezier: [0.6, 0, 0.4, 1],
  });

  // Item A — hub, immobile.
  g.circles[0].keyframes = [
    { frame: 0, x: 400, y: 300, radius: 80, easing: easeIO() },
  ];
  // Item B — drops down then returns. Spring-in, ease into hold, snap
  // back through the bezier on the return segment.
  g.circles[1].keyframes = [
    { frame: 0,  x: 400, y: 300, radius: 56, easing: spring() },
    { frame: 60, x: 400, y: 470, radius: 56, easing: easeIO() },
    { frame: 75, x: 400, y: 470, radius: 56, easing: inOut() },
    { frame: 90, x: 400, y: 300, radius: 56, easing: easeIO() },
  ];
  // Item C — slides left then returns.
  g.circles[2].keyframes = [
    { frame: 5,  x: 400, y: 300, radius: 56, easing: spring() },
    { frame: 65, x: 230, y: 300, radius: 56, easing: easeIO() },
    { frame: 75, x: 230, y: 300, radius: 56, easing: inOut() },
    { frame: 90, x: 400, y: 300, radius: 56, easing: easeIO() },
  ];
  // Item D — slides right then returns.
  g.circles[3].keyframes = [
    { frame: 10, x: 400, y: 300, radius: 56, easing: spring() },
    { frame: 70, x: 570, y: 300, radius: 56, easing: easeIO() },
    { frame: 75, x: 570, y: 300, radius: 56, easing: inOut() },
    { frame: 90, x: 400, y: 300, radius: 56, easing: easeIO() },
  ];
  // Item E — rises up then returns. Tightest cascade: no separate hold
  // beat, the apex bezier directly chains into the snap-back ease.
  g.circles[4].keyframes = [
    { frame: 15, x: 400, y: 300, radius: 56, easing: spring() },
    { frame: 75, x: 400, y: 130, radius: 56, easing: inOut() },
    { frame: 90, x: 400, y: 300, radius: 56, easing: easeIO() },
  ];

  // Hub-and-spoke topology: A connects to each outer ball; each outer
  // ball connects only back to A. Overrides the chain wiring that
  // createGroup defaults to.
  const [aId, bId, cId, dId, eId] = g.circles.map(c => c.id);
  g.circles[0].relation.targets = [bId, cId, dId, eId];
  g.circles[1].relation.targets = [aId];
  g.circles[2].relation.targets = [aId];
  g.circles[3].relation.targets = [aId];
  g.circles[4].relation.targets = [aId];

  // Brand colour for the starter group.
  g.color = '#FFCFA6';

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

/** Update the project's display name. Empty/whitespace is rejected so
 *  the title bar, export filenames, and JSON metadata never fall back to
 *  a silent blank. */
export function setProjectName(name: string): void {
  const trimmed = name.trim();
  if (!trimmed || trimmed === project.value.name) return;
  pushSnapshot();
  project.value = { ...project.value, name: trimmed };
}

/** Switch the project to a new frame rate.
 *
 *  Animation time (seconds) is preserved — duration and every keyframe's
 *  frame index are rescaled by `newFps / oldFps`. So a 3-second animation
 *  at 30fps (90 frames) becomes the same 3 seconds at 60fps (180 frames),
 *  with keyframes landing at the same real-world moments.
 *
 *  Keyframe indices are rounded to the nearest integer on the new
 *  timeline, then de-duplicated (keeping the first) so two keyframes that
 *  collide after rounding don't break interpolation. The current playhead
 *  is rescaled the same way.
 */
export function setProjectFps(newFps: number): void {
  const p = project.value;
  const oldFps = p.fps;
  if (!newFps || newFps === oldFps || newFps <= 0) return;
  pushSnapshot();

  const ratio = newFps / oldFps;
  const scale = (f: number) => Math.round(f * ratio);

  project.value = {
    ...p,
    fps: newFps,
    duration: Math.max(1, scale(p.duration)),
    groups: p.groups.map(g => ({
      ...g,
      circles: g.circles.map(l => {
        // Rescale + dedupe by frame. Sort first so "keep first" keeps the
        // earliest keyframe on each collided index, which matches the
        // original ordering after rescale.
        const rescaled = l.keyframes
          .map(k => ({ ...k, frame: scale(k.frame) }))
          .sort((a, b) => a.frame - b.frame);
        const seen = new Set<number>();
        const kept = [];
        for (const k of rescaled) {
          if (seen.has(k.frame)) continue;
          seen.add(k.frame);
          kept.push(k);
        }
        return { ...l, keyframes: kept };
      }),
    })),
  };

  currentFrame.value = Math.max(0, Math.min(project.value.duration - 1, scale(currentFrame.value)));
}

// ─── Generative groups ───

/** Compute the slot grid for a generative group. Layout strategy:
 *   • A "base count" along the shorter canvas axis sets slot size:
 *     density 1 → 4 slots, density 2 → 5, density 3 → 6, …
 *   • Cols/rows are then derived by tiling the canvas with that slot
 *     size, rounded so slots fit without overflow.
 *   • Origin centers the tiled grid in the canvas: any leftover from the
 *     non-integer fit becomes equal margin on both sides. */
export function computeGenerativeGrid(
  viewport: { width: number; height: number },
  density: number,
): GenerativeMeta {
  const d = Math.max(1, Math.round(density));
  const baseCount = 3 + d; // 1 → 4, 2 → 5, 3 → 6, …
  const slotSize = Math.min(viewport.width, viewport.height) / baseCount;
  const cols = Math.max(1, Math.floor(viewport.width / slotSize));
  const rows = Math.max(1, Math.floor(viewport.height / slotSize));
  const originX = (viewport.width - cols * slotSize) / 2 + slotSize / 2;
  const originY = (viewport.height - rows * slotSize) / 2 + slotSize / 2;
  return { density: d, cols, rows, slotSize, originX, originY };
}

/** Center of slot (col, row) in canvas coordinates. */
export function generativeSlotCenter(g: GenerativeMeta, col: number, row: number) {
  return { x: g.originX + col * g.slotSize, y: g.originY + row * g.slotSize };
}

/** Nearest slot indices for a world (x, y), clamped to the grid bounds. */
export function generativeNearestSlot(g: GenerativeMeta, x: number, y: number): { col: number; row: number } {
  const col = Math.max(0, Math.min(g.cols - 1, Math.round((x - g.originX) / g.slotSize)));
  const row = Math.max(0, Math.min(g.rows - 1, Math.round((y - g.originY) / g.slotSize)));
  return { col, row };
}

/** Build the full set of grid circles for a generative meta. Each cell
 *  becomes a circle with a single keyframe at frame 0, all sharing the
 *  same radius. Relations wire each circle to its 4 axis-aligned
 *  neighbours so connection rendering only spans grid edges. */
/** `radiusFactor` is the fraction of `slotSize` used as each circle's
 *  radius. ~0.5 sits flush against neighbours; <0.5 leaves visible gaps;
 *  >0.5 overlaps and creates the connected-sheet look. */
function buildGenerativeCircles(g: GenerativeMeta, radiusFactor: number = 0.6): CircleLayer[] {
  const radius = g.slotSize * radiusFactor;
  const circles: CircleLayer[] = [];
  for (let r = 0; r < g.rows; r++) {
    for (let c = 0; c < g.cols; c++) {
      const center = generativeSlotCenter(g, c, r);
      circles.push({
        id: uid(),
        name: `Cell ${r}-${c}`,
        keyframes: [{
          frame: 0,
          x: center.x,
          y: center.y,
          radius,
          easing: { ...DEFAULT_EASING },
        }],
        visible: true,
        locked: false,
        relation: { targets: [] },
      });
    }
  }
  // 4-neighbour relations (left/right/up/down) — keeps bridges aligned to
  // grid edges, no diagonal cross-connects which would feel busy at scale.
  const idAt = (r: number, c: number): string | undefined =>
    (r >= 0 && r < g.rows && c >= 0 && c < g.cols) ? circles[r * g.cols + c].id : undefined;
  for (let r = 0; r < g.rows; r++) {
    for (let c = 0; c < g.cols; c++) {
      const targets: string[] = [];
      const l = idAt(r, c - 1); if (l) targets.push(l);
      const right = idAt(r, c + 1); if (right) targets.push(right);
      const up = idAt(r - 1, c); if (up) targets.push(up);
      const down = idAt(r + 1, c); if (down) targets.push(down);
      circles[r * g.cols + c].relation.targets = targets;
    }
  }
  return circles;
}

/** Set every circle's every keyframe radius to `px` for the given group.
 *  Used by the "Master Size" control on generative groups: a single number
 *  that drives the uniform circle size, since all cells share radius by
 *  contract. Position/easing keyframes are untouched, so any x/y animation
 *  survives a size edit. */
export function setGroupMasterSize(groupId: string, px: number): void {
  const r = Math.max(1, px);
  const p = project.value;
  const target = p.groups.find(g => g.id === groupId);
  if (!target) return;
  pushSnapshot();
  project.value = {
    ...p,
    groups: p.groups.map(g => g.id !== groupId ? g : ({
      ...g,
      circles: g.circles.map(c => ({
        ...c,
        keyframes: c.keyframes.map(k => ({ ...k, radius: r })),
      })),
    })),
  };
}

/** Read the current master size for a group: returns the radius of the
 *  first keyframe of the first circle, or null if the group is empty.
 *  Generative groups guarantee a uniform radius across cells; this is the
 *  shared value. */
export function getGroupMasterSize(groupId: string): number | null {
  const g = project.value.groups.find(g => g.id === groupId);
  return g?.circles[0]?.keyframes[0]?.radius ?? null;
}

export function addGenerativeGroup(density: number = 1, radiusFactor: number = 0.6): void {
  pushSnapshot();
  const p = project.value;
  const meta = computeGenerativeGrid(p.viewport, density);
  const circles = buildGenerativeCircles(meta, radiusFactor);
  const idx = p.groups.length + 1;
  const g: MetaballGroup = {
    id: uid(),
    name: `Generative ${idx}`,
    color: nextGroupColor(),
    circles,
    connection: { ...DEFAULT_CONNECTION },
    visible: true,
    generative: meta,
  };
  project.value = { ...p, groups: [...p.groups, g] };
  selectedGroupId.value = g.id;
}

/** Bump a generative group's density. The grid is fully rebuilt — keyframe
 *  history for the old circles is dropped, since "regenerate the grid" is
 *  the explicit intent here. Callers that want to preserve animations
 *  should clone the group first. */
export function setGenerativeDensity(groupId: string, density: number): void {
  const d = Math.max(1, Math.round(density));
  const p = project.value;
  const target = p.groups.find(g => g.id === groupId);
  if (!target?.generative || target.generative.density === d) return;
  pushSnapshot();
  const meta = computeGenerativeGrid(p.viewport, d);
  const circles = buildGenerativeCircles(meta);
  project.value = {
    ...p,
    groups: p.groups.map(g => g.id === groupId ? { ...g, generative: meta, circles } : g),
  };
  // The selected layer is now stale — clear so the editor doesn't reference
  // a circle that no longer exists.
  if (selectedGroupId.value === groupId) selectedLayerId.value = null;
}

/** Re-add a circle into the first empty slot of a generative group. Empty
 *  is defined as "no existing circle's first-keyframe x/y matches the slot
 *  center" — robust to drag-snapped positions since drags always land on
 *  slot centers. Returns the new circle's id, or null if every slot is
 *  occupied. */
export function addCircleToGenerativeGroup(groupId: string): string | null {
  const p = project.value;
  const target = p.groups.find(g => g.id === groupId);
  if (!target?.generative) return null;
  const meta = target.generative;
  const tol = 0.5;
  const occupied = new Set<string>();
  for (const c of target.circles) {
    const k = c.keyframes[0];
    if (!k) continue;
    const slot = generativeNearestSlot(meta, k.x, k.y);
    const ctr = generativeSlotCenter(meta, slot.col, slot.row);
    if (Math.abs(k.x - ctr.x) < tol && Math.abs(k.y - ctr.y) < tol) {
      occupied.add(`${slot.col},${slot.row}`);
    }
  }
  for (let r = 0; r < meta.rows; r++) {
    for (let c = 0; c < meta.cols; c++) {
      if (occupied.has(`${c},${r}`)) continue;
      pushSnapshot();
      const center = generativeSlotCenter(meta, c, r);
      const id = uid();
      const newCircle: CircleLayer = {
        id,
        name: `Cell ${r}-${c}`,
        keyframes: [{
          frame: 0,
          x: center.x,
          y: center.y,
          radius: meta.slotSize * 0.6,
          easing: { ...DEFAULT_EASING },
        }],
        visible: true,
        locked: false,
        relation: { targets: [] },
      };
      // Wire neighbours both ways so existing circles also pick up the
      // bridge to the new cell.
      const findId = (rr: number, cc: number): string | undefined => {
        for (const cir of target.circles) {
          const k = cir.keyframes[0];
          if (!k) continue;
          const ctr = generativeSlotCenter(meta, cc, rr);
          if (Math.abs(k.x - ctr.x) < tol && Math.abs(k.y - ctr.y) < tol) return cir.id;
        }
        return undefined;
      };
      const neighbours = [
        findId(r, c - 1), findId(r, c + 1), findId(r - 1, c), findId(r + 1, c),
      ].filter((x): x is string => !!x);
      newCircle.relation.targets = neighbours;
      const updatedCircles = [
        ...target.circles.map(cir => neighbours.includes(cir.id)
          ? { ...cir, relation: { ...cir.relation, targets: [...cir.relation.targets, id] } }
          : cir),
        newCircle,
      ];
      project.value = {
        ...p,
        groups: p.groups.map(g => g.id === groupId ? { ...g, circles: updatedCircles } : g),
      };
      return id;
    }
  }
  return null;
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

/** Batched: write {x, y} for multiple layers at the current frame in a
 *  single project update. Same semantics as setKeyframeAtCurrentFrame
 *  (create-or-update the frame's keyframe, respect snapToPixel, share the
 *  500ms snapshot throttle) but avoids N project state mutations during a
 *  multi-drag. */
export function setKeyframesAtCurrentFrameBatch(
  updates: Map<string, { x: number; y: number }>,
): void {
  if (updates.size === 0) return;

  const now = Date.now();
  if (now - lastSnapshotTime > 500) {
    pushSnapshot();
    lastSnapshotTime = now;
  }

  const snapped = snapToPixel.value;
  const p = project.value;
  const frame = currentFrame.value;

  project.value = {
    ...p,
    groups: p.groups.map(g => ({
      ...g,
      circles: g.circles.map(l => {
        const u = updates.get(l.id);
        if (!u) return l;
        const nx = snapped ? Math.round(u.x) : u.x;
        const ny = snapped ? Math.round(u.y) : u.y;
        const kfs = [...l.keyframes];
        const i = kfs.findIndex(k => k.frame === frame);
        if (i >= 0) {
          kfs[i] = { ...kfs[i], x: nx, y: ny };
        } else {
          const cur = interpolateKeyframes(l.keyframes, frame);
          kfs.push({ frame, x: nx, y: ny, radius: cur.r, easing: { ...DEFAULT_EASING } });
          kfs.sort((a, b) => a.frame - b.frame);
        }
        return { ...l, keyframes: kfs };
      }),
    })),
  };
}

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

// ─── Stagger ───

/** Effective keyframe selection = explicit kf-multi-set UNION the boundary
 *  keyframes of each segment in the segment-multi-set. Selecting a segment
 *  carries an implicit "both ends are selected" meaning, so consumers that
 *  reason about kfs (stagger, future kf-batch ops) read this rather than
 *  the raw kf set. */
export const effectiveMultiKeyframes = computed<Set<string>>(() => {
  const out = new Set(selectedMultiKeyframes.value);
  const segs = selectedMultiSegments.value;
  if (segs.size === 0) return out;
  for (const key of segs) {
    const [lid, idxStr] = key.split(':');
    const segIdx = parseInt(idxStr, 10);
    out.add(kfKey(lid, segIdx));
    out.add(kfKey(lid, segIdx + 1));
  }
  return out;
});

/** True when the effective kf selection has 2+ anchors — the minimum
 *  needed to redistribute by a gap. Reads `effectiveMultiKeyframes` so a
 *  single segment selection (which implies 2 boundary kfs) already
 *  qualifies. */
export const canStagger = computed<boolean>(() => {
  return effectiveMultiKeyframes.value.size >= 2;
});

/** Re-space the currently selected keyframes so they sit at
 *  `anchor + i * gap`, where `anchor` is the frame of the earliest
 *  selected kf and `i` is the order index after sorting by current frame
 *  (with layer order as a tie-breaker — important when multiple items
 *  share the same starting frame, the typical "stage from this moment"
 *  use case). Segments are intentionally ignored: this acts only on
 *  keyframe selection.
 *
 *  Corner cases handled:
 *   • Clamps target frames to [0, duration]; collisions on the same layer
 *     (a moved kf landing on an unmoved kf's frame) resolve with the moved
 *     kf winning, since the user's intent is the new layout.
 *   • Snapshots history once so the whole stagger is a single undo step.
 *   • Clears multi-selection — the underlying kf indices may shift after
 *     resorting, so showing stale highlights would be misleading. */
export function staggerSelectedKeyframes(gap: number): boolean {
  if (!Number.isFinite(gap)) return false;
  const p = project.value;

  type Target = { layerId: string; kfIdx: number };
  const targets: Target[] = [];
  for (const key of effectiveMultiKeyframes.value) {
    const [lid, idxStr] = key.split(':');
    targets.push({ layerId: lid, kfIdx: parseInt(idxStr, 10) });
  }
  if (targets.length < 2) return false;

  const layerOrder = new Map<string, number>();
  const layerById = new Map<string, CircleLayer>();
  let order = 0;
  for (const g of p.groups) for (const c of g.circles) {
    layerOrder.set(c.id, order++);
    layerById.set(c.id, c);
  }

  type Resolved = Target & { frame: number; layerOrder: number };
  const resolved: Resolved[] = [];
  for (const t of targets) {
    const layer = layerById.get(t.layerId);
    if (!layer) continue;
    const kf = layer.keyframes[t.kfIdx];
    if (!kf) continue;
    resolved.push({ ...t, frame: kf.frame, layerOrder: layerOrder.get(t.layerId) ?? 0 });
  }
  if (resolved.length < 2) return false;

  resolved.sort((a, b) => a.frame - b.frame || a.layerOrder - b.layerOrder);
  const anchor = resolved[0].frame;
  const dur = p.duration;

  // layerId → (originalKfIdx → newFrame)
  const moves = new Map<string, Map<number, number>>();
  resolved.forEach((r, i) => {
    const target = Math.max(0, Math.min(dur, Math.round(anchor + i * gap)));
    let m = moves.get(r.layerId);
    if (!m) { m = new Map(); moves.set(r.layerId, m); }
    m.set(r.kfIdx, target);
  });

  pushSnapshot();

  const groups = p.groups.map(g => ({
    ...g,
    circles: g.circles.map(c => {
      const m = moves.get(c.id);
      if (!m) return c;
      // Apply new frames; dedupe collisions (moved kfs win over unmoved).
      const byFrame = new Map<number, Keyframe>();
      c.keyframes.forEach((kf, idx) => {
        const newFrame = m.get(idx);
        const wasMoved = newFrame !== undefined;
        const next = wasMoved ? { ...kf, frame: newFrame } : kf;
        const existing = byFrame.get(next.frame);
        if (!existing || wasMoved) byFrame.set(next.frame, next);
      });
      const sorted = Array.from(byFrame.values()).sort((a, b) => a.frame - b.frame);
      return { ...c, keyframes: sorted };
    }),
  }));

  project.value = { ...p, groups };
  clearMultiSelection();
  return true;
}

// ─── Alignment ───

export type AlignMode =
  | 'left' | 'right' | 'center-h'
  | 'top'  | 'bottom' | 'center-v'
  | 'distribute-h' | 'distribute-v';

/** Align / distribute a set of circles at the current frame.
 *
 *  Rule: if the target set has exactly 1 circle, alignment is performed
 *  against the project canvas. With 2+ circles, alignment is performed
 *  against the union bounding box of the circles' disks (x ± r, y ± r).
 *  Distribute needs 3+ circles and keeps the outermost circles fixed,
 *  spreading the rest so edge-to-edge gaps are equal.
 *
 *  Writes a keyframe at the current frame for each moved layer — same
 *  semantics as dragging a circle with the mouse. All writes are batched
 *  into one project update with a single history snapshot.
 */
export function alignCircles(layerIds: string[], mode: AlignMode): void {
  // If specific keyframes are selected (across one or more layers), align
  // those keyframes directly. Each selected keyframe is a discrete point
  // in time-and-space — align operates on the keyframe x/y, not on the
  // interpolated current-frame state. Falls back to the layer-mode path
  // when no keyframe selection is active.
  const multiKfs = selectedMultiKeyframes.value;
  if (multiKfs.size >= 2) {
    alignSelectedKeyframes(mode);
    return;
  }

  const p = project.value;
  const frame = currentFrame.value;
  if (layerIds.length === 0) return;

  // Resolve current interpolated state for each target layer, preserving
  // the order implied by layerIds.
  const idSet = new Set(layerIds);
  const targets: { layerId: string; x: number; y: number; r: number }[] = [];
  for (const g of p.groups) {
    for (const l of g.circles) {
      if (!idSet.has(l.id)) continue;
      const s = interpolateKeyframes(l.keyframes, frame);
      targets.push({ layerId: l.id, x: s.x, y: s.y, r: s.r });
    }
  }
  if (targets.length === 0) return;

  const newPos = new Map<string, { x: number; y: number }>();

  if (targets.length === 1) {
    // 1 circle → align to canvas rect (inset by circle's radius so the
    // circle's edge rests on the canvas edge, not its center).
    const t = targets[0];
    const vp = p.viewport;
    let nx = t.x, ny = t.y;
    switch (mode) {
      case 'left':     nx = t.r; break;
      case 'right':    nx = vp.width - t.r; break;
      case 'center-h': nx = vp.width / 2; break;
      case 'top':      ny = t.r; break;
      case 'bottom':   ny = vp.height - t.r; break;
      case 'center-v': ny = vp.height / 2; break;
      default: return; // distribute needs 3+
    }
    newPos.set(t.layerId, { x: nx, y: ny });
  } else {
    // 2+ circles → align within the union bounding box of all targets.
    const minX = Math.min(...targets.map(t => t.x - t.r));
    const maxX = Math.max(...targets.map(t => t.x + t.r));
    const minY = Math.min(...targets.map(t => t.y - t.r));
    const maxY = Math.max(...targets.map(t => t.y + t.r));
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;

    switch (mode) {
      case 'left':
        for (const t of targets) newPos.set(t.layerId, { x: minX + t.r, y: t.y });
        break;
      case 'right':
        for (const t of targets) newPos.set(t.layerId, { x: maxX - t.r, y: t.y });
        break;
      case 'center-h':
        for (const t of targets) newPos.set(t.layerId, { x: cx, y: t.y });
        break;
      case 'top':
        for (const t of targets) newPos.set(t.layerId, { x: t.x, y: minY + t.r });
        break;
      case 'bottom':
        for (const t of targets) newPos.set(t.layerId, { x: t.x, y: maxY - t.r });
        break;
      case 'center-v':
        for (const t of targets) newPos.set(t.layerId, { x: t.x, y: cy });
        break;
      case 'distribute-h': {
        if (targets.length < 3) return;
        const sorted = [...targets].sort((a, b) => a.x - b.x);
        const leftmost = sorted[0], rightmost = sorted[sorted.length - 1];
        // Total inner span between the two outermost edges, minus the
        // diameters of the N-2 circles that need to fit inside. Divide
        // the remainder by (N-1) gaps — one gap per adjacent pair.
        const innerSpan = (rightmost.x - rightmost.r) - (leftmost.x + leftmost.r);
        const diamSum = sorted.slice(1, -1).reduce((s, t) => s + 2 * t.r, 0);
        const gap = (innerSpan - diamSum) / (sorted.length - 1);
        let cursor = leftmost.x + leftmost.r + gap;
        for (let i = 1; i < sorted.length - 1; i++) {
          const t = sorted[i];
          const nx = cursor + t.r;
          newPos.set(t.layerId, { x: nx, y: t.y });
          cursor = nx + t.r + gap;
        }
        break;
      }
      case 'distribute-v': {
        if (targets.length < 3) return;
        const sorted = [...targets].sort((a, b) => a.y - b.y);
        const topmost = sorted[0], botmost = sorted[sorted.length - 1];
        const innerSpan = (botmost.y - botmost.r) - (topmost.y + topmost.r);
        const diamSum = sorted.slice(1, -1).reduce((s, t) => s + 2 * t.r, 0);
        const gap = (innerSpan - diamSum) / (sorted.length - 1);
        let cursor = topmost.y + topmost.r + gap;
        for (let i = 1; i < sorted.length - 1; i++) {
          const t = sorted[i];
          const ny = cursor + t.r;
          newPos.set(t.layerId, { x: t.x, y: ny });
          cursor = ny + t.r + gap;
        }
        break;
      }
    }
  }

  if (newPos.size === 0) return;

  pushSnapshot();

  const snapped = snapToPixel.value;
  project.value = {
    ...p,
    groups: p.groups.map(g => ({
      ...g,
      circles: g.circles.map(l => {
        const np = newPos.get(l.id);
        if (!np) return l;
        const nx = snapped ? Math.round(np.x) : np.x;
        const ny = snapped ? Math.round(np.y) : np.y;
        const kfs = [...l.keyframes];
        const existingIdx = kfs.findIndex(k => k.frame === frame);
        if (existingIdx >= 0) {
          kfs[existingIdx] = { ...kfs[existingIdx], x: nx, y: ny };
        } else {
          const current = interpolateKeyframes(l.keyframes, frame);
          kfs.push({
            frame,
            x: nx,
            y: ny,
            radius: current.r,
            easing: { ...DEFAULT_EASING },
          });
          kfs.sort((a, b) => a.frame - b.frame);
        }
        return { ...l, keyframes: kfs };
      }),
    })),
  };
}

/** Align the keyframes selected on the timeline (`selectedMultiKeyframes`).
 *  Each entry of the set is `${layerId}:${kfIndex}` and represents a fixed
 *  point in time-and-space; align modifies the x/y of those specific
 *  keyframes, not the current-frame interpolated state. The bounding-box
 *  / distribute math is identical to the layer-mode path — only the
 *  source of points and the writeback target differ. Radius (used for
 *  the bbox / canvas-edge inset) is read from each keyframe directly. */
function alignSelectedKeyframes(mode: AlignMode): void {
  const p = project.value;
  const keys = selectedMultiKeyframes.value;
  if (keys.size < 2) return;

  type KfTarget = { layerId: string; kfIdx: number; x: number; y: number; r: number };
  const targets: KfTarget[] = [];
  for (const key of keys) {
    const sep = key.indexOf(':');
    if (sep < 0) continue;
    const lid = key.slice(0, sep);
    const kfIdx = parseInt(key.slice(sep + 1), 10);
    if (Number.isNaN(kfIdx)) continue;
    for (const g of p.groups) {
      const layer = g.circles.find(c => c.id === lid);
      if (!layer) continue;
      const kf = layer.keyframes[kfIdx];
      if (!kf) break;
      targets.push({ layerId: lid, kfIdx, x: kf.x, y: kf.y, r: kf.radius });
      break;
    }
  }
  if (targets.length < 2) return;

  // newPos keyed by `${layerId}:${kfIdx}` so writeback can route per-kf.
  const newPos = new Map<string, { x: number; y: number }>();
  const k = (t: KfTarget) => `${t.layerId}:${t.kfIdx}`;

  const minX = Math.min(...targets.map(t => t.x - t.r));
  const maxX = Math.max(...targets.map(t => t.x + t.r));
  const minY = Math.min(...targets.map(t => t.y - t.r));
  const maxY = Math.max(...targets.map(t => t.y + t.r));
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;

  switch (mode) {
    case 'left':
      for (const t of targets) newPos.set(k(t), { x: minX + t.r, y: t.y });
      break;
    case 'right':
      for (const t of targets) newPos.set(k(t), { x: maxX - t.r, y: t.y });
      break;
    case 'center-h':
      for (const t of targets) newPos.set(k(t), { x: cx, y: t.y });
      break;
    case 'top':
      for (const t of targets) newPos.set(k(t), { x: t.x, y: minY + t.r });
      break;
    case 'bottom':
      for (const t of targets) newPos.set(k(t), { x: t.x, y: maxY - t.r });
      break;
    case 'center-v':
      for (const t of targets) newPos.set(k(t), { x: t.x, y: cy });
      break;
    case 'distribute-h': {
      if (targets.length < 3) return;
      const sorted = [...targets].sort((a, b) => a.x - b.x);
      const lm = sorted[0], rm = sorted[sorted.length - 1];
      const innerSpan = (rm.x - rm.r) - (lm.x + lm.r);
      const diamSum = sorted.slice(1, -1).reduce((s, t) => s + 2 * t.r, 0);
      const gap = (innerSpan - diamSum) / (sorted.length - 1);
      let cursor = lm.x + lm.r + gap;
      for (let i = 1; i < sorted.length - 1; i++) {
        const t = sorted[i];
        const nx = cursor + t.r;
        newPos.set(k(t), { x: nx, y: t.y });
        cursor = nx + t.r + gap;
      }
      break;
    }
    case 'distribute-v': {
      if (targets.length < 3) return;
      const sorted = [...targets].sort((a, b) => a.y - b.y);
      const tm = sorted[0], bm = sorted[sorted.length - 1];
      const innerSpan = (bm.y - bm.r) - (tm.y + tm.r);
      const diamSum = sorted.slice(1, -1).reduce((s, t) => s + 2 * t.r, 0);
      const gap = (innerSpan - diamSum) / (sorted.length - 1);
      let cursor = tm.y + tm.r + gap;
      for (let i = 1; i < sorted.length - 1; i++) {
        const t = sorted[i];
        const ny = cursor + t.r;
        newPos.set(k(t), { x: t.x, y: ny });
        cursor = ny + t.r + gap;
      }
      break;
    }
  }

  if (newPos.size === 0) return;

  pushSnapshot();
  const snapped = snapToPixel.value;
  project.value = {
    ...p,
    groups: p.groups.map(g => ({
      ...g,
      circles: g.circles.map(l => {
        let touched = false;
        const updates = new Map<number, { x: number; y: number }>();
        for (const [key, np] of newPos) {
          const sep = key.indexOf(':');
          if (sep < 0) continue;
          if (key.slice(0, sep) !== l.id) continue;
          updates.set(parseInt(key.slice(sep + 1), 10), np);
          touched = true;
        }
        if (!touched) return l;
        return {
          ...l,
          keyframes: l.keyframes.map((kf, i) => {
            const np = updates.get(i);
            if (!np) return kf;
            const nx = snapped ? Math.round(np.x) : np.x;
            const ny = snapped ? Math.round(np.y) : np.y;
            return { ...kf, x: nx, y: ny };
          }),
        };
      }),
    })),
  };
}

/** Multi-nudge: when effectiveMultiLayers has 2+ entries, shift every one
 *  of them together. Falls back to the single-circle nudge otherwise. */
export function nudgeSelectedCircles(dx: number, dy: number): boolean {
  const multi = effectiveMultiLayers.value;
  if (multi.size >= 2) {
    const updates = new Map<string, { x: number; y: number }>();
    const frame = currentFrame.value;
    for (const g of project.value.groups) {
      for (const l of g.circles) {
        if (!multi.has(l.id)) continue;
        const cur = interpolateKeyframes(l.keyframes, frame);
        updates.set(l.id, { x: cur.x + dx, y: cur.y + dy });
      }
    }
    if (updates.size === 0) return false;
    setKeyframesAtCurrentFrameBatch(updates);
    return true;
  }
  return nudgeSelectedCircle(dx, dy);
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
