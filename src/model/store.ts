import { signal, computed } from '@preact/signals';
import type { Project, MetaballGroup, GroupState, CircleState, Keyframe, CircleLayer, EasingConfig } from './types';
import {
  DEFAULT_CONNECTION, DEFAULT_EASING, bridgePairKey, nextGroupColor, uid,
  splitLegacyKeyframes, zipChannelsToLegacy, applyLegacyKeyframes,
} from './types';
import { sampleCircle, interpolateBridge } from '../engine/interpolation';
import { pushSnapshot } from './history';

/** Zip a layer's two channel timelines into the legacy combined shape.
 *  Most store actions still operate on the combined shape — they read via
 *  this helper, mutate, then write back via `setLayerKeyframes` so both
 *  channels stay in lockstep. New per-channel actions write directly to
 *  `posKeyframes` / `sizeKeyframes`. */
function getLayerKeyframes(layer: CircleLayer): Keyframe[] {
  return zipChannelsToLegacy(layer);
}

/** Replace both channels from a combined-keyframe array. */
function setLayerKeyframes(layer: CircleLayer, kfs: Keyframe[]): CircleLayer {
  return applyLegacyKeyframes(layer, kfs);
}

function interpolateKeyframes(kfs: Keyframe[], frame: number): CircleState {
  // Reconstruct the legacy single-array sampler from the channel-aware
  // primitives. Only used inside the store for "what's the current value"
  // probes — frame rendering goes through `sampleCircle` directly.
  const { posKeyframes, sizeKeyframes } = splitLegacyKeyframes(kfs);
  return sampleCircle(
    { posKeyframes, sizeKeyframes } as CircleLayer,
    frame,
  );
}

// ─── Core Signals ───

export const project = signal<Project>(createDefaultProject());

export const currentFrame = signal(0);
export const isPlaying = signal(false);
export const isLooping = signal(true);

export const selectedGroupId = signal<string | null>(null);
export const selectedLayerId = signal<string | null>(null);
export const selectedKeyframeIds = signal<Set<string>>(new Set());

/** Selected segment — the keyframe index whose easing controls the segment
 *  AFTER it, plus the channel that segment belongs to. Position and Size
 *  are independent timelines, so the segment between kf[0] and kf[1] in
 *  Position is a different selectable thing from the same indices in Size. */
export type Channel = 'pos' | 'size';
export const selectedSegmentIdx = signal<{ idx: number; channel: Channel } | null>(null);

/** Which channel sub-row owns the current focus — set whenever a kf or
 *  segment is single-clicked, so the sidebar can highlight that row
 *  alone instead of the parent Item row. Cleared when the user picks a
 *  layer at the header level (no specific kf in mind) or starts a new
 *  unrelated selection. */
export const selectedChannel = signal<Channel | null>(null);

/** True when the user has the empty canvas selected (clicked on
 *  background, no circle/group/layer/bridge focus). Drives the
 *  Canvas inspector card in the right sidebar so a bg-color picker can
 *  appear next to the rest of the inspectors. Mutually-exclusive with
 *  every other selection; the various clear-* paths reset this too. */
export const selectedCanvas = signal(false);

// Multi-selection (shift-click and box-select). Keys are compound strings
// `layerId:channel:index` so selections span multiple layers AND can hold
// the same index on different channels (Position vs Size).
export const selectedMultiKeyframes = signal<Set<string>>(new Set());
export const selectedMultiSegments = signal<Set<string>>(new Set());
export const kfKey = (layerId: string, channel: Channel, kfIdx: number): string => `${layerId}:${channel}:${kfIdx}`;
export const segKey = (layerId: string, channel: Channel, segIdx: number): string => `${layerId}:${channel}:${segIdx}`;
/** Inverse of `kfKey` / `segKey` — splits the compound key into parts so
 *  consumers don't reinvent string indexing each time. */
export function parseChannelKey(key: string): { layerId: string; channel: Channel; idx: number } {
  const i = key.lastIndexOf(':');
  const j = key.lastIndexOf(':', i - 1);
  return {
    layerId: key.slice(0, j),
    channel: key.slice(j + 1, i) as Channel,
    idx: parseInt(key.slice(i + 1), 10),
  };
}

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

  // Promote any layer that has at least one selected kf in either
  // channel — the alignment rail uses this to know which layers
  // participate, and a Position-only or Size-only selection counts.
  const byLayer = new Set<string>();
  for (const key of kfs) {
    const { layerId } = parseChannelKey(key);
    byLayer.add(layerId);
  }

  const out = new Set(direct);
  const p = project.value;
  for (const g of p.groups) {
    for (const l of g.circles) {
      if (!byLayer.has(l.id)) continue;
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
  if (selectedMultiBridgeKeyframes.value.size) selectedMultiBridgeKeyframes.value = new Set();
  if (selectedMultiBridgeSegments.value.size) selectedMultiBridgeSegments.value = new Set();
  if (selectedChannel.value !== null) selectedChannel.value = null;
}

/** Rebuild `selectedMultiKeyframes` + `selectedMultiSegments` to cover
 *  every keyframe and inter-kf segment on the given layer ids (both
 *  Position and Size channels). Used to keep the timeline's keyframe
 *  selection in sync with the layer-sidebar's multi-selection, so that
 *  picking layers in the sidebar visually selects their entire animation
 *  on the timeline. */
export function selectAllKeyframesForLayers(layerIds: Set<string>): void {
  const kfs = new Set<string>();
  const segs = new Set<string>();
  if (layerIds.size > 0) {
    for (const g of project.value.groups) {
      for (const l of g.circles) {
        if (!layerIds.has(l.id)) continue;
        for (let i = 0; i < l.posKeyframes.length; i++) kfs.add(kfKey(l.id, 'pos', i));
        for (let i = 0; i < l.sizeKeyframes.length; i++) kfs.add(kfKey(l.id, 'size', i));
        for (let i = 0; i < l.posKeyframes.length - 1; i++) segs.add(segKey(l.id, 'pos', i));
        for (let i = 0; i < l.sizeKeyframes.length - 1; i++) segs.add(segKey(l.id, 'size', i));
      }
    }
  }
  selectedMultiKeyframes.value = kfs;
  selectedMultiSegments.value = segs;
}

/** Toggle a layer in the multi-layer set. Also updates the single-layer
 *  selection to this layer so the editor panel follows the latest click,
 *  and resyncs the timeline's keyframe/segment selection so the track
 *  diamonds visually match the layer-sidebar state.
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
  selectAllKeyframesForLayers(multi);
}

// ─── Bridges (per-pair connection-progress timelines) ───
//
// Each circle pair within a group has an optional, independently-animated
// 0–1 progress value. The data lives on the group as `bridges[pairKey]`
// (see types.ts). UI state — which layers' bridge sub-rows are open, and
// which bridge is currently selected — is held below.

/** Layers whose entire sub-row stack is shown in the sidebar — Position
 *  + Size + bridges (or a "Bridges" header + bridges when the layer has
 *  3+ targets, see `collapsedBridgeGroups`). Default-empty meaning
 *  "expanded for all" — see `isItemExpanded` which inverts the lookup.
 *  Tracked as a "collapsed" set so brand-new items appear expanded
 *  without seeding the set. */
export const collapsedItems = signal<Set<string>>(new Set());

const itemKey = (groupId: string, layerId: string) => `${groupId}:${layerId}`;

export function isItemExpanded(groupId: string, layerId: string): boolean {
  return !collapsedItems.value.has(itemKey(groupId, layerId));
}

export function toggleItemExpanded(groupId: string, layerId: string): void {
  const k = itemKey(groupId, layerId);
  const next = new Set(collapsedItems.value);
  if (next.has(k)) next.delete(k); else next.add(k);
  collapsedItems.value = next;
  autoToggleStateForExpandKfs.value = null;
}

/** Layers whose grouped bridge sub-stack (3+ bridges → "Bridges" header
 *  + children) is collapsed. Default-empty: when a layer first crosses
 *  the grouping threshold the bridges read as expanded so the user can
 *  see what's there. Only applies when a layer has BRIDGE_GROUP_THRESHOLD
 *  or more targets — fewer than that, bridges render flat under the
 *  item with no header at all. */
export const collapsedBridgeGroups = signal<Set<string>>(new Set());

/** When a layer has this many bridges or more, they get wrapped in a
 *  collapsible "Bridges" group instead of rendering flat. Below this,
 *  the header would be more chrome than the rows it summarizes. */
export const BRIDGE_GROUP_THRESHOLD = 3;

const bridgeGroupKey = (groupId: string, layerId: string) => `${groupId}:${layerId}`;

export function isBridgeGroupExpanded(groupId: string, layerId: string): boolean {
  return !collapsedBridgeGroups.value.has(bridgeGroupKey(groupId, layerId));
}

export function toggleBridgeGroupExpanded(groupId: string, layerId: string): void {
  const k = bridgeGroupKey(groupId, layerId);
  const next = new Set(collapsedBridgeGroups.value);
  if (next.has(k)) next.delete(k); else next.add(k);
  collapsedBridgeGroups.value = next;
  // Manual toggle invalidates the header expand-with-kfs state machine.
  autoToggleStateForExpandKfs.value = null;
}

/** Global show/hide for bridge rows in the sidebar and timeline.
 *  Independent of per-layer expand state — flipping this off hides
 *  every bridge row everywhere without disturbing whichever ones the
 *  user had expanded. Doesn't change project data; it's purely a
 *  view filter. */
export const bridgesVisible = signal<boolean>(false);

export function toggleBridgesVisible(): void {
  bridgesVisible.value = !bridgesVisible.value;
}

/** The currently-selected bridge identity. `groupId` + `pairKey` uniquely
 *  identifies the bridge across the whole project. Mutually exclusive
 *  with single-layer/segment selection — selecting a bridge clears those
 *  and vice-versa, so the inspector always knows what to show. */
/** A bridge connects two circles, so the same `pairKey` shows up under
 *  both endpoint items in the sidebar. `layerId` records which side the
 *  user actually clicked, so the selection chrome lights up only the
 *  owning row — the other endpoint stays neutral. */
export const selectedBridge = signal<{ groupId: string; pairKey: string; layerId: string } | null>(null);

/** Bridge segment selection — mirrors `selectedSegmentIdx` for layers.
 *  `idx` is the index of the segment's start kf in `group.bridges[pairKey]`.
 *  Cleared when the active bridge changes. */
export const selectedBridgeSegmentIdx = signal<number | null>(null);

/** Bridge multi-selection — parallel to layer kf/seg sets. Keys use a `|`
 *  separator because `pairKey` already contains `:`. Walked alongside the
 *  layer sets in shift+click, box-select, and multi-drag. */
export const selectedMultiBridgeKeyframes = signal<Set<string>>(new Set());
export const selectedMultiBridgeSegments = signal<Set<string>>(new Set());
export const bridgeKfKey = (groupId: string, pairKey: string, kfIdx: number): string => `${groupId}|${pairKey}|${kfIdx}`;
export const bridgeSegKey = (groupId: string, pairKey: string, segIdx: number): string => `${groupId}|${pairKey}|${segIdx}`;
export const parseBridgeKey = (key: string): { groupId: string; pairKey: string; idx: number } => {
  const i1 = key.indexOf('|');
  const i2 = key.lastIndexOf('|');
  return { groupId: key.slice(0, i1), pairKey: key.slice(i1 + 1, i2), idx: parseInt(key.slice(i2 + 1), 10) };
};

/** When the user hovers a bridge row in the sidebar, the viewport mutes
 *  every circle except the bridge's two endpoints — a quick "show me which
 *  pair this is" affordance without a click. Cleared on row pointer-leave. */
export const hoveredBridge = signal<{ groupId: string; pairKey: string } | null>(null);

/** "Expand-everything-animated" header toggle.
 *
 *  First click → opens every group + every layer's bridge sub-list that
 *  has at least one keyframe somewhere underneath it (so the user lands
 *  on a clean "show me where the animation lives" view).
 *  Second consecutive click → collapses every group and every bridges
 *  sub-list, regardless of content. Manual collapse/expand between
 *  clicks resets the toggle so the next press opens-with-kfs again. */
const autoToggleStateForExpandKfs = signal<'expanded' | 'collapsed' | null>(null);

export function expandAllWithKeyframes(): void {
  const p = project.value;
  // Clear group-level intent so every group is visually expanded.
  collapsedGroups.value = new Set();
  // Bridge-group state is inverted (collapsed-set), so "expand" means
  // we add to the collapsed set ONLY layers whose grouped bridges have
  // no animated content. Layers below the grouping threshold ignore
  // this set entirely.
  const nextCollapsed = new Set<string>();
  for (const g of p.groups) {
    for (const layer of g.circles) {
      const targets = layer.relation.targets.filter(tid => g.circles.some(c => c.id === tid));
      if (targets.length < BRIDGE_GROUP_THRESHOLD) continue;
      const hasAnimated = targets.some(tid => {
        const pkey = bridgePairKey(layer.id, tid);
        return (g.bridges?.[pkey] ?? []).length > 0;
      });
      if (!hasAnimated) nextCollapsed.add(`${g.id}:${layer.id}`);
    }
  }
  collapsedBridgeGroups.value = nextCollapsed;
  autoToggleStateForExpandKfs.value = 'expanded';
}

export function collapseAll(): void {
  const p = project.value;
  collapsedGroups.value = new Set(p.groups.map(g => g.id));
  // Mark every layer's bridge-group as collapsed so the next expand is
  // a clean toggle. Layers below the threshold won't render a header
  // either way; the entry just sits inert until they grow.
  const allLayerKeys = new Set<string>();
  for (const g of p.groups) for (const layer of g.circles) {
    allLayerKeys.add(`${g.id}:${layer.id}`);
  }
  collapsedBridgeGroups.value = allLayerKeys;
  // Clear focus so a previously-selected group doesn't force-open one.
  selectedGroupId.value = null;
  selectedLayerId.value = null;
  selectedBridge.value = null;
  autoToggleStateForExpandKfs.value = 'collapsed';
}

/** Header-button entry point. Toggles between `expandAllWithKeyframes`
 *  and `collapseAll` based on whether the previous press is still in
 *  effect (no manual change in between). */
export function toggleExpandWithKeyframes(): void {
  if (autoToggleStateForExpandKfs.value === 'expanded') collapseAll();
  else expandAllWithKeyframes();
}


export function selectBridge(groupId: string, pairKey: string, layerId: string): void {
  // Selecting a bridge clears the layer-level single selection so the
  // inspector switches cleanly to the bridge panel.
  clearMultiSelection();
  selectedSegmentIdx.value = null;
  selectedLayerId.value = null;
  selectedGroupId.value = groupId;
  // Reset bridge segment focus when switching bridges so the inspector
  // doesn't carry over the prior bridge's segment idx.
  const prev = selectedBridge.value;
  if (!prev || prev.groupId !== groupId || prev.pairKey !== pairKey || prev.layerId !== layerId) {
    selectedBridgeSegmentIdx.value = null;
  }
  selectedBridge.value = { groupId, pairKey, layerId };
}

/** Update the frame of a bridge keyframe by index. Mirrors layer kf drag. */
export function moveBridgeKeyframe(groupId: string, pairKey: string, kfIdx: number, newFrame: number): void {
  const p = project.value;
  project.value = {
    ...p,
    groups: p.groups.map(g => {
      if (g.id !== groupId) return g;
      const arr = (g.bridges?.[pairKey] ?? []).slice();
      if (!arr[kfIdx]) return g;
      arr[kfIdx] = { ...arr[kfIdx], frame: newFrame };
      return { ...g, bridges: { ...(g.bridges ?? {}), [pairKey]: arr } };
    }),
  };
}

/** Drop a bridge kf that landed exactly on a neighbor's frame — the
 *  merge convention used by layer kf drag. */
export function mergeBridgeKeyframeAt(groupId: string, pairKey: string, kfIdx: number, neighborFrame: number): void {
  const p = project.value;
  project.value = {
    ...p,
    groups: p.groups.map(g => {
      if (g.id !== groupId) return g;
      const arr = (g.bridges?.[pairKey] ?? []).filter((k, i) => i === kfIdx || k.frame !== neighborFrame);
      return { ...g, bridges: { ...(g.bridges ?? {}), [pairKey]: arr } };
    }),
  };
}

/** Update easing on a bridge segment (stored on the segment's start kf —
 *  same convention as layer keyframes). */
export function setBridgeSegmentEasing(groupId: string, pairKey: string, segIdx: number, easing: EasingConfig): void {
  const p = project.value;
  pushSnapshot();
  project.value = {
    ...p,
    groups: p.groups.map(g => {
      if (g.id !== groupId) return g;
      const arr = (g.bridges?.[pairKey] ?? []).slice();
      if (!arr[segIdx]) return g;
      arr[segIdx] = { ...arr[segIdx], easing };
      return { ...g, bridges: { ...(g.bridges ?? {}), [pairKey]: arr } };
    }),
  };
}

/** Sample a bridge's progress at the current frame, falling back to the
 *  group's `connectionProgress` (default 1) when the pair has no timeline. */
export function getBridgeProgressAtCurrentFrame(group: MetaballGroup, pairKey: string): number {
  const kfs = group.bridges?.[pairKey];
  const sampled = interpolateBridge(kfs, currentFrame.value);
  if (sampled !== null) return sampled;
  return Math.max(0, Math.min(1, group.connectionProgress ?? 1));
}

/** Set the bridge progress for `pairKey` at the current frame — creates a
 *  keyframe if none exists at that frame, otherwise updates the existing
 *  one. Pushes a history snapshot. */
export function setBridgeProgressAtCurrentFrame(groupId: string, pairKey: string, value: number): void {
  const v = Math.max(0, Math.min(1, value));
  const frame = currentFrame.value;
  const p = project.value;
  const groups = p.groups.map(g => {
    if (g.id !== groupId) return g;
    const existing = (g.bridges?.[pairKey] ?? []).slice();
    const at = existing.findIndex(k => k.frame === frame);
    if (at >= 0) {
      existing[at] = { ...existing[at], value: v };
    } else {
      existing.push({ frame, value: v, easing: DEFAULT_EASING });
      existing.sort((a, b) => a.frame - b.frame);
    }
    return { ...g, bridges: { ...(g.bridges ?? {}), [pairKey]: existing } };
  });
  pushSnapshot();
  project.value = { ...p, groups };
}

export const showDebug = signal(true);
// When hovering relation toggles, show preview connections on canvas
export const relationPreviewCircleId = signal<string | null>(null);
// When hovering a specific relation toggle item, highlight that circle on canvas
export const relationHoveredTargetId = signal<string | null>(null);
export const showEasingCurves = signal(false);
export const snapToPixel = signal(true);

/** Snap circle positions to a coarse layout grid when on. Lets the user
 *  drop balls into evenly-spaced "slots" so an arrangement feels tidy
 *  without manual nudging. Coexists with `snapToPixel` — slot snap is
 *  applied first (so positions land on grid multiples) and then `Round`
 *  still applies via the existing pixel-snap path. */
export const snapToSlots = signal(false);
/** Grid step (px) used by `snapToSlots`. Tuned in Settings → Slot. */
export const slotSize = signal(20);
/** When on, the viewport clips metaball rendering to the project canvas
 *  rect — a "preview-export" mode so anything outside the canvas is
 *  hidden on-screen the same way it would be in the final output. */
export const clipToCanvas = signal(true);

/** User-intent set of collapsed group IDs. UI-only — not persisted in
 *  the project file. The *displayed* state is intent AND-NOT selection:
 *  selecting a group forces it visually open while preserving the user's
 *  collapse intent, so deselecting restores the prior collapsed state.
 *  Use `isGroupCollapsedDisplay()` for layout decisions. */
export const collapsedGroups = signal<Set<string>>(new Set());

export function isGroupCollapsedDisplay(groupId: string): boolean {
  if (selectedGroupId.value === groupId) return false;
  return collapsedGroups.value.has(groupId);
}

/** Toggle the *visible* collapse state. Always reflects the user's click:
 *  collapsing a currently-selected group also clears the selection so the
 *  group actually collapses on screen instead of silently flipping intent. */
export function toggleGroupCollapsed(groupId: string): void {
  const intent = collapsedGroups.value.has(groupId);
  const isSelected = selectedGroupId.value === groupId;
  // Currently displayed state = intent && !selected
  const displayedCollapsed = intent && !isSelected;
  const next = new Set(collapsedGroups.value);
  if (displayedCollapsed) {
    // Expand: drop intent.
    next.delete(groupId);
  } else {
    // Collapse: set intent. If the forced-open selection is masking it,
    // clear selection too so the user sees the collapse take effect.
    next.add(groupId);
    if (isSelected) {
      clearMultiSelection();
      selectedGroupId.value = null;
      selectedLayerId.value = null;
    }
  }
  collapsedGroups.value = next;
  // Manual toggle invalidates the header expand-with-kfs state machine.
  autoToggleStateForExpandKfs.value = null;
}

// ─── Group reorder (drag-and-drop) ───
// The render order in `project.groups` is the canvas z-order: later
// entries paint on top. Reordering here updates both layer list and
// canvas in one step.
export const draggingGroupId = signal<string | null>(null);
export const dragOverGroupId = signal<string | null>(null);
export const dragOverPosition = signal<'above' | 'below'>('above');

export function moveGroup(sourceId: string, targetId: string, position: 'above' | 'below'): void {
  if (sourceId === targetId) return;
  const p = project.value;
  const groups = p.groups;
  const srcIdx = groups.findIndex(g => g.id === sourceId);
  const tgtIdx = groups.findIndex(g => g.id === targetId);
  if (srcIdx < 0 || tgtIdx < 0) return;
  // Compute target insertion index after removal of source, accounting
  // for the position relative to the target group.
  let insertAt = tgtIdx + (position === 'below' ? 1 : 0);
  if (srcIdx < tgtIdx) insertAt -= 1;
  if (insertAt === srcIdx) return;
  pushSnapshot();
  const next = groups.slice();
  const [moved] = next.splice(srcIdx, 1);
  next.splice(insertAt, 0, moved);
  project.value = { ...p, groups: next };
}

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
    circles: g.circles.map(c => sampleCircle(c, frame)),
    connection: g.connection,
    visible: g.visible && g.circles.every(c => c.visible),
  }));
});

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
  const g = createGroup('Metaball 1', [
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

  const seed = (kfs: Keyframe[]): Pick<CircleLayer, 'posKeyframes' | 'sizeKeyframes'> =>
    splitLegacyKeyframes(kfs);

  // Item A — hub, immobile.
  Object.assign(g.circles[0], seed([
    { frame: 0, x: 400, y: 300, radius: 80, easing: easeIO() },
  ]));
  // Item B — drops down then returns. Spring-in, ease into hold, snap
  // back through the bezier on the return segment.
  Object.assign(g.circles[1], seed([
    { frame: 0,  x: 400, y: 300, radius: 56, easing: spring() },
    { frame: 60, x: 400, y: 470, radius: 56, easing: easeIO() },
    { frame: 75, x: 400, y: 470, radius: 56, easing: inOut() },
    { frame: 90, x: 400, y: 300, radius: 56, easing: easeIO() },
  ]));
  // Item C — slides left then returns.
  Object.assign(g.circles[2], seed([
    { frame: 5,  x: 400, y: 300, radius: 56, easing: spring() },
    { frame: 65, x: 230, y: 300, radius: 56, easing: easeIO() },
    { frame: 75, x: 230, y: 300, radius: 56, easing: inOut() },
    { frame: 90, x: 400, y: 300, radius: 56, easing: easeIO() },
  ]));
  // Item D — slides right then returns.
  Object.assign(g.circles[3], seed([
    { frame: 10, x: 400, y: 300, radius: 56, easing: spring() },
    { frame: 70, x: 570, y: 300, radius: 56, easing: easeIO() },
    { frame: 75, x: 570, y: 300, radius: 56, easing: inOut() },
    { frame: 90, x: 400, y: 300, radius: 56, easing: easeIO() },
  ]));
  // Item E — rises up then returns. Tightest cascade: no separate hold
  // beat, the apex bezier directly chains into the snap-back ease.
  Object.assign(g.circles[4], seed([
    { frame: 15, x: 400, y: 300, radius: 56, easing: spring() },
    { frame: 75, x: 400, y: 130, radius: 56, easing: inOut() },
    { frame: 90, x: 400, y: 300, radius: 56, easing: easeIO() },
  ]));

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
  const circles: CircleLayer[] = positions.map((pos, i) => {
    const easing: EasingConfig = { ...DEFAULT_EASING };
    return {
      id: uid(),
      name: `Item ${String.fromCharCode(65 + i)}`,
      posKeyframes: [{ frame: 0, x: pos.x, y: pos.y, easing }],
      sizeKeyframes: [{ frame: 0, radius: pos.r, easing }],
      visible: true,
      locked: false,
      relation: { targets: [] as string[] },
    };
  });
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
        const rescaled = getLayerKeyframes(l)
          .map(k => ({ ...k, frame: scale(k.frame) }))
          .sort((a, b) => a.frame - b.frame);
        const seen = new Set<number>();
        const kept = [];
        for (const k of rescaled) {
          if (seen.has(k.frame)) continue;
          seen.add(k.frame);
          kept.push(k);
        }
        return { ...l, ...splitLegacyKeyframes(kept) };
      }),
    })),
  };

  currentFrame.value = Math.max(0, Math.min(project.value.duration - 1, scale(currentFrame.value)));
}


/** Pick the radius the next-added circle should use. Prefers the
 *  currently selected layer (that's what the user was just editing),
 *  falls back to the most recently created circle, then to 80
 *  (== 160 diameter, the project default). Keeps "Add Metaball" /
 *  Add Item additions sized like whatever the user was just looking
 *  at, so newly created shapes don't pop in at a surprise size. */
function getLastUsedRadius(): number {
  const p = project.value;
  const sel = selectedLayerId.value;
  if (sel) {
    for (const g of p.groups) {
      const c = g.circles.find(c => c.id === sel);
      if (c) {
        const r = c.sizeKeyframes[0]?.radius;
        if (typeof r === 'number') return r;
      }
    }
  }
  for (let gi = p.groups.length - 1; gi >= 0; gi--) {
    const g = p.groups[gi];
    const last = g.circles[g.circles.length - 1];
    const r = last?.sizeKeyframes[0]?.radius;
    if (typeof r === 'number') return r;
  }
  return 80;
}

export function addGroup(): void {
  pushSnapshot();
  const p = project.value;
  const idx = p.groups.length + 1;
  const cx = p.viewport.width / 2;
  const cy = p.viewport.height / 2;
  // New metaball is always a fixed-size pair of circles symmetrically
  // placed around the canvas center, so additions look identical and
  // never drift offscreen regardless of what the user was last editing.
  const g = createGroup(`Metaball ${idx}`, [
    { x: cx - 80, y: cy, r: 60 },
    { x: cx + 80, y: cy, r: 60 },
  ]);
  project.value = { ...p, groups: [...p.groups, g] };
  selectedGroupId.value = g.id;
}

/** Insert a fully built group (e.g. from the Glyph Grid) as one undo step.
 *  Extends the timeline when the group's keyframes run past its end. */
export function insertGroup(group: MetaballGroup, lastFrame = 0): void {
  pushSnapshot();
  const p = project.value;
  const duration = Math.max(p.duration, lastFrame + 1);
  project.value = { ...p, duration, groups: [...p.groups, group] };
  selectedGroupId.value = group.id;
  selectedLayerId.value = null;
}

export function removeGroup(groupId: string): void {
  pushSnapshot();
  const p = project.value;
  project.value = { ...p, groups: p.groups.filter(g => g.id !== groupId) };
  if (selectedGroupId.value === groupId) {
    selectedGroupId.value = p.groups[0]?.id ?? null;
  }
  // Drop the deleted group from collapse intent so the set doesn't
  // accumulate stale IDs across the session.
  if (collapsedGroups.value.has(groupId)) {
    const next = new Set(collapsedGroups.value);
    next.delete(groupId);
    collapsedGroups.value = next;
  }
}

export function addCircleToGroup(groupId: string): void {
  pushSnapshot();
  const p = project.value;
  const cx = p.viewport.width / 2;
  const cy = p.viewport.height / 2;
  const newRadius = getLastUsedRadius();
  project.value = {
    ...p,
    groups: p.groups.map(g => {
      if (g.id !== groupId) return g;
      const last = g.circles[g.circles.length - 1];
      const letter = String.fromCharCode(65 + g.circles.length);
      const newId = uid();
      // New item lands at the canvas center with the last-used size
      // — predictable for the user and avoids drifting off-screen
      // when adding the 10th+ item to a long chain. Bridge default:
      // chain into the previous circle so the group stays connected.
      const newCircle: CircleLayer = {
        id: newId,
        name: `Item ${letter}`,
        posKeyframes: [{ frame: 0, x: cx, y: cy, easing: { ...DEFAULT_EASING } }],
        sizeKeyframes: [{ frame: 0, radius: newRadius, easing: { ...DEFAULT_EASING } }],
        visible: true,
        locked: false,
        relation: { targets: last ? [last.id] : [] },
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
  const slotted = snapToSlots.value;
  const snapAxis = (v: number) => {
    let out = v;
    if (slotted) out = Math.round(out / slotSize.value) * slotSize.value;
    if (snapped) out = Math.round(out);
    return out;
  };
  const p = project.value;
  const frame = currentFrame.value;

  project.value = {
    ...p,
    groups: p.groups.map(g => ({
      ...g,
      circles: g.circles.map(l => {
        const u = updates.get(l.id);
        if (!u) return l;
        const nx = snapAxis(u.x);
        const ny = snapAxis(u.y);
        // Multi-drag is a position-only mutation — only the Position
        // channel gets a kf written. Size stays untouched.
        const idx = l.posKeyframes.findIndex(k => k.frame === frame);
        if (idx >= 0) {
          return {
            ...l,
            posKeyframes: l.posKeyframes.map((k, i) => i === idx ? { ...k, x: nx, y: ny } : k),
          };
        }
        const arr = [...l.posKeyframes, { frame, x: nx, y: ny, easing: { ...DEFAULT_EASING } }];
        arr.sort((a, b) => a.frame - b.frame);
        return { ...l, posKeyframes: arr };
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

  // Slot-snap pos before pixel-snap rounds, so the snapped coord still
  // lands on an integer when both are on. Radius is never slot-snapped.
  if (snapToSlots.value) {
    if (props.x !== undefined) props.x = Math.round(props.x / slotSize.value) * slotSize.value;
    if (props.y !== undefined) props.y = Math.round(props.y / slotSize.value) * slotSize.value;
  }
  if (snapToPixel.value) {
    if (props.x !== undefined) props.x = Math.round(props.x);
    if (props.y !== undefined) props.y = Math.round(props.y);
    if (props.radius !== undefined) props.radius = Math.round(props.radius);
  }

  const writePos = props.x !== undefined || props.y !== undefined;
  const writeSize = props.radius !== undefined;

  const p = project.value;
  const frame = currentFrame.value;

  const groups = p.groups.map(g => {
    const updateLayer = (layer: CircleLayer) => {
      if (layer.id !== layerId) return layer;

      let next = layer;

      // Position channel: only touched when x/y is part of the write,
      // so a canvas drag never silently stamps a Size keyframe (and a
      // Radius slider never stamps a Position keyframe).
      if (writePos) {
        const cur = sampleCircle(next, frame);
        const idx = next.posKeyframes.findIndex(k => k.frame === frame);
        const nx = props.x ?? cur.x;
        const ny = props.y ?? cur.y;
        if (idx >= 0) {
          next = {
            ...next,
            posKeyframes: next.posKeyframes.map((k, i) =>
              i === idx ? { ...k, x: nx, y: ny } : k
            ),
          };
        } else {
          const arr = [...next.posKeyframes, { frame, x: nx, y: ny, easing: { ...DEFAULT_EASING } }];
          arr.sort((a, b) => a.frame - b.frame);
          next = { ...next, posKeyframes: arr };
        }
      }

      if (writeSize) {
        const cur = sampleCircle(next, frame);
        const idx = next.sizeKeyframes.findIndex(k => k.frame === frame);
        const r = props.radius ?? cur.r;
        if (idx >= 0) {
          next = {
            ...next,
            sizeKeyframes: next.sizeKeyframes.map((k, i) =>
              i === idx ? { ...k, radius: r } : k
            ),
          };
        } else {
          const arr = [...next.sizeKeyframes, { frame, radius: r, easing: { ...DEFAULT_EASING } }];
          arr.sort((a, b) => a.frame - b.frame);
          next = { ...next, sizeKeyframes: arr };
        }
      }

      return next;
    };

    return { ...g, circles: g.circles.map(c => updateLayer(c)) };
  });

  project.value = { ...p, groups };
}

/** Stamp current interpolated values as a keyframe at the active focus.
 *  Channel-aware:
 *    • Bridge selected → adds a kf to that bridge's timeline only.
 *    • Channel = pos    → adds a kf only to `posKeyframes`.
 *    • Channel = size   → adds a kf only to `sizeKeyframes`.
 *    • Channel = null   → Item header focus, adds to BOTH channels at
 *                          the same frame (full snapshot at this point).
 *  No-ops on duplicate frames per channel — pressing Add at a frame that
 *  already has a kf in the active channel stays idempotent. */
export function addKeyframeAtCurrentFrame(): void {
  const p = project.value;
  const frame = currentFrame.value;
  const groupId = selectedGroupId.value;
  if (!groupId) return;

  // Bridge is its own selection — fall through to the bridge add path.
  const sb = selectedBridge.value;
  if (sb && sb.groupId === groupId) {
    const grp = p.groups.find(g => g.id === sb.groupId);
    if (grp) {
      const cur = getBridgeProgressAtCurrentFrame(grp, sb.pairKey);
      setBridgeProgressAtCurrentFrame(sb.groupId, sb.pairKey, cur);
    }
    return;
  }

  const layerId = selectedLayerId.value;
  const channel = selectedChannel.value;
  pushSnapshot();

  const snapped = snapToPixel.value;
  const groups = p.groups.map(g => {
    if (g.id !== groupId) return g;

    const circles = g.circles.map(layer => {
      if (layerId && layer.id !== layerId) return layer;
      // Sample the layer's interpolated state at the current frame —
      // adding a kf inside a segment splits it WITHOUT changing the
      // visible animation: the new kf carries the value the curve was
      // already passing through at that frame. The same kf can later
      // be dragged to alter the curve.
      const cur = sampleCircle(layer, frame);

      let nextLayer = layer;
      if (channel === null || channel === 'pos') {
        if (!nextLayer.posKeyframes.some(k => k.frame === frame)) {
          const kfs = [...nextLayer.posKeyframes, {
            frame,
            x: snapped ? Math.round(cur.x) : cur.x,
            y: snapped ? Math.round(cur.y) : cur.y,
            easing: { ...DEFAULT_EASING },
          }].sort((a, b) => a.frame - b.frame);
          nextLayer = { ...nextLayer, posKeyframes: kfs };
        }
      }
      if (channel === null || channel === 'size') {
        if (!nextLayer.sizeKeyframes.some(k => k.frame === frame)) {
          const kfs = [...nextLayer.sizeKeyframes, {
            frame,
            radius: snapped ? Math.round(cur.r) : cur.r,
            easing: { ...DEFAULT_EASING },
          }].sort((a, b) => a.frame - b.frame);
          nextLayer = { ...nextLayer, sizeKeyframes: kfs };
        }
      }
      return nextLayer;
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

/** Swap the start and end keyframes of the selected segment — keeps frame
 *  positions and easing, swaps the channel-specific values (x/y for a
 *  Position segment; radius for a Size segment). Effectively reverses the
 *  animation direction across that segment, on the active channel only. */
export function flipSelectedSegment(): boolean {
  const seg = selectedSegmentIdx.value;
  const layerId = selectedLayerId.value;
  if (seg === null || !layerId) return false;
  const { idx: segIdx, channel } = seg;

  const p = project.value;
  let groupId: string | undefined;
  let layer: CircleLayer | undefined;
  for (const g of p.groups) {
    const found = g.circles.find(c => c.id === layerId);
    if (found) { layer = found; groupId = g.id; break; }
  }
  if (!layer || !groupId) return false;

  const arr = channel === 'size' ? layer.sizeKeyframes : layer.posKeyframes;
  const a = arr[segIdx];
  const b = arr[segIdx + 1];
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
          if (channel === 'size') {
            const sb = b as typeof l.sizeKeyframes[number];
            const sa = a as typeof l.sizeKeyframes[number];
            return {
              ...l,
              sizeKeyframes: l.sizeKeyframes.map((k, i) => {
                if (i === segIdx)     return { ...k, radius: sb.radius };
                if (i === segIdx + 1) return { ...k, radius: sa.radius };
                return k;
              }),
            };
          }
          const pb = b as typeof l.posKeyframes[number];
          const pa = a as typeof l.posKeyframes[number];
          return {
            ...l,
            posKeyframes: l.posKeyframes.map((k, i) => {
              if (i === segIdx)     return { ...k, x: pb.x, y: pb.y };
              if (i === segIdx + 1) return { ...k, x: pa.x, y: pa.y };
              return k;
            }),
          };
        }),
      };
    }),
  };
  return true;
}

// ─── Multi-segment easing ───

/** Structural compare for two easing configs. JSON.stringify is fine
 *  here — every nested value is a plain number/string and arrays are
 *  small (4 floats for bezier), so the cost is negligible compared to
 *  re-rendering the inspector. */
export function easingEqual(a: EasingConfig, b: EasingConfig): boolean {
  if (a.type !== b.type) return false;
  if (a.type === 'custom') {
    return JSON.stringify(a.bezier ?? null) === JSON.stringify(b.bezier ?? null);
  }
  if (a.type === 'spring') {
    return JSON.stringify(a.spring ?? null) === JSON.stringify(b.spring ?? null);
  }
  return true;
}

/** Resolve every multi-selected segment to its easing (the easing on the
 *  segment's start keyframe). Returns an empty array if the selection is
 *  empty or if every key fails to resolve. */
export function getSelectedSegmentEasings(): EasingConfig[] {
  const out: EasingConfig[] = [];
  const segs = selectedMultiSegments.value;
  if (segs.size === 0) return out;
  const p = project.value;
  // Index layers by id once — the multi-set can grow large during a wide
  // box-select and a per-key linear scan would be O(segs * groups * circles).
  const layerById = new Map<string, CircleLayer>();
  for (const g of p.groups) for (const l of g.circles) layerById.set(l.id, l);
  for (const key of segs) {
    const { layerId, channel, idx } = parseChannelKey(key);
    const l = layerById.get(layerId);
    if (!l) continue;
    const arr = channel === 'size' ? l.sizeKeyframes : l.posKeyframes;
    const kf = arr[idx];
    if (kf) out.push(kf.easing);
  }
  return out;
}

/** Apply one easing to every multi-selected segment. Single snapshot so
 *  undo restores the prior heterogeneous state in one step. The selection
 *  carries channel tags, so a Position segment and a Size segment in the
 *  same set update only their own channel. */
export function applyEasingToSelectedSegments(easing: EasingConfig): void {
  const segs = selectedMultiSegments.value;
  if (segs.size === 0) return;
  const byLayer = new Map<string, { pos: Set<number>; size: Set<number> }>();
  for (const key of segs) {
    const { layerId, channel, idx } = parseChannelKey(key);
    let s = byLayer.get(layerId);
    if (!s) { s = { pos: new Set(), size: new Set() }; byLayer.set(layerId, s); }
    (channel === 'size' ? s.size : s.pos).add(idx);
  }
  pushSnapshot();
  const p = project.value;
  project.value = {
    ...p,
    groups: p.groups.map(g => ({
      ...g,
      circles: g.circles.map(l => {
        const sets = byLayer.get(l.id);
        if (!sets) return l;
        return {
          ...l,
          posKeyframes:  l.posKeyframes.map((k, i)  => sets.pos.has(i)  ? { ...k, easing } : k),
          sizeKeyframes: l.sizeKeyframes.map((k, i) => sets.size.has(i) ? { ...k, easing } : k),
        };
      }),
    })),
  };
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
    const { layerId, channel, idx } = parseChannelKey(key);
    out.add(kfKey(layerId, channel, idx));
    out.add(kfKey(layerId, channel, idx + 1));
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

  type Target = { layerId: string; channel: Channel; kfIdx: number };
  const targets: Target[] = [];
  for (const key of effectiveMultiKeyframes.value) {
    const { layerId, channel, idx } = parseChannelKey(key);
    targets.push({ layerId, channel, kfIdx: idx });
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
    const arr = t.channel === 'size' ? layer.sizeKeyframes : layer.posKeyframes;
    const kf = arr[t.kfIdx];
    if (!kf) continue;
    resolved.push({ ...t, frame: kf.frame, layerOrder: layerOrder.get(t.layerId) ?? 0 });
  }
  if (resolved.length < 2) return false;

  resolved.sort((a, b) => a.frame - b.frame || a.layerOrder - b.layerOrder);
  const anchor = resolved[0].frame;
  const dur = p.duration;

  // layerId → channel → (originalKfIdx → newFrame). Channels stay
  // independent so dedupe-on-collision happens within a channel only.
  const moves = new Map<string, { pos: Map<number, number>; size: Map<number, number> }>();
  resolved.forEach((r, i) => {
    const target = Math.max(0, Math.min(dur, Math.round(anchor + i * gap)));
    let m = moves.get(r.layerId);
    if (!m) { m = { pos: new Map(), size: new Map() }; moves.set(r.layerId, m); }
    (r.channel === 'size' ? m.size : m.pos).set(r.kfIdx, target);
  });

  pushSnapshot();

  const dedupeAndSort = <T extends { frame: number }>(arr: T[], moves: Map<number, number>): T[] => {
    const byFrame = new Map<number, T>();
    arr.forEach((kf, idx) => {
      const newFrame = moves.get(idx);
      const wasMoved = newFrame !== undefined;
      const next = wasMoved ? { ...kf, frame: newFrame } : kf;
      const existing = byFrame.get(next.frame);
      if (!existing || wasMoved) byFrame.set(next.frame, next);
    });
    return Array.from(byFrame.values()).sort((a, b) => a.frame - b.frame);
  };

  const groups = p.groups.map(g => ({
    ...g,
    circles: g.circles.map(c => {
      const m = moves.get(c.id);
      if (!m) return c;
      return {
        ...c,
        posKeyframes:  dedupeAndSort(c.posKeyframes,  m.pos),
        sizeKeyframes: dedupeAndSort(c.sizeKeyframes, m.size),
      };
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
      const s = interpolateKeyframes(getLayerKeyframes(l), frame);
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
        const kfs = [...getLayerKeyframes(l)];
        const existingIdx = kfs.findIndex(k => k.frame === frame);
        if (existingIdx >= 0) {
          kfs[existingIdx] = { ...kfs[existingIdx], x: nx, y: ny };
        } else {
          const current = interpolateKeyframes(getLayerKeyframes(l), frame);
          kfs.push({
            frame,
            x: nx,
            y: ny,
            radius: current.r,
            easing: { ...DEFAULT_EASING },
          });
          kfs.sort((a, b) => a.frame - b.frame);
        }
        return { ...l, ...splitLegacyKeyframes(kfs) };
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
      const kf = getLayerKeyframes(layer)[kfIdx];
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
          posKeyframes: l.posKeyframes.map((kf, i) => {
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
        const cur = interpolateKeyframes(getLayerKeyframes(l), frame);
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

  const current = interpolateKeyframes(getLayerKeyframes(layer), currentFrame.value);
  setKeyframeAtCurrentFrame(layerId, {
    x: current.x + dx,
    y: current.y + dy,
  });
  return true;
}
