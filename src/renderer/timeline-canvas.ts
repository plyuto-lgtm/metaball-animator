import {
  project, currentFrame, selectedGroupId, selectedLayerId, selectedSegmentIdx,
  showEasingCurves,
  selectedMultiKeyframes, selectedMultiSegments, effectiveMultiKeyframes, effectiveMultiLayers, kfKey, segKey, clearMultiSelection,
  isGroupCollapsedDisplay,
  isLayerBridgesExpanded, selectedBridge, selectBridge, hoveredBridge,
  selectedBridgeSegmentIdx, moveBridgeKeyframe, mergeBridgeKeyframeAt,
  selectedMultiBridgeKeyframes, selectedMultiBridgeSegments, bridgeKfKey, bridgeSegKey, parseBridgeKey,
} from '../model/store';
import { bridgePairKey, zipChannelsToLegacy, splitLegacyKeyframes } from '../model/types';

/** Empty list when a group is collapsed in the UI — keeps the timeline's
 *  track layout in sync with the sidebar so rows stay aligned. The
 *  selected group is always treated as expanded (see store), so a layer
 *  in a "collapsed-by-intent" group still gets a track when the group
 *  is selected. */
function visibleCircles<T extends { id: string; circles: any[] }>(group: T): T['circles'] {
  return isGroupCollapsedDisplay(group.id) ? [] : group.circles;
}
import { scrubTo } from '../model/playback';
import { evaluateEasing } from '../engine/easing';
import { pushSnapshot } from '../model/history';
import { resolvedTheme } from '../model/theme';
import type { CircleLayer } from '../model/types';

/** Foreground-alpha over the current panel background, matching the CSS
 *  `--fg-a-*` tokens so the canvas chrome stays in sync with the panels. */
function fg(a: number): string {
  return resolvedTheme.value === 'light'
    ? `rgba(0,0,0,${a})`
    : `rgba(255,255,255,${a})`;
}

function bg(a: number): string {
  // "Sink" behind something — ie. darker dimmer in dark, lighter dimmer in light
  return resolvedTheme.value === 'light'
    ? `rgba(0,0,0,${a * 0.3})`
    : `rgba(0,0,0,${a})`;
}

/** Accent-alpha overlay. The same orange alpha reads punchier on a
 *  dark panel than on a white one, so we boost the alpha in light mode
 *  so selection/highlight states stay visible instead of washing out. */
function accent(a: number): string {
  const adj = resolvedTheme.value === 'light' ? Math.min(1, a * 1.8) : a;
  return `rgba(255,107,53,${adj})`;
}

export const RULER_HEIGHT = 32;
export const TRACK_HEIGHT_NORMAL = 28;
export const TRACK_HEIGHT_CURVES = 56;
export const GROUP_HEADER_HEIGHT = 30; // matches layer-group-header height in CSS
const DIAMOND_SIZE = 7;
const DEFAULT_PPF = 8;
const MIN_PPF = 2;
const MAX_PPF = 30;
const LEFT_MARGIN = 14; // gap so first diamond at frame 0 is fully visible

/** Shift-held drag-snap step in frames. Tuned so each "tick" of the snap
 *  feels like a beat at the project's frame rate: 30fps → 10 (≈⅓s),
 *  60fps → 20 (≈⅓s), 120fps → 30 (≈¼s, finer because frames pile up
 *  visually at high rates). Anything else falls back to ~fps/3. */
function shiftSnapStep(fps: number): number {
  if (fps >= 120) return 30;
  if (fps >= 60) return 20;
  if (fps >= 30) return 10;
  return Math.max(1, Math.round(fps / 3));
}

const EASING_LABELS: Record<string, string> = {
  'linear': 'LIN',
  'ease-in': 'IN',
  'ease-out': 'OUT',
  'ease-in-out': 'I/O',
  'spring': 'SPR',
  'custom': 'CUS',
};

export class TimelineCanvasRenderer {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  width = 0;
  height = 0;
  dpr = 1;
  scrollX = 0;
  /** Vertical pan of the row area (px). Drives the `trackY -= scrollY`
   *  offset during draw and hit-testing so rows stay aligned with the
   *  sidebar list, which scrolls in lockstep. Set externally by the
   *  sidebar scroll listener; the wheel handler also nudges it and calls
   *  `onScrollYChange` so the sidebar's scrollTop can follow. */
  scrollY = 0;
  /** Invoked when the renderer nudges scrollY itself (wheel over the
   *  canvas). Lets the host component keep the sidebar's scrollTop in
   *  sync without creating a feedback loop. */
  onScrollYChange: ((y: number) => void) | null = null;
  ppf = DEFAULT_PPF; // pixels per frame (zoom level)
  private rafId = 0;
  private didInitialFit = false;

  // Interaction modes
  private mode: 'idle' | 'scrub' | 'drag-kf' | 'drag-seg' | 'box-select' | 'pending-empty' | 'drag-multi' = 'idle';
  private dragKf: {
    groupId: string; layerId: string; origFrame: number; kfIdx: number;
    wallLeft: number; wallRight: number;
    /** When set, drag targets `group.bridges[pairKey]` instead of the layer kfs. */
    pairKey?: string;
  } | null = null;
  private dragSeg: {
    groupId: string; layerId: string; segIdx: number;
    startFrame: number; endFrame: number; anchorX: number;
    wallLeft: number; wallRight: number;
    pairKey?: string;
  } | null = null;
  private boxSelect: { startX: number; startY: number; currentX: number; currentY: number; additive: boolean } | null = null;
  /** Multi-drag state. `targets` is a map layerId → list of {kfIdx, origFrame}
   *  capturing the original frame of every keyframe that should move together.
   *  Adjacent-segment shared endpoints are deduped via the Set-building step. */
  private dragMulti: {
    anchorX: number;
    targets: Map<string, { kfIdx: number; origFrame: number }[]>;
    /** Parallel map for bridge-keyframe targets, keyed `${groupId}|${pairKey}`. */
    bridgeTargets: Map<string, { kfIdx: number; origFrame: number }[]>;
    minDelta: number;
    maxDelta: number;
    lastDelta: number;
  } | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.resize();
    this.bindEvents();
    this.start();
  }

  resize(): void {
    this.dpr = window.devicePixelRatio || 1;
    const rect = this.canvas.getBoundingClientRect();
    this.width = rect.width;
    this.height = rect.height;
    const pxW = Math.round(this.width * this.dpr);
    const pxH = Math.round(this.height * this.dpr);
    // Guard: assignment clears the pixel buffer. Only touch when the
    // size actually changed, and redraw immediately so there's no
    // visible blank frame.
    const changed = this.canvas.width !== pxW || this.canvas.height !== pxH;
    if (this.canvas.width !== pxW) this.canvas.width = pxW;
    if (this.canvas.height !== pxH) this.canvas.height = pxH;

    // Keep zoom/scroll consistent with the new viewport width: at the
    // first non-zero measurement, snap ppf to the fit-to-view minimum
    // so the user sees the whole timeline without a scrollbar. On
    // subsequent resizes just clamp — don't fight the user's zoom.
    if (this.width > 0) {
      const minPpf = this.minPpf();
      if (!this.didInitialFit) {
        this.ppf = minPpf;
        this.scrollX = 0;
        this.didInitialFit = true;
      } else if (this.ppf < minPpf) {
        this.ppf = minPpf;
      }
      this.scrollX = this.clampScroll(this.scrollX);
    }

    if (changed) this.render();
  }

  /** Pixels-per-frame at which the full project duration just fits in
   *  the current timeline width (minus a small right gap for breathing
   *  room). Zooming out past this point would create empty scrollable
   *  space, so we clamp here. */
  private minPpf(): number {
    const duration = Math.max(1, project.value.duration);
    return Math.max(MIN_PPF, (this.width - LEFT_MARGIN - 60) / duration);
  }

  /** Max valid scrollX. When zoomed in (timeline overflows the
   *  viewport) we allow a bit of overscroll past the last frame so the
   *  rightmost keyframes aren't pinned to the edge. At fit-zoom the
   *  timeline matches the viewport exactly and we disallow any scroll
   *  — otherwise "max zoom out" would still show a scrollable gap. */
  private clampScroll(v: number): number {
    const duration = project.value.duration;
    const timelineW = duration * this.ppf + LEFT_MARGIN;
    const overscroll = timelineW > this.width ? this.width * 0.25 : 0;
    const maxScroll = Math.max(0, timelineW + overscroll - this.width);
    return Math.max(0, Math.min(maxScroll, v));
  }

  /** Total height of the row area (group headers + layer tracks), used
   *  to bound vertical scroll and to share a max with the sidebar. */
  contentHeight(): number {
    const trackH = showEasingCurves.value ? TRACK_HEIGHT_CURVES : TRACK_HEIGHT_NORMAL;
    let h = 0;
    for (const group of project.value.groups) {
      let layerRows = 0;
      for (const layer of visibleCircles(group)) {
        layerRows += 1;
        if (isLayerBridgesExpanded(group.id, layer.id)) {
          const targets = layer.relation.targets.filter(tid => group.circles.some(c => c.id === tid));
          layerRows += targets.length;
        }
      }
      h += GROUP_HEADER_HEIGHT + layerRows * trackH;
    }
    return h;
  }

  /** Clamp Y scroll to [0, contentHeight - viewportHeight]. The track
   *  viewport is the canvas minus the ruler. */
  clampScrollY(v: number): number {
    const viewH = Math.max(0, this.height - RULER_HEIGHT);
    const maxY = Math.max(0, this.contentHeight() - viewH);
    return Math.max(0, Math.min(maxY, v));
  }

  destroy(): void {
    cancelAnimationFrame(this.rafId);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('wheel', this.onWheel);
  }

  private bindEvents(): void {
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
  }

  private xToFrame(x: number): number {
    return Math.max(0, Math.round((x - LEFT_MARGIN + this.scrollX) / this.ppf));
  }

  private frameToX(frame: number): number {
    return LEFT_MARGIN + frame * this.ppf - this.scrollX;
  }

  // ─── Pointer Events ───

  private onPointerDown = (e: PointerEvent): void => {
    const x = e.offsetX, y = e.offsetY;

    // Ruler → scrub
    if (y < RULER_HEIGHT) {
      this.mode = 'scrub';
      scrubTo(this.xToFrame(x));
      this.canvas.setPointerCapture(e.pointerId);
      return;
    }

    // ── Bridge keyframe hit → select + start drag (parity with layer kf drag). ──
    if (!e.shiftKey) {
      const bHit = this.hitTestBridgeKeyframe(x, y);
      if (bHit) {
        selectBridge(bHit.groupId, bHit.pairKey);
        selectedBridgeSegmentIdx.value = null;
        scrubTo(bHit.frame);
        const group = project.value.groups.find(g => g.id === bHit.groupId);
        const arr = group?.bridges?.[bHit.pairKey] ?? [];
        let wallLeft = 0;
        if (bHit.kfIdx > 0) wallLeft = arr[bHit.kfIdx - 1].frame;
        let wallRight = project.value.duration - 1;
        if (bHit.kfIdx < arr.length - 1) wallRight = arr[bHit.kfIdx + 1].frame;
        pushSnapshot();
        this.mode = 'drag-kf';
        this.dragKf = {
          groupId: bHit.groupId, layerId: '', pairKey: bHit.pairKey,
          origFrame: bHit.frame, kfIdx: bHit.kfIdx, wallLeft, wallRight,
        };
        this.canvas.setPointerCapture(e.pointerId);
        return;
      }
      // Bridge segment hit → select + start segment drag.
      const bsHit = this.hitTestBridgeSegment(x, y);
      if (bsHit) {
        selectBridge(bsHit.groupId, bsHit.pairKey);
        selectedBridgeSegmentIdx.value = bsHit.segIdx;
        const group = project.value.groups.find(g => g.id === bsHit.groupId);
        const arr = group?.bridges?.[bsHit.pairKey] ?? [];
        const kf = arr[bsHit.segIdx];
        const nextKf = arr[bsHit.segIdx + 1];
        if (kf && nextKf) {
          let wallLeft = 0;
          if (bsHit.segIdx > 0) wallLeft = arr[bsHit.segIdx - 1].frame;
          let wallRight = project.value.duration - 1;
          if (bsHit.segIdx + 2 < arr.length) wallRight = arr[bsHit.segIdx + 2].frame;
          pushSnapshot();
          this.mode = 'drag-seg';
          this.dragSeg = {
            groupId: bsHit.groupId, layerId: '', pairKey: bsHit.pairKey,
            segIdx: bsHit.segIdx, startFrame: kf.frame, endFrame: nextKf.frame,
            anchorX: x, wallLeft, wallRight,
          };
          this.canvas.setPointerCapture(e.pointerId);
        }
        return;
      }
    }

    // ── Shift-modified clicks handle multi-selection separately ──
    // Shift+click on a keyframe/segment toggles it in the multi-select set;
    // shift+click on empty area starts an additive rubber-band box-select.
    if (e.shiftKey) {
      // Seed the multi sets from the current single selection if they're
      // empty. The natural workflow is "click one, shift-click another" —
      // without seeding, the first click would be lost when the second
      // arrives, so the user would have to know to start with shift+click.
      this.seedMultiFromSingleSelection();

      const segHit = this.hitTestSegment(x, y);
      if (segHit) {
        const key = segKey(segHit.layerId, segHit.segmentIdx);
        const s = new Set(selectedMultiSegments.value);
        const k = new Set(selectedMultiKeyframes.value);
        const kA = kfKey(segHit.layerId, segHit.segmentIdx);
        const kB = kfKey(segHit.layerId, segHit.segmentIdx + 1);
        if (s.has(key)) {
          s.delete(key);
          // Drop boundary kfs only if no other selected segment on this layer
          // shares them — keeps layer promotion in effectiveMultiLayers consistent.
          const stillNeedsA = s.has(segKey(segHit.layerId, segHit.segmentIdx - 1));
          const stillNeedsB = s.has(segKey(segHit.layerId, segHit.segmentIdx + 1));
          if (!stillNeedsA) k.delete(kA);
          if (!stillNeedsB) k.delete(kB);
        } else {
          s.add(key);
          k.add(kA);
          k.add(kB);
        }
        selectedMultiSegments.value = s;
        selectedMultiKeyframes.value = k;
        return;
      }
      const kfHit = this.hitTestKeyframe(x, y);
      if (kfHit) {
        const key = kfKey(kfHit.layerId, kfHit.kfIdx);
        const s = new Set(selectedMultiKeyframes.value);
        if (s.has(key)) s.delete(key); else s.add(key);
        selectedMultiKeyframes.value = s;
        return;
      }
      // Bridge segment / keyframe shift+click — same toggle pattern as
      // layer rows but writing into the bridge multi sets.
      const bSegHit = this.hitTestBridgeSegment(x, y);
      if (bSegHit) {
        const key = bridgeSegKey(bSegHit.groupId, bSegHit.pairKey, bSegHit.segIdx);
        const s = new Set(selectedMultiBridgeSegments.value);
        const k = new Set(selectedMultiBridgeKeyframes.value);
        const kA = bridgeKfKey(bSegHit.groupId, bSegHit.pairKey, bSegHit.segIdx);
        const kB = bridgeKfKey(bSegHit.groupId, bSegHit.pairKey, bSegHit.segIdx + 1);
        if (s.has(key)) {
          s.delete(key);
          const stillNeedsA = s.has(bridgeSegKey(bSegHit.groupId, bSegHit.pairKey, bSegHit.segIdx - 1));
          const stillNeedsB = s.has(bridgeSegKey(bSegHit.groupId, bSegHit.pairKey, bSegHit.segIdx + 1));
          if (!stillNeedsA) k.delete(kA);
          if (!stillNeedsB) k.delete(kB);
        } else {
          s.add(key); k.add(kA); k.add(kB);
        }
        selectedMultiBridgeSegments.value = s;
        selectedMultiBridgeKeyframes.value = k;
        return;
      }
      const bKfHit = this.hitTestBridgeKeyframe(x, y);
      if (bKfHit) {
        const key = bridgeKfKey(bKfHit.groupId, bKfHit.pairKey, bKfHit.kfIdx);
        const s = new Set(selectedMultiBridgeKeyframes.value);
        if (s.has(key)) s.delete(key); else s.add(key);
        selectedMultiBridgeKeyframes.value = s;
        return;
      }
      // Empty area → rubber-band box (additive — keep existing selection)
      this.mode = 'box-select';
      this.boxSelect = { startX: x, startY: y, currentX: x, currentY: y, additive: true };
      this.canvas.setPointerCapture(e.pointerId);
      return;
    }

    // ── Multi-drag: if the pointer-down hit a keyframe/segment that is
    // already part of the multi-select set, drag the whole set together
    // instead of collapsing to a single-item selection. ──
    const segHitForMulti = this.hitTestSegment(x, y);
    const kfHitForMulti = segHitForMulti ? null : this.hitTestKeyframe(x, y);
    const bSegHitForMulti = (!segHitForMulti && !kfHitForMulti) ? this.hitTestBridgeSegment(x, y) : null;
    const bKfHitForMulti = (!segHitForMulti && !kfHitForMulti && !bSegHitForMulti) ? this.hitTestBridgeKeyframe(x, y) : null;
    const multiKfs = selectedMultiKeyframes.value;
    const multiSegs = selectedMultiSegments.value;
    const multiBKfs = selectedMultiBridgeKeyframes.value;
    const multiBSegs = selectedMultiBridgeSegments.value;
    const hitInMultiKf = kfHitForMulti && multiKfs.has(kfKey(kfHitForMulti.layerId, kfHitForMulti.kfIdx));
    const hitInMultiSeg = segHitForMulti && multiSegs.has(segKey(segHitForMulti.layerId, segHitForMulti.segmentIdx));
    const hitInMultiBKf = bKfHitForMulti && multiBKfs.has(bridgeKfKey(bKfHitForMulti.groupId, bKfHitForMulti.pairKey, bKfHitForMulti.kfIdx));
    const hitInMultiBSeg = bSegHitForMulti && multiBSegs.has(bridgeSegKey(bSegHitForMulti.groupId, bSegHitForMulti.pairKey, bSegHitForMulti.segIdx));
    if (hitInMultiKf || hitInMultiSeg || hitInMultiBKf || hitInMultiBSeg) {
      const { layers, bridges } = this.collectMultiDragTargets();
      if (layers.size > 0 || bridges.size > 0) {
        const duration = project.value.duration;
        let minDelta = -Infinity, maxDelta = Infinity;
        for (const group of project.value.groups) {
          for (const layer of group.circles) {
            const layerTargets = layers.get(layer.id);
            if (!layerTargets) continue;
            const selIdxSet = new Set(layerTargets.map(t => t.kfIdx));
            for (const t of layerTargets) {
              let wallLeft = 0;
              for (let j = t.kfIdx - 1; j >= 0; j--) {
                if (!selIdxSet.has(j)) { wallLeft = zipChannelsToLegacy(layer)[j].frame; break; }
              }
              let wallRight = duration - 1;
              for (let j = t.kfIdx + 1; j < zipChannelsToLegacy(layer).length; j++) {
                if (!selIdxSet.has(j)) { wallRight = zipChannelsToLegacy(layer)[j].frame; break; }
              }
              const lo = wallLeft - t.origFrame;
              const hi = wallRight - t.origFrame;
              if (lo > minDelta) minDelta = lo;
              if (hi < maxDelta) maxDelta = hi;
            }
          }
        }
        for (const [k, list] of bridges) {
          const sep = k.indexOf('|');
          const groupId = k.slice(0, sep);
          const pairKey = k.slice(sep + 1);
          const group = project.value.groups.find(g => g.id === groupId);
          const arr = group?.bridges?.[pairKey] ?? [];
          const selIdxSet = new Set(list.map(t => t.kfIdx));
          for (const t of list) {
            let wallLeft = 0;
            for (let j = t.kfIdx - 1; j >= 0; j--) {
              if (!selIdxSet.has(j)) { wallLeft = arr[j].frame; break; }
            }
            let wallRight = duration - 1;
            for (let j = t.kfIdx + 1; j < arr.length; j++) {
              if (!selIdxSet.has(j)) { wallRight = arr[j].frame; break; }
            }
            const lo = wallLeft - t.origFrame;
            const hi = wallRight - t.origFrame;
            if (lo > minDelta) minDelta = lo;
            if (hi < maxDelta) maxDelta = hi;
          }
        }
        if (!isFinite(minDelta)) minDelta = 0;
        if (!isFinite(maxDelta)) maxDelta = 0;

        pushSnapshot();
        this.mode = 'drag-multi';
        this.dragMulti = {
          anchorX: x,
          targets: layers,
          bridgeTargets: bridges,
          minDelta,
          maxDelta,
          lastDelta: 0,
        };
        this.canvas.setPointerCapture(e.pointerId);
        return;
      }
    }

    // Plain click (no shift) on anything NOT in the multi-set clears the
    // multi-selection so users can always "reset" by clicking a single item.
    clearMultiSelection();

    // Segment first — uses 0.3-frame buffer from each diamond end,
    // so clicking on a diamond (frame distance < 0.3) falls through to keyframe hit
    const segHit = segHitForMulti;
    if (segHit) {
      selectedBridge.value = null;
      selectedBridgeSegmentIdx.value = null;
      selectedGroupId.value = segHit.groupId;
      selectedLayerId.value = segHit.layerId;
      selectedSegmentIdx.value = segHit.segmentIdx;

      // Start segment drag
      const group = project.value.groups.find(g => g.id === segHit.groupId);
      const layer = group?.circles.find(c => c.id === segHit.layerId);
      if (layer) {
        pushSnapshot();
        const kf = zipChannelsToLegacy(layer)[segHit.segmentIdx];
        const nextKf = zipChannelsToLegacy(layer)[segHit.segmentIdx + 1];
        // Find walls: nearest keyframes outside the segment
        let wallLeft = 0;
        for (let i = segHit.segmentIdx - 1; i >= 0; i--) {
          wallLeft = zipChannelsToLegacy(layer)[i].frame;
          break;
        }
        let wallRight = project.value.duration - 1;
        for (let i = segHit.segmentIdx + 2; i < zipChannelsToLegacy(layer).length; i++) {
          wallRight = zipChannelsToLegacy(layer)[i].frame;
          break;
        }
        this.mode = 'drag-seg';
        this.dragSeg = {
          groupId: segHit.groupId,
          layerId: segHit.layerId,
          segIdx: segHit.segmentIdx,
          startFrame: kf.frame,
          endFrame: nextKf.frame,
          anchorX: x,
          wallLeft,
          wallRight,
        };
        this.canvas.setPointerCapture(e.pointerId);
      }
      return;
    }

    // Keyframe diamond → select + start drag
    const kfHit = this.hitTestKeyframe(x, y);
    if (kfHit) {
      selectedBridge.value = null;
      selectedBridgeSegmentIdx.value = null;
      selectedGroupId.value = kfHit.groupId;
      selectedLayerId.value = kfHit.layerId;
      selectedSegmentIdx.value = null;
      scrubTo(kfHit.frame);

      // Start drag mode. Compute walls = neighbor keyframes (or 0 / duration-1
      // as floor/ceiling). Dragged keyframe can reach a wall exactly but not
      // pass it; on drop, landing on a neighbor-wall removes that neighbor
      // (merge). Mirrors the segment-drag behavior.
      const group = project.value.groups.find(g => g.id === kfHit.groupId);
      const layer = group?.circles.find(c => c.id === kfHit.layerId);
      if (!layer) return;
      let wallLeft = 0;
      for (let i = kfHit.kfIdx - 1; i >= 0; i--) {
        wallLeft = zipChannelsToLegacy(layer)[i].frame;
        break;
      }
      let wallRight = project.value.duration - 1;
      for (let i = kfHit.kfIdx + 1; i < zipChannelsToLegacy(layer).length; i++) {
        wallRight = zipChannelsToLegacy(layer)[i].frame;
        break;
      }

      pushSnapshot();
      this.mode = 'drag-kf';
      this.dragKf = {
        groupId: kfHit.groupId,
        layerId: kfHit.layerId,
        origFrame: kfHit.frame,
        kfIdx: kfHit.kfIdx,
        wallLeft,
        wallRight,
      };
      this.canvas.setPointerCapture(e.pointerId);
      return;
    }

    // Empty area → pending: click-to-scrub OR drag-to-box-select.
    // We decide on first meaningful pointer movement in onPointerMove.
    this.mode = 'pending-empty';
    this.boxSelect = { startX: x, startY: y, currentX: x, currentY: y, additive: false };
    this.canvas.setPointerCapture(e.pointerId);
  };

  /** When the user begins building a multi-selection by shift-clicking a
   *  second target, the first single-clicked kf/segment must already be in
   *  the multi sets — otherwise the natural "click, then shift-click"
   *  workflow silently drops the first item. This seeds the appropriate
   *  multi set from the current single-selection state, but only when the
   *  multi sets are empty (so we don't clobber a deliberate selection). */
  private seedMultiFromSingleSelection(): void {
    if (selectedMultiKeyframes.value.size > 0 || selectedMultiSegments.value.size > 0
        || selectedMultiBridgeKeyframes.value.size > 0 || selectedMultiBridgeSegments.value.size > 0) return;
    // Seed from a single bridge segment selection — mirror the layer path.
    const sb = selectedBridge.value;
    const bSegIdx = selectedBridgeSegmentIdx.value;
    if (sb && bSegIdx !== null) {
      const segs = new Set<string>();
      const kfs = new Set<string>();
      segs.add(bridgeSegKey(sb.groupId, sb.pairKey, bSegIdx));
      kfs.add(bridgeKfKey(sb.groupId, sb.pairKey, bSegIdx));
      kfs.add(bridgeKfKey(sb.groupId, sb.pairKey, bSegIdx + 1));
      selectedMultiBridgeSegments.value = segs;
      selectedMultiBridgeKeyframes.value = kfs;
      return;
    }
    const lid = selectedLayerId.value;
    if (!lid) return;
    const segIdx = selectedSegmentIdx.value;
    if (segIdx !== null) {
      const s = new Set<string>();
      s.add(segKey(lid, segIdx));
      selectedMultiSegments.value = s;
      // Seed boundary keyframes too — effectiveMultiLayers promotes layers
      // whose keyframes are selected, so shift+click on segments across items
      // matches marquee behavior (items light up in the sidebar).
      const k = new Set<string>();
      k.add(kfKey(lid, segIdx));
      k.add(kfKey(lid, segIdx + 1));
      selectedMultiKeyframes.value = k;
      return;
    }
    // No segment selected — see if there's a kf at the current frame on
    // the selected layer (set by the most recent kf single-click).
    const frame = currentFrame.value;
    for (const g of project.value.groups) {
      const layer = g.circles.find(c => c.id === lid);
      if (!layer) continue;
      const idx = zipChannelsToLegacy(layer).findIndex(k => k.frame === frame);
      if (idx >= 0) {
        const s = new Set<string>();
        s.add(kfKey(lid, idx));
        selectedMultiKeyframes.value = s;
      }
      return;
    }
  }

  /** Expand the current multi-selection (keyframes + segments) into a flat
   *  per-layer list of keyframe indices to move together. Segments
   *  contribute BOTH of their endpoint keyframes, deduped against direct
   *  keyframe selections so shared endpoints only move once. */
  private collectMultiDragTargets(): { layers: Map<string, { kfIdx: number; origFrame: number }[]>; bridges: Map<string, { kfIdx: number; origFrame: number }[]> } {
    const pairs = new Map<string, Set<number>>();
    const addPair = (layerId: string, kfIdx: number) => {
      let s = pairs.get(layerId);
      if (!s) { s = new Set(); pairs.set(layerId, s); }
      s.add(kfIdx);
    };
    for (const key of selectedMultiKeyframes.value) {
      const [layerId, idxStr] = key.split(':');
      addPair(layerId, parseInt(idxStr, 10));
    }
    for (const key of selectedMultiSegments.value) {
      const [layerId, idxStr] = key.split(':');
      const segIdx = parseInt(idxStr, 10);
      addPair(layerId, segIdx);
      addPair(layerId, segIdx + 1);
    }
    const layers = new Map<string, { kfIdx: number; origFrame: number }[]>();
    for (const group of project.value.groups) {
      for (const layer of group.circles) {
        const s = pairs.get(layer.id);
        if (!s) continue;
        const list: { kfIdx: number; origFrame: number }[] = [];
        for (const kfIdx of s) {
          const kf = zipChannelsToLegacy(layer)[kfIdx];
          if (kf) list.push({ kfIdx, origFrame: kf.frame });
        }
        if (list.length) layers.set(layer.id, list);
      }
    }

    // Bridge targets keyed `${groupId}|${pairKey}`.
    const bridgePairs = new Map<string, Set<number>>();
    const addBridge = (groupId: string, pairKey: string, kfIdx: number) => {
      const k = `${groupId}|${pairKey}`;
      let s = bridgePairs.get(k);
      if (!s) { s = new Set(); bridgePairs.set(k, s); }
      s.add(kfIdx);
    };
    for (const key of selectedMultiBridgeKeyframes.value) {
      const { groupId, pairKey, idx } = parseBridgeKey(key);
      addBridge(groupId, pairKey, idx);
    }
    for (const key of selectedMultiBridgeSegments.value) {
      const { groupId, pairKey, idx } = parseBridgeKey(key);
      addBridge(groupId, pairKey, idx);
      addBridge(groupId, pairKey, idx + 1);
    }
    const bridges = new Map<string, { kfIdx: number; origFrame: number }[]>();
    for (const [k, set] of bridgePairs) {
      const sep = k.indexOf('|');
      const groupId = k.slice(0, sep);
      const pairKey = k.slice(sep + 1);
      const group = project.value.groups.find(g => g.id === groupId);
      const arr = group?.bridges?.[pairKey] ?? [];
      const list: { kfIdx: number; origFrame: number }[] = [];
      for (const kfIdx of set) {
        const kf = arr[kfIdx];
        if (kf) list.push({ kfIdx, origFrame: kf.frame });
      }
      if (list.length) bridges.set(k, list);
    }
    return { layers, bridges };
  }

  private onPointerMove = (e: PointerEvent): void => {
    if (this.mode === 'pending-empty' && this.boxSelect) {
      const dx = Math.abs(e.offsetX - this.boxSelect.startX);
      const dy = Math.abs(e.offsetY - this.boxSelect.startY);
      if (dx > 4 || dy > 4) {
        // Promote to a fresh (non-additive) box-select.
        this.mode = 'box-select';
        clearMultiSelection();
        this.boxSelect.currentX = e.offsetX;
        this.boxSelect.currentY = e.offsetY;
      }
    } else if (this.mode === 'scrub') {
      scrubTo(this.xToFrame(e.offsetX));
    } else if (this.mode === 'drag-kf' && this.dragKf) {
      const newFrame = Math.max(0, this.xToFrame(e.offsetX));
      this.moveKeyframe(this.dragKf, newFrame, e.shiftKey);
    } else if (this.mode === 'drag-seg' && this.dragSeg) {
      this.moveSegment(e.offsetX, e.shiftKey);
    } else if (this.mode === 'drag-multi' && this.dragMulti) {
      this.moveMulti(e.offsetX, e.shiftKey);
    } else if (this.mode === 'box-select' && this.boxSelect) {
      this.boxSelect.currentX = e.offsetX;
      this.boxSelect.currentY = e.offsetY;
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (this.mode === 'pending-empty') {
      // No meaningful drag happened → treat as a plain click: clear
      // selection state and scrub to the clicked frame.
      clearMultiSelection();
      selectedBridge.value = null;
      selectedBridgeSegmentIdx.value = null;
      selectedSegmentIdx.value = null;
      selectedLayerId.value = null;
      scrubTo(this.xToFrame(e.offsetX));
    } else if (this.mode === 'drag-seg') {
      this.finalizeSegmentDrag();
    } else if (this.mode === 'drag-kf') {
      this.finalizeKeyframeDrag();
    } else if (this.mode === 'drag-multi') {
      this.finalizeMultiDrag();
    } else if (this.mode === 'box-select') {
      this.finalizeBoxSelect();
    }
    this.mode = 'idle';
    this.dragKf = null;
    this.dragSeg = null;
    this.dragMulti = null;
    this.boxSelect = null;
  };

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();

    if (e.ctrlKey || e.metaKey) {
      // Zoom: Cmd/Ctrl + scroll
      const mouseX = e.offsetX;
      const frameAtMouse = this.xToFrame(mouseX);
      const zoomFactor = e.deltaY > 0 ? 0.9 : 1.1;
      this.ppf = Math.max(this.minPpf(), Math.min(MAX_PPF, this.ppf * zoomFactor));
      // Keep the frame under the cursor stable, then clamp so we never
      // reveal empty space past frame 0 or frame duration at low zooms.
      this.scrollX = this.clampScroll(frameAtMouse * this.ppf + LEFT_MARGIN - mouseX);
      return;
    }

    if (e.shiftKey) {
      // Shift+wheel → pan timeline X using either axis. Lets mouse-wheel
      // users (who only emit deltaY) still pan the timeline horizontally
      // without claiming the plain-scroll direction.
      this.scrollX = this.clampScroll(this.scrollX + e.deltaX + e.deltaY);
      return;
    }

    // Plain scroll — deltaX pans timeline X, deltaY scrolls the row list
    // vertically in sync with the sidebar so rows stay attached to their
    // labels. Only actually consume deltaY if there's somewhere to go; if
    // content fits the viewport, fall through to horizontal pan so the
    // old mouse-wheel behaviour doesn't regress when there's no overflow.
    if (e.deltaX !== 0) {
      this.scrollX = this.clampScroll(this.scrollX + e.deltaX);
    }
    if (e.deltaY !== 0) {
      const viewH = Math.max(0, this.height - RULER_HEIGHT);
      const maxY = Math.max(0, this.contentHeight() - viewH);
      if (maxY > 0) {
        const nextY = this.clampScrollY(this.scrollY + e.deltaY);
        if (nextY !== this.scrollY) {
          this.scrollY = nextY;
          this.onScrollYChange?.(nextY);
        }
      } else {
        // No vertical overflow — preserve the legacy "deltaY pans X"
        // convenience so mouse-wheel users can still scrub the timeline.
        this.scrollX = this.clampScroll(this.scrollX + e.deltaY);
      }
    }
  };

  // ─── Keyframe Dragging ───

  private moveKeyframe(
    drag: { groupId: string; layerId: string; origFrame: number; kfIdx: number; wallLeft: number; wallRight: number; pairKey?: string },
    newFrame: number,
    shiftSnap: boolean,
  ): void {
    const p = project.value;
    // Shift held → snap the move to a coarse step keyed off project fps,
    // so users can land on round multiples without sub-frame fiddling.
    // Snap operates on the delta from the original position so the drag
    // stays "sticky" to a grid relative to where the kf started.
    if (shiftSnap) {
      const step = shiftSnapStep(p.fps);
      const delta = newFrame - drag.origFrame;
      newFrame = drag.origFrame + Math.round(delta / step) * step;
    }
    // Clamp within the neighbor walls. Equal-frame with a wall is allowed —
    // that's the "landed on neighbor" state that finalizeKeyframeDrag will
    // resolve into a merge on drop.
    const clampedFrame = Math.max(drag.wallLeft, Math.min(drag.wallRight, newFrame));

    if (drag.pairKey) {
      moveBridgeKeyframe(drag.groupId, drag.pairKey, drag.kfIdx, clampedFrame);
    } else {
      project.value = {
        ...p,
        groups: p.groups.map(g => {
          if (g.id !== drag.groupId) return g;
          const patchLayer = (l: CircleLayer): CircleLayer => {
            if (l.id !== drag.layerId) return l;
            // No sort needed — walls guarantee the dragged keyframe stays
            // between its neighbors, so relative order is preserved and
            // drag.kfIdx remains valid throughout the drag.
            const kfs = zipChannelsToLegacy(l).map((k, i) =>
              i === drag.kfIdx ? { ...k, frame: clampedFrame } : k
            );
            return { ...l, ...splitLegacyKeyframes(kfs) };
          };
          return { ...g, circles: g.circles.map(c => patchLayer(c)) };
        }),
      };
    }

    // Move playhead to follow the dragged keyframe
    scrubTo(clampedFrame);
  }

  /** On drop: if the dragged keyframe landed exactly on a neighbor (wall),
   *  remove that neighbor — same merge behavior as segment drag. */
  private finalizeKeyframeDrag(): void {
    const drag = this.dragKf;
    if (!drag) return;

    const p = project.value;
    const group = p.groups.find(g => g.id === drag.groupId);
    if (!group) return;

    if (drag.pairKey) {
      const arr = group.bridges?.[drag.pairKey] ?? [];
      const cur = arr[drag.kfIdx];
      if (!cur) return;
      const onLeftWall = cur.frame === drag.wallLeft && drag.wallLeft > 0;
      const onRightWall = cur.frame === drag.wallRight && drag.wallRight < p.duration - 1;
      if (onLeftWall) mergeBridgeKeyframeAt(drag.groupId, drag.pairKey, drag.kfIdx, drag.wallLeft);
      else if (onRightWall) mergeBridgeKeyframeAt(drag.groupId, drag.pairKey, drag.kfIdx, drag.wallRight);
      return;
    }

    const layer = group.circles.find(c => c.id === drag.layerId);
    if (!layer) return;
    const currentKf = zipChannelsToLegacy(layer)[drag.kfIdx];
    if (!currentKf) return;
    const currentFrame = currentKf.frame;

    // Only merge against a real neighbor keyframe (wall > 0 means there was
    // a prev keyframe; wall < duration-1 means there was a next keyframe).
    const onLeftWall = currentFrame === drag.wallLeft && drag.wallLeft > 0;
    const onRightWall = currentFrame === drag.wallRight && drag.wallRight < p.duration - 1;
    if (!onLeftWall && !onRightWall) return;

    project.value = {
      ...p,
      groups: p.groups.map(g => {
        if (g.id !== drag.groupId) return g;
        return {
          ...g,
          circles: g.circles.map(l => {
            if (l.id !== drag.layerId) return l;
            const kfs = zipChannelsToLegacy(l).filter((k, i) => {
              // Drop the neighbor-at-wall that was overridden by the dragged keyframe
              if (onLeftWall && i !== drag.kfIdx && k.frame === drag.wallLeft) return false;
              if (onRightWall && i !== drag.kfIdx && k.frame === drag.wallRight) return false;
              return true;
            });
            return { ...l, ...splitLegacyKeyframes(kfs) };
          }),
        };
      }),
    };
  }

  // ─── Segment Dragging ───

  private moveSegment(mouseX: number, shiftSnap: boolean): void {
    const seg = this.dragSeg!;
    let deltaFrames = Math.round((mouseX - seg.anchorX) / this.ppf);
    if (shiftSnap) {
      const step = shiftSnapStep(project.value.fps);
      deltaFrames = Math.round(deltaFrames / step) * step;
    }
    if (deltaFrames === 0) return;

    // Clamp: segment start can't go below wallLeft, segment end can't go above wallRight
    const minDelta = seg.wallLeft - seg.startFrame;
    const maxDelta = seg.wallRight - seg.endFrame;
    const clampedDelta = Math.max(minDelta, Math.min(maxDelta, deltaFrames));
    if (clampedDelta === 0) return;

    const newStart = seg.startFrame + clampedDelta;
    const newEnd = seg.endFrame + clampedDelta;

    const p = project.value;
    if (seg.pairKey) {
      project.value = {
        ...p,
        groups: p.groups.map(g => {
          if (g.id !== seg.groupId) return g;
          const arr = (g.bridges?.[seg.pairKey!] ?? []).slice();
          if (arr[seg.segIdx] && arr[seg.segIdx + 1]) {
            arr[seg.segIdx] = { ...arr[seg.segIdx], frame: newStart };
            arr[seg.segIdx + 1] = { ...arr[seg.segIdx + 1], frame: newEnd };
          }
          return { ...g, bridges: { ...(g.bridges ?? {}), [seg.pairKey!]: arr } };
        }),
      };
    } else {
      project.value = {
        ...p,
        groups: p.groups.map(g => {
          if (g.id !== seg.groupId) return g;
          return {
            ...g,
            circles: g.circles.map(l => {
              if (l.id !== seg.layerId) return l;
              const kfs = [...zipChannelsToLegacy(l)];
              kfs[seg.segIdx] = { ...kfs[seg.segIdx], frame: newStart };
              kfs[seg.segIdx + 1] = { ...kfs[seg.segIdx + 1], frame: newEnd };
              return { ...l, ...splitLegacyKeyframes(kfs) };
            }),
          };
        }),
      };
    }

    seg.anchorX += clampedDelta * this.ppf;
    seg.startFrame = newStart;
    seg.endFrame = newEnd;
  }

  /** On drop: if segment landed on a neighbor, remove that neighbor */
  private finalizeSegmentDrag(): void {
    const seg = this.dragSeg;
    if (!seg) return;

    const p = project.value;
    const startOnWall = seg.startFrame === seg.wallLeft && seg.wallLeft > 0;
    const endOnWall = seg.endFrame === seg.wallRight && seg.wallRight < p.duration - 1;
    if (!startOnWall && !endOnWall) return;

    if (seg.pairKey) {
      project.value = {
        ...p,
        groups: p.groups.map(g => {
          if (g.id !== seg.groupId) return g;
          const arr = (g.bridges?.[seg.pairKey!] ?? []).filter((k, i) => {
            if (startOnWall && i !== seg.segIdx && k.frame === seg.wallLeft) return false;
            if (endOnWall && i !== seg.segIdx + 1 && k.frame === seg.wallRight) return false;
            return true;
          });
          return { ...g, bridges: { ...(g.bridges ?? {}), [seg.pairKey!]: arr } };
        }),
      };
      return;
    }

    project.value = {
      ...p,
      groups: p.groups.map(g => {
        if (g.id !== seg.groupId) return g;
        return {
          ...g,
          circles: g.circles.map(l => {
            if (l.id !== seg.layerId) return l;
            const kfs = zipChannelsToLegacy(l).filter((k, i) => {
              // Remove the wall keyframe that was overridden (not part of the segment)
              if (startOnWall && i !== seg.segIdx && k.frame === seg.wallLeft) return false;
              if (endOnWall && i !== seg.segIdx + 1 && k.frame === seg.wallRight) return false;
              return true;
            });
            return { ...l, ...splitLegacyKeyframes(kfs) };
          }),
        };
      }),
    };
  }

  // ─── Multi Drag ───

  /** Translate every keyframe in the multi-set by the same frame delta,
   *  clamped so no keyframe escapes [0, duration-1]. Segments' endpoint
   *  keyframes are included via collectMultiDragTargets(), so segments and
   *  keyframes move together naturally. */
  private moveMulti(mouseX: number, shiftSnap: boolean): void {
    const m = this.dragMulti!;
    let rawDelta = Math.round((mouseX - m.anchorX) / this.ppf);
    if (shiftSnap) {
      const step = shiftSnapStep(project.value.fps);
      rawDelta = Math.round(rawDelta / step) * step;
    }
    const delta = Math.max(m.minDelta, Math.min(m.maxDelta, rawDelta));
    if (delta === m.lastDelta) return;
    m.lastDelta = delta;

    const p = project.value;
    project.value = {
      ...p,
      groups: p.groups.map(g => {
        const nextBridges: typeof g.bridges = g.bridges ? { ...g.bridges } : undefined;
        if (m.bridgeTargets.size > 0 && nextBridges) {
          for (const [k, list] of m.bridgeTargets) {
            const sep = k.indexOf('|');
            if (k.slice(0, sep) !== g.id) continue;
            const pairKey = k.slice(sep + 1);
            const arr = (g.bridges?.[pairKey] ?? []).slice();
            const byIdx = new Map(list.map(t => [t.kfIdx, t.origFrame]));
            for (let i = 0; i < arr.length; i++) {
              const orig = byIdx.get(i);
              if (orig !== undefined) arr[i] = { ...arr[i], frame: orig + delta };
            }
            nextBridges[pairKey] = arr;
          }
        }
        return {
          ...g,
          ...(nextBridges ? { bridges: nextBridges } : {}),
          circles: g.circles.map(l => {
            const targets = m.targets.get(l.id);
            if (!targets) return l;
            const byIdx = new Map(targets.map(t => [t.kfIdx, t.origFrame]));
            const kfs = zipChannelsToLegacy(l).map((k, i) => {
              const orig = byIdx.get(i);
              return orig === undefined ? k : { ...k, frame: orig + delta };
            });
            return { ...l, ...splitLegacyKeyframes(kfs) };
          }),
        };
      }),
    };
  }

  /** After a multi-drag: remap the multi-selection Sets to the keyframes'
   *  new positions (after any re-sort / de-dupe), and collapse duplicate
   *  frames per layer by dropping one of each colliding pair. */
  private finalizeMultiDrag(): void {
    // Dedupe identical-frame keyframes per layer (keeps first occurrence).
    // Rebuild multi-select index references too: after mutation, old kfIdx
    // may refer to a different keyframe. We identify "selected" keyframes
    // by matching {layerId, newFrame} pairs before and after.
    const m = this.dragMulti;
    if (!m) return;

    const p = project.value;
    // Build the expected "selected frames per layer" + selected kfIdx set.
    // We need the index set so we keep the SELECTED kf on a collision and
    // drop the unselected neighbor (merge), not the other way around.
    const selectedFramesByLayer = new Map<string, Set<number>>();
    const selectedIdxByLayer = new Map<string, Set<number>>();
    for (const [layerId, targets] of m.targets) {
      const fset = new Set<number>();
      const iset = new Set<number>();
      for (const t of targets) {
        fset.add(t.origFrame + m.lastDelta);
        iset.add(t.kfIdx);
      }
      selectedFramesByLayer.set(layerId, fset);
      selectedIdxByLayer.set(layerId, iset);
    }

    // Bridge equivalent: per (groupId, pairKey) collect selected frames + idx.
    const selectedFramesByBridge = new Map<string, Set<number>>();
    const selectedIdxByBridge = new Map<string, Set<number>>();
    for (const [k, list] of m.bridgeTargets) {
      const fset = new Set<number>();
      const iset = new Set<number>();
      for (const t of list) {
        fset.add(t.origFrame + m.lastDelta);
        iset.add(t.kfIdx);
      }
      selectedFramesByBridge.set(k, fset);
      selectedIdxByBridge.set(k, iset);
    }

    project.value = {
      ...p,
      groups: p.groups.map(g => {
        const nextBridges: typeof g.bridges = g.bridges ? { ...g.bridges } : undefined;
        if (nextBridges) {
          for (const [k] of m.bridgeTargets) {
            const sep = k.indexOf('|');
            if (k.slice(0, sep) !== g.id) continue;
            const pairKey = k.slice(sep + 1);
            const selFrames = selectedFramesByBridge.get(k);
            const selIdx = selectedIdxByBridge.get(k);
            if (!selFrames || !selIdx) continue;
            const kept = (nextBridges[pairKey] ?? []).filter((kf, i) => {
              if (selIdx.has(i)) return true;
              return !selFrames.has(kf.frame);
            }).sort((a, b) => a.frame - b.frame);
            nextBridges[pairKey] = kept;
          }
        }
        return {
          ...g,
          ...(nextBridges ? { bridges: nextBridges } : {}),
          circles: g.circles.map(l => {
            const selFrames = selectedFramesByLayer.get(l.id);
            const selIdx = selectedIdxByLayer.get(l.id);
            if (!selFrames || !selIdx) return l;
            // Keep every selected keyframe; drop any unselected keyframe that
            // now sits on the same frame as a selected one (drag-n-stop-n-merge).
            const kept = zipChannelsToLegacy(l).filter((k, i) => {
              if (selIdx.has(i)) return true;
              return !selFrames.has(k.frame);
            });
            kept.sort((a, b) => a.frame - b.frame);
            return { ...l, ...splitLegacyKeyframes(kept) };
          }),
        };
      }),
    };

    // Rebuild the multi-keyframe set from the post-move state, so
    // subsequent drags operate on the keyframes that actually moved.
    const newKfSet = new Set<string>();
    for (const group of project.value.groups) {
      for (const layer of group.circles) {
        const selFrames = selectedFramesByLayer.get(layer.id);
        if (!selFrames) continue;
        zipChannelsToLegacy(layer).forEach((k, i) => {
          if (selFrames.has(k.frame)) newKfSet.add(kfKey(layer.id, i));
        });
      }
    }
    const newSegSet = new Set<string>();
    for (const key of selectedMultiSegments.value) {
      const [layerId] = key.split(':');
      const selFrames = selectedFramesByLayer.get(layerId);
      if (!selFrames) continue;
      for (const group of project.value.groups) {
        const layer = group.circles.find(c => c.id === layerId);
        if (!layer) continue;
        for (let i = 0; i < zipChannelsToLegacy(layer).length - 1; i++) {
          if (selFrames.has(zipChannelsToLegacy(layer)[i].frame) &&
              selFrames.has(zipChannelsToLegacy(layer)[i + 1].frame)) {
            newSegSet.add(segKey(layerId, i));
          }
        }
        break;
      }
    }
    // Bridge rebuild.
    const newBKfSet = new Set<string>();
    for (const group of project.value.groups) {
      const bridges = group.bridges ?? {};
      for (const pairKey of Object.keys(bridges)) {
        const k = `${group.id}|${pairKey}`;
        const selFrames = selectedFramesByBridge.get(k);
        if (!selFrames) continue;
        bridges[pairKey].forEach((kf, i) => {
          if (selFrames.has(kf.frame)) newBKfSet.add(bridgeKfKey(group.id, pairKey, i));
        });
      }
    }
    const newBSegSet = new Set<string>();
    for (const key of selectedMultiBridgeSegments.value) {
      const { groupId, pairKey } = parseBridgeKey(key);
      const k = `${groupId}|${pairKey}`;
      const selFrames = selectedFramesByBridge.get(k);
      if (!selFrames) continue;
      const group = project.value.groups.find(g => g.id === groupId);
      const arr = group?.bridges?.[pairKey] ?? [];
      for (let i = 0; i < arr.length - 1; i++) {
        if (selFrames.has(arr[i].frame) && selFrames.has(arr[i + 1].frame)) {
          newBSegSet.add(bridgeSegKey(groupId, pairKey, i));
        }
      }
    }
    selectedMultiKeyframes.value = newKfSet;
    if (selectedMultiSegments.value.size) selectedMultiSegments.value = newSegSet;
    selectedMultiBridgeKeyframes.value = newBKfSet;
    if (selectedMultiBridgeSegments.value.size) selectedMultiBridgeSegments.value = newBSegSet;
  }

  // ─── Box Select ───

  /** Walk every track the same way render() does and add any keyframes /
   *  segments whose bounds intersect the drag-box rect to the multi-select
   *  sets. Shift-initiated, so we ADD to the existing sets rather than
   *  replace them. */
  private finalizeBoxSelect(): void {
    const box = this.boxSelect;
    if (!box) return;

    const left = Math.min(box.startX, box.currentX);
    const right = Math.max(box.startX, box.currentX);
    const top = Math.min(box.startY, box.currentY);
    const bottom = Math.max(box.startY, box.currentY);

    // Shift+click with no real drag is ambiguous — fall through to do nothing
    // so we don't accidentally over-select when the user meant to miss.
    if (right - left < 3 && bottom - top < 3) return;

    const trackH = showEasingCurves.value ? TRACK_HEIGHT_CURVES : TRACK_HEIGHT_NORMAL;
    // Start of row content, shifted up by the vertical scroll so the box
    // select matches what the user visually sees.
    let trackY = RULER_HEIGHT - this.scrollY;

    // Additive (shift-drag) preserves the existing selection; plain drag
    // starts from an empty set so the visible rubber-band represents the
    // full resulting selection.
    const kfs = box.additive ? new Set(selectedMultiKeyframes.value) : new Set<string>();
    const segs = box.additive ? new Set(selectedMultiSegments.value) : new Set<string>();
    const bKfs = box.additive ? new Set(selectedMultiBridgeKeyframes.value) : new Set<string>();
    const bSegs = box.additive ? new Set(selectedMultiBridgeSegments.value) : new Set<string>();

    for (const group of project.value.groups) {
      trackY += GROUP_HEADER_HEIGHT;
      for (const layer of visibleCircles(group)) {
        const rowTop = trackY;
        const rowBottom = trackY + trackH;
        const vOverlap = !(bottom < rowTop || top > rowBottom);
        if (vOverlap) {
          const layerKfIdx = new Set<number>();
          for (let ki = 0; ki < zipChannelsToLegacy(layer).length; ki++) {
            const kfx = this.frameToX(zipChannelsToLegacy(layer)[ki].frame);
            if (kfx >= left - DIAMOND_SIZE && kfx <= right + DIAMOND_SIZE) {
              kfs.add(kfKey(layer.id, ki));
              layerKfIdx.add(ki);
            }
          }
          for (let si = 0; si < zipChannelsToLegacy(layer).length - 1; si++) {
            if (!layerKfIdx.has(si) || !layerKfIdx.has(si + 1)) continue;
            const kf = zipChannelsToLegacy(layer)[si];
            const nextKf = zipChannelsToLegacy(layer)[si + 1];
            if (kf.x === nextKf.x && kf.y === nextKf.y && kf.radius === nextKf.radius) continue;
            segs.add(segKey(layer.id, si));
          }
        }
        trackY += trackH;
        // Bridge sub-rows: pick up bridge kfs/segs in the box.
        if (isLayerBridgesExpanded(group.id, layer.id)) {
          const targets = layer.relation.targets.filter(tid => group.circles.some(c => c.id === tid));
          for (const tid of targets) {
            const pairKey = bridgePairKey(layer.id, tid);
            const bRowTop = trackY;
            const bRowBottom = trackY + trackH;
            const bvOverlap = !(bottom < bRowTop || top > bRowBottom);
            if (bvOverlap) {
              const arr = group.bridges?.[pairKey] ?? [];
              const inSet = new Set<number>();
              for (let ki = 0; ki < arr.length; ki++) {
                const kfx = this.frameToX(arr[ki].frame);
                if (kfx >= left - DIAMOND_SIZE && kfx <= right + DIAMOND_SIZE) {
                  bKfs.add(bridgeKfKey(group.id, pairKey, ki));
                  inSet.add(ki);
                }
              }
              for (let si = 0; si < arr.length - 1; si++) {
                if (!inSet.has(si) || !inSet.has(si + 1)) continue;
                if (arr[si].value === arr[si + 1].value) continue;
                bSegs.add(bridgeSegKey(group.id, pairKey, si));
              }
            }
            trackY += trackH;
          }
        }
      }
    }

    selectedMultiKeyframes.value = kfs;
    selectedMultiSegments.value = segs;
    selectedMultiBridgeKeyframes.value = bKfs;
    selectedMultiBridgeSegments.value = bSegs;
  }

  // ─── Hit Testing ───

  private hitTestKeyframe(x: number, y: number): { groupId: string; layerId: string; frame: number; kfIdx: number } | null {
    const groups = project.value.groups;
    const trackH = showEasingCurves.value ? TRACK_HEIGHT_CURVES : TRACK_HEIGHT_NORMAL;
    let trackY = RULER_HEIGHT - this.scrollY;

    for (const group of groups) {
      trackY += GROUP_HEADER_HEIGHT;
      for (const layer of visibleCircles(group)) {
        const cy = trackY + trackH / 2;
        for (let ki = 0; ki < zipChannelsToLegacy(layer).length; ki++) {
          const kf = zipChannelsToLegacy(layer)[ki];
          const kx = this.frameToX(kf.frame);
          if (Math.abs(x - kx) < DIAMOND_SIZE + 3 && Math.abs(y - cy) < DIAMOND_SIZE + 3) {
            return { groupId: group.id, layerId: layer.id, frame: kf.frame, kfIdx: ki };
          }
        }
        trackY += trackH;
        if (isLayerBridgesExpanded(group.id, layer.id)) {
          const tCount = layer.relation.targets.filter(tid => group.circles.some(c => c.id === tid)).length;
          trackY += tCount * trackH;
        }
      }
    }
    return null;
  }

  /** Hit-test the diamonds on expanded bridge sub-rows. Walks tracks the
   *  same way `hitTestKeyframe` does, but skips layer keyframes and only
   *  checks `group.bridges[pairKey]` on each open bridge row. */
  private hitTestBridgeKeyframe(x: number, y: number): { groupId: string; pairKey: string; frame: number; kfIdx: number } | null {
    const groups = project.value.groups;
    const trackH = showEasingCurves.value ? TRACK_HEIGHT_CURVES : TRACK_HEIGHT_NORMAL;
    let trackY = RULER_HEIGHT - this.scrollY;

    for (const group of groups) {
      trackY += GROUP_HEADER_HEIGHT;
      for (const layer of visibleCircles(group)) {
        trackY += trackH;
        if (!isLayerBridgesExpanded(group.id, layer.id)) continue;
        const targets = layer.relation.targets.filter(tid => group.circles.some(c => c.id === tid));
        for (const tid of targets) {
          const pairKey = bridgePairKey(layer.id, tid);
          const cy = trackY + trackH / 2;
          const kfs = group.bridges?.[pairKey] ?? [];
          for (let ki = 0; ki < kfs.length; ki++) {
            const kf = kfs[ki];
            const kx = this.frameToX(kf.frame);
            if (Math.abs(x - kx) < DIAMOND_SIZE + 3 && Math.abs(y - cy) < DIAMOND_SIZE + 3) {
              return { groupId: group.id, pairKey, frame: kf.frame, kfIdx: ki };
            }
          }
          trackY += trackH;
        }
      }
    }
    return null;
  }

  /** Hit-test segment lines on expanded bridge sub-rows. */
  private hitTestBridgeSegment(x: number, y: number): { groupId: string; pairKey: string; segIdx: number } | null {
    const groups = project.value.groups;
    const trackH = showEasingCurves.value ? TRACK_HEIGHT_CURVES : TRACK_HEIGHT_NORMAL;
    let trackY = RULER_HEIGHT - this.scrollY;
    const clickFrame = (x - LEFT_MARGIN + this.scrollX) / this.ppf;

    for (const group of groups) {
      trackY += GROUP_HEADER_HEIGHT;
      for (const layer of visibleCircles(group)) {
        trackY += trackH;
        if (!isLayerBridgesExpanded(group.id, layer.id)) continue;
        const targets = layer.relation.targets.filter(tid => group.circles.some(c => c.id === tid));
        for (const tid of targets) {
          const pairKey = bridgePairKey(layer.id, tid);
          if (y >= trackY && y < trackY + trackH) {
            const arr = group.bridges?.[pairKey] ?? [];
            for (let i = 0; i < arr.length - 1; i++) {
              if (arr[i].value === arr[i + 1].value) continue;
              if (clickFrame > arr[i].frame + 0.3 && clickFrame < arr[i + 1].frame - 0.3) {
                return { groupId: group.id, pairKey, segIdx: i };
              }
            }
          }
          trackY += trackH;
        }
      }
    }
    return null;
  }

  private hitTestSegment(x: number, y: number): { groupId: string; layerId: string; segmentIdx: number } | null {
    const groups = project.value.groups;
    const trackH = showEasingCurves.value ? TRACK_HEIGHT_CURVES : TRACK_HEIGHT_NORMAL;
    let trackY = RULER_HEIGHT - this.scrollY;

    // Convert click to frame, then find which segment it falls in
    const clickFrame = (x - LEFT_MARGIN + this.scrollX) / this.ppf;

    for (const group of groups) {
      trackY += GROUP_HEADER_HEIGHT;
      for (const layer of visibleCircles(group)) {
        const cy = trackY + trackH / 2;
        if (Math.abs(y - cy) < trackH / 2) {
          for (let i = 0; i < zipChannelsToLegacy(layer).length - 1; i++) {
            const kf = zipChannelsToLegacy(layer)[i];
            const nextKf = zipChannelsToLegacy(layer)[i + 1];
            // Skip segment if keyframes have identical values (no transition)
            if (kf.x === nextKf.x && kf.y === nextKf.y && kf.radius === nextKf.radius) continue;
            const f1 = kf.frame;
            const f2 = nextKf.frame;
            if (clickFrame > f1 + 0.3 && clickFrame < f2 - 0.3) {
              return { groupId: group.id, layerId: layer.id, segmentIdx: i };
            }
          }
        }
        trackY += trackH;
        if (isLayerBridgesExpanded(group.id, layer.id)) {
          const tCount = layer.relation.targets.filter(tid => group.circles.some(c => c.id === tid)).length;
          trackY += tCount * trackH;
        }
      }
    }
    return null;
  }

  // ─── Render ───

  private start(): void {
    const loop = () => {
      this.render();
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  render(): void {
    const ctx = this.ctx;
    const W = this.width, H = this.height;
    const trackH = showEasingCurves.value ? TRACK_HEIGHT_CURVES : TRACK_HEIGHT_NORMAL;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    const duration = project.value.duration;
    const groups = project.value.groups;
    const frame = currentFrame.value;
    const selGroup = selectedGroupId.value;
    const selLayer = selectedLayerId.value;
    const selSegment = selectedSegmentIdx.value;
    // When a multi-selection is active, the "selected layer" orange tint is
    // suppressed so unselected items fade to the gray inactive tone — only
    // items actually in the multi-set render as selected.
    const multiActive = selectedMultiKeyframes.value.size > 0 || selectedMultiSegments.value.size > 0;

    // ─── Ruler ───
    ctx.fillStyle = fg(0.02);
    ctx.fillRect(0, 0, W, RULER_HEIGHT);
    ctx.font = '9px "DM Mono"';
    ctx.textBaseline = 'bottom';
    ctx.textAlign = 'center';

    // Determine tick intervals based on zoom level
    const majorInterval = this.ppf >= 12 ? 5 : this.ppf >= 6 ? 10 : this.ppf >= 3 ? 20 : 50;
    const minorInterval = this.ppf >= 12 ? 1 : this.ppf >= 6 ? 5 : 10;

    for (let f = 0; f <= duration; f++) {
      const x = this.frameToX(f);
      if (x < -10 || x > W + 10) continue;

      if (f % majorInterval === 0) {
        // Major tick + number
        ctx.beginPath(); ctx.moveTo(x, RULER_HEIGHT - 10); ctx.lineTo(x, RULER_HEIGHT);
        ctx.strokeStyle = fg(0.15); ctx.lineWidth = 1; ctx.stroke();
        ctx.fillStyle = fg(0.35);
        ctx.fillText(String(f), x, RULER_HEIGHT - 12);
      } else if (f % minorInterval === 0) {
        // Minor tick
        ctx.beginPath(); ctx.moveTo(x, RULER_HEIGHT - 5); ctx.lineTo(x, RULER_HEIGHT);
        ctx.strokeStyle = fg(0.08); ctx.lineWidth = 1; ctx.stroke();
      }

      // Per-frame line when zoomed in enough
      if (this.ppf >= 15) {
        ctx.beginPath(); ctx.moveTo(x, RULER_HEIGHT - 3); ctx.lineTo(x, RULER_HEIGHT);
        ctx.strokeStyle = fg(0.04); ctx.lineWidth = 1; ctx.stroke();
      }
    }
    // Crisp 1px divider at the bottom of the ruler. `fillRect` avoids the
    // half-pixel straddle a `stroke` at integer-y would produce, so this
    // lands on a single physical pixel row — which lets the sidebar
    // header's inset bottom border line up with it exactly instead of
    // looking fuzzy-versus-crisp side-by-side.
    ctx.fillStyle = fg(0.06);
    ctx.fillRect(0, RULER_HEIGHT - 1, W, 1);

    // ─── Selection range bar (on the ruler) ───
    // Spans from the min to the max frame of whatever is currently selected:
    //   • multi-select keyframes + segments (union of endpoint frames)
    //   • single selected segment
    //   • single selected keyframe (degenerate → 1-frame-wide bar)
    // Drawn as a 2px orange bar at the bottom edge of the ruler so it reads
    // as a "selection range" marker under the tick row.
    {
      let minF = Infinity, maxF = -Infinity;
      const consider = (f: number) => {
        if (f < minF) minF = f;
        if (f > maxF) maxF = f;
      };
      if (selectedMultiKeyframes.value.size || selectedMultiSegments.value.size
          || selectedMultiBridgeKeyframes.value.size || selectedMultiBridgeSegments.value.size) {
        for (const key of selectedMultiKeyframes.value) {
          const [lid, idxStr] = key.split(':');
          const idx = parseInt(idxStr, 10);
          for (const g of groups) {
            const l = g.circles.find(c => c.id === lid);
            if (l && zipChannelsToLegacy(l)[idx]) { consider(zipChannelsToLegacy(l)[idx].frame); break; }
          }
        }
        for (const key of selectedMultiSegments.value) {
          const [lid, idxStr] = key.split(':');
          const idx = parseInt(idxStr, 10);
          for (const g of groups) {
            const l = g.circles.find(c => c.id === lid);
            if (l && zipChannelsToLegacy(l)[idx] && zipChannelsToLegacy(l)[idx + 1]) {
              consider(zipChannelsToLegacy(l)[idx].frame);
              consider(zipChannelsToLegacy(l)[idx + 1].frame);
              break;
            }
          }
        }
        for (const key of selectedMultiBridgeKeyframes.value) {
          const { groupId, pairKey, idx } = parseBridgeKey(key);
          const g = groups.find(gg => gg.id === groupId);
          const arr = g?.bridges?.[pairKey] ?? [];
          if (arr[idx]) consider(arr[idx].frame);
        }
        for (const key of selectedMultiBridgeSegments.value) {
          const { groupId, pairKey, idx } = parseBridgeKey(key);
          const g = groups.find(gg => gg.id === groupId);
          const arr = g?.bridges?.[pairKey] ?? [];
          if (arr[idx] && arr[idx + 1]) {
            consider(arr[idx].frame);
            consider(arr[idx + 1].frame);
          }
        }
      } else if (selLayer && selSegment !== null) {
        for (const g of groups) {
          const l = g.circles.find(c => c.id === selLayer);
          if (l && zipChannelsToLegacy(l)[selSegment] && zipChannelsToLegacy(l)[selSegment + 1]) {
            consider(zipChannelsToLegacy(l)[selSegment].frame);
            consider(zipChannelsToLegacy(l)[selSegment + 1].frame);
            break;
          }
        }
      } else if (selectedBridge.value && selectedBridgeSegmentIdx.value !== null) {
        // Single bridge segment selection.
        const sb = selectedBridge.value;
        const idx = selectedBridgeSegmentIdx.value;
        const g = groups.find(gg => gg.id === sb.groupId);
        const arr = g?.bridges?.[sb.pairKey] ?? [];
        if (arr[idx] && arr[idx + 1]) {
          consider(arr[idx].frame);
          consider(arr[idx + 1].frame);
        }
      }
      if (isFinite(minF) && isFinite(maxF)) {
        const xL = this.frameToX(minF);
        const xR = this.frameToX(maxF);
        const barW = Math.max(2, xR - xL);
        const glowDark = resolvedTheme.value === 'dark';
        ctx.save();
        if (glowDark) { ctx.shadowColor = '#ff6b35'; ctx.shadowBlur = 6; }
        ctx.fillStyle = '#ff6b35';
        ctx.fillRect(xL, RULER_HEIGHT - 2, barW, 2);
        ctx.restore();
      }
    }

    ctx.textAlign = 'left'; // reset after ruler

    // ─── Vertical grid lines in track area ───
    // Progressive: more lines appear as you zoom in
    // ppf >= 20: every frame | ppf >= 10: every 5 | ppf >= 6: every 10 | else: major only
    for (let f = 0; f <= duration; f++) {
      const x = this.frameToX(f);
      if (x < 0 || x > W) continue;

      let alpha = 0;
      if (f % majorInterval === 0) {
        alpha = 0.06;
      } else if (this.ppf >= 6 && f % minorInterval === 0) {
        alpha = 0.035;
      } else if (this.ppf >= 15 && f % 1 === 0) {
        // Per-frame lines — fade in proportionally as zoom increases
        alpha = Math.min(0.04, (this.ppf - 15) / (MAX_PPF - 15) * 0.04);
      }

      if (alpha > 0) {
        ctx.beginPath(); ctx.moveTo(x, RULER_HEIGHT); ctx.lineTo(x, H);
        ctx.strokeStyle = fg(alpha); ctx.lineWidth = 1; ctx.stroke();
      }
    }

    // ─── End-of-timeline marker ───
    const endX = this.frameToX(duration);
    if (endX > 0 && endX < W) {
      // Dim area after timeline end
      ctx.fillStyle = bg(0.25);
      ctx.fillRect(endX, RULER_HEIGHT, W - endX, H - RULER_HEIGHT);
      // Vertical line at end
      ctx.beginPath();
      ctx.moveTo(endX, RULER_HEIGHT);
      ctx.lineTo(endX, H);
      ctx.strokeStyle = fg(0.15);
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // ─── Tracks ───
    // Keep the vertical scroll within bounds (row count or easing-curves
    // toggle can change contentHeight between frames), then clip the row
    // area so rows scrolled above the ruler don't paint over its ticks.
    this.scrollY = this.clampScrollY(this.scrollY);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, RULER_HEIGHT, W, H - RULER_HEIGHT);
    ctx.clip();

    let trackY = RULER_HEIGHT - this.scrollY;

    for (const group of groups) {
      const isGroupSel = selGroup === group.id;

      // Group header row
      ctx.fillStyle = isGroupSel ? accent(0.06) : fg(0.02);
      ctx.fillRect(0, trackY, W, GROUP_HEADER_HEIGHT);
      // Bottom border
      ctx.beginPath(); ctx.moveTo(0, trackY + GROUP_HEADER_HEIGHT);
      ctx.lineTo(W, trackY + GROUP_HEADER_HEIGHT);
      ctx.strokeStyle = fg(0.06); ctx.lineWidth = 1; ctx.stroke();

      // Collapsed group: project the union of all child keyframes onto the
      // group header row as muted ghost diamonds. Frames shared across
      // layers collapse to a single mark so the row stays readable.
      if (isGroupCollapsedDisplay(group.id) && group.circles.length > 0) {
        const ghostFrames = new Set<number>();
        for (const layer of group.circles) {
          for (const kf of zipChannelsToLegacy(layer)) ghostFrames.add(kf.frame);
        }
        const ghostCy = trackY + GROUP_HEADER_HEIGHT / 2;
        const ghostSize = DIAMOND_SIZE - 2;
        ctx.fillStyle = fg(0.2);
        for (const f of ghostFrames) {
          const gx = this.frameToX(f);
          if (gx < -DIAMOND_SIZE || gx > W + DIAMOND_SIZE) continue;
          ctx.save();
          ctx.translate(gx, ghostCy);
          ctx.rotate(Math.PI / 4);
          ctx.fillRect(-ghostSize / 2, -ghostSize / 2, ghostSize, ghostSize);
          ctx.restore();
        }

        // "Bridges animated" indicator — small accent dot near the right
        // edge of the header row when any bridge in this group has at
        // least one keyframe. Lets the user see at a glance that there's
        // animation living inside a collapsed group beyond the per-layer
        // ghost diamonds.
        const hasAnimatedBridge = !!group.bridges && Object.values(group.bridges).some(arr => arr && arr.length > 0);
        if (hasAnimatedBridge) {
          const dotSize = 4;
          const dotX = 8 + dotSize / 2;
          ctx.fillStyle = '#ff6b35';
          ctx.fillRect(dotX - dotSize / 2, ghostCy - dotSize / 2, dotSize, dotSize);
        }
      }

      trackY += GROUP_HEADER_HEIGHT;

      // Layer tracks
      for (const layer of visibleCircles(group)) {
        const isLayerSel = selLayer === layer.id;
        const isLayerMulti = effectiveMultiLayers.value.has(layer.id);
        const cy = trackY + trackH / 2;

        // Track bg — same muted accent tint for the primary layer and any
        // layer promoted into the multi-selection, so the timeline rows stay
        // in lockstep with the sidebar's active state.
        if (isLayerSel || isLayerMulti) {
          ctx.fillStyle = accent(0.04);
          ctx.fillRect(0, trackY, W, trackH);
        }

        // Track bottom divider — fillRect at the row's last pixel (not a
         // stroke straddling integer Y) so the 1px line lands crisp on a
         // single physical row. Mirrors the sidebar's `.layer-group`
         // bottom-border (`box-shadow: inset 0 -1px 0`) so the line at the
         // end of each group aligns pixel-perfectly between sidebar and
         // canvas.
        ctx.fillStyle = fg(0.04);
        ctx.fillRect(0, trackY + trackH - 1, W, 1);

        // ── Segments ──
        for (let i = 0; i < zipChannelsToLegacy(layer).length - 1; i++) {
          const kf = zipChannelsToLegacy(layer)[i];
          const nextKf = zipChannelsToLegacy(layer)[i + 1];

          // Skip segment if keyframes have identical values (no transition)
          if (kf.x === nextKf.x && kf.y === nextKf.y && kf.radius === nextKf.radius) continue;

          const x1 = this.frameToX(kf.frame);
          const x2 = this.frameToX(nextKf.frame);
          const segW = x2 - x1;
          if (x2 < 0 || x1 > W) continue;

          const isSegMultiSel = selectedMultiSegments.value.has(segKey(layer.id, i));
          // While a multi-selection is active, only multi-selected segments
          // read as selected — the layer's "currently-selected segment"
          // orange is suppressed so everything else dims to gray.
          const isSegSel = multiActive ? isSegMultiSel : ((isLayerSel && selSegment === i) || isSegMultiSel);
          const tooNarrow = segW < DIAMOND_SIZE * 2;

          // Segment highlight
          if (isSegSel && !tooNarrow) {
            ctx.fillStyle = accent(0.08);
            const r = 3;
            this.roundRect(ctx, x1 + 1, trackY + 3, segW - 2, trackH - 6, r);
            ctx.fill();
            ctx.strokeStyle = accent(0.25);
            ctx.lineWidth = 1;
            this.roundRect(ctx, x1 + 1, trackY + 3, segW - 2, trackH - 6, r);
            ctx.stroke();
          }

          if (showEasingCurves.value && !tooNarrow) {
            // Value graph — show actual interpolated x, y, r curves
            const PAD = 6;
            const curveH = trackH - PAD * 2;
            const curveTop = trackY + PAD;
            const steps = Math.max(12, Math.min(60, Math.floor(segW / 2)));

            // Properties to graph: [key, startVal, endVal, color]
            const props: [string, number, number, string][] = [
              ['x', kf.x, nextKf.x, '#ff6b6b'],       // red
              ['y', kf.y, nextKf.y, '#51cf66'],       // green
              ['r', kf.radius, nextKf.radius, '#339af0'], // blue
            ];

            // Compute global range across this layer's keyframes for normalization
            // Use the range visible across ALL segments so curves stay consistent
            const allKfs = zipChannelsToLegacy(layer);
            let globalMin = Infinity, globalMax = -Infinity;
            for (const k of allKfs) {
              globalMin = Math.min(globalMin, k.x, k.y, k.radius);
              globalMax = Math.max(globalMax, k.x, k.y, k.radius);
            }
            // Add some padding to the range
            const range = globalMax - globalMin || 1;
            const rangeMin = globalMin - range * 0.1;
            const rangeMax = globalMax + range * 0.1;
            const rangeSpan = rangeMax - rangeMin;

            const mapY = (val: number) => curveTop + curveH - ((val - rangeMin) / rangeSpan) * curveH;

            for (const [key, v0, v1, color] of props) {
              // Skip flat curves (no change)
              if (Math.abs(v0 - v1) < 0.01) continue;

              ctx.beginPath();
              for (let s = 0; s <= steps; s++) {
                const t = s / steps;
                const eased = evaluateEasing(kf.easing, t);
                const val = v0 + (v1 - v0) * eased;
                const px = x1 + t * segW;
                const py = mapY(val);
                if (s === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
              }
              ctx.strokeStyle = color;
              const useLayerAccentCurve = isLayerSel && !multiActive;
              ctx.globalAlpha = isSegSel ? 0.8 : useLayerAccentCurve ? 0.4 : 0.15;
              ctx.lineWidth = isSegSel ? 2 : 1.5;
              ctx.stroke();
              ctx.globalAlpha = 1;
            }

            // Value labels at segment start
            if (segW > 50 && isLayerSel) {
              ctx.font = '7px "DM Mono"';
              ctx.textBaseline = 'middle';
              ctx.textAlign = 'left';
              let labelY = 0;
              for (const [key, v0, v1, color] of props) {
                if (Math.abs(v0 - v1) < 0.01) continue;
                const py = mapY(v0);
                ctx.fillStyle = color;
                ctx.globalAlpha = isSegSel ? 0.8 : 0.4;
                ctx.fillText(key.toUpperCase(), x1 + 3, py);
                ctx.globalAlpha = 1;
              }
              ctx.textAlign = 'left'; ctx.textBaseline = 'top';
            }
          } else {
            // Straight line between keyframes
            const midY = trackY + trackH / 2;
            // Dimmer unselected tone on light so the segment doesn't read
            // as heavier than the text around it. #6b6b6b on white is a
            // 42% gray — too strong against the panel fill.
            const dimLine = resolvedTheme.value === 'light' ? '#bab5ad' : '#6b6b6b';
            // Layer-orange tint is suppressed while a multi-selection is
            // active so only the actual multi-set keeps the accent color.
            const useLayerAccent = isLayerSel && !multiActive;
            // Dark-mode glow on the actually-selected segment only — keeps
            // layer-accent lines calm when a layer has many segments.
            const glowDark = resolvedTheme.value === 'dark' && isSegSel;
            ctx.save();
            if (glowDark) { ctx.shadowColor = '#ff6b35'; ctx.shadowBlur = 6; }
            ctx.beginPath();
            ctx.moveTo(x1, midY);
            ctx.lineTo(x2, midY);
            ctx.strokeStyle = isSegSel ? '#ff6b35' : useLayerAccent ? '#ff6b35' : dimLine;
            // Selected segment: full accent. Selected layer (non-segment):
            // clearly orange — the previous 0.3 alpha washed out to gray
            // on the white panel, making selection unreadable.
            ctx.globalAlpha = isSegSel ? 1 : useLayerAccent ? 0.75 : 1;
            ctx.lineWidth = isSegSel ? 2.5 : 2;
            ctx.stroke();
            ctx.globalAlpha = 1;
            ctx.restore();
          }
        }

        // ── Keyframe diamonds ──
        for (let ki = 0; ki < zipChannelsToLegacy(layer).length; ki++) {
          const kf = zipChannelsToLegacy(layer)[ki];
          const x = this.frameToX(kf.frame);
          if (x < -DIAMOND_SIZE * 2 || x > W + DIAMOND_SIZE * 2) continue;

          const isOnPlayhead = kf.frame === frame;
          const isDraggingThis = this.mode === 'drag-kf' && this.dragKf?.layerId === layer.id && this.dragKf?.kfIdx === ki;
          // Use the effective set so segment-multi-select also lights up
          // its boundary kfs as selected — matches the user's mental model
          // that "the segment between A and B" implies "A and B too".
          const isKfMultiSel = effectiveMultiKeyframes.value.has(kfKey(layer.id, ki));
          // While a multi-selection is active, only multi-selected diamonds
          // keep the accent color. Otherwise the whole selected layer stays
          // orange (existing single-select behavior).
          const isKfHighlighted = multiActive ? isKfMultiSel : (isLayerSel || isKfMultiSel);
          const size = (isKfHighlighted ? DIAMOND_SIZE + 1 : DIAMOND_SIZE) + (isDraggingThis ? 2 : 0);

          // Glow — when a multi-selection is active, only kfs in the set
          // get the playhead halo; the primary-layer fallback is suppressed
          // so out-of-selection kfs don't read as active. Otherwise the
          // selected layer's playhead kf glows as before.
          const isActiveOnPlayhead = isOnPlayhead && (multiActive ? isKfMultiSel : isLayerSel);
          if (isActiveOnPlayhead) {
            ctx.save();
            ctx.translate(x, cy); ctx.rotate(Math.PI / 4);
            ctx.fillStyle = '#ff6b35'; ctx.globalAlpha = 0.12;
            ctx.fillRect(-size - 3, -size - 3, (size + 3) * 2, (size + 3) * 2);
            ctx.globalAlpha = 1; ctx.restore();
          }

          // Diamond — dim tone flips per theme to avoid a too-dark mark
          // against the white panel in light mode.
          const dimDiamond = resolvedTheme.value === 'light' ? '#bab5ad' : '#6b6b6b';
          // Dark-mode glow on highlighted (orange) diamonds — subtle blur
          // so a cluster doesn't bloom into a blob. Light mode stays clean.
          const glowDiamond = isKfHighlighted && resolvedTheme.value === 'dark';
          ctx.save();
          ctx.translate(x, cy); ctx.rotate(Math.PI / 4);
          if (glowDiamond) { ctx.shadowColor = '#ff6b35'; ctx.shadowBlur = 5; }
          ctx.fillStyle = isKfHighlighted ? '#ff6b35' : dimDiamond;
          ctx.globalAlpha = 1;
          ctx.fillRect(-size / 2, -size / 2, size, size);
          // Drop the shadow before the stroke so the outline stays crisp
          // and doesn't double-glow on top of the filled diamond.
          if (glowDiamond) ctx.shadowBlur = 0;
          // Border — in light mode the black outline on the active
          // (orange) diamond reads as noisy clutter, so skip it there;
          // the accent fill already stands out against the panel.
          const light = resolvedTheme.value === 'light';
          if (!(isKfHighlighted && light)) {
            ctx.strokeStyle = isKfHighlighted ? fg(0.5) : fg(0.15);
            ctx.lineWidth = isActiveOnPlayhead ? 1.5 : 0.5;
            ctx.globalAlpha = 1;
            ctx.strokeRect(-size / 2, -size / 2, size, size);
          }
          ctx.restore();
        }

        trackY += trackH;

        // ── Bridge tracks (when this layer's bridges sub-list is open) ──
        // Each connection from this layer gets its own track row, drawn
        // immediately under the parent layer. Visualisation-only for now —
        // hit-testing/drag for bridge keyframes lives in a follow-up.
        if (isLayerBridgesExpanded(group.id, layer.id)) {
          const targets = layer.relation.targets.filter(tid => group.circles.some(c => c.id === tid));
          for (const tid of targets) {
            const pairKey = bridgePairKey(layer.id, tid);
            const sel = selectedBridge.value;
            const isBridgeSel = sel?.groupId === group.id && sel?.pairKey === pairKey;
            const hov = hoveredBridge.value;
            const isBridgeHov = hov?.groupId === group.id && hov?.pairKey === pairKey;
            const bcy = trackY + trackH / 2;

            if (isBridgeSel || isBridgeHov) {
              ctx.fillStyle = accent(isBridgeSel ? 0.05 : 0.03);
              ctx.fillRect(0, trackY, W, trackH);
            }
            // Crisp 1px bottom divider
            ctx.fillStyle = fg(0.03);
            ctx.fillRect(0, trackY + trackH - 1, W, 1);

            const kfs = group.bridges?.[pairKey] ?? [];
            const dimLine = resolvedTheme.value === 'light' ? '#bab5ad' : '#6b6b6b';
            const bridgeSegSel = isBridgeSel ? selectedBridgeSegmentIdx.value : null;
            const multiBKfs = selectedMultiBridgeKeyframes.value;
            const multiBSegs = selectedMultiBridgeSegments.value;
            const multiActiveBridge = multiBKfs.size > 0 || multiBSegs.size > 0
              || selectedMultiKeyframes.value.size > 0 || selectedMultiSegments.value.size > 0;

            // Segment lines — match layer track styling (line weight, accent
            // glow, segment selection rounded rect, dim tone).
            for (let i = 0; i < kfs.length - 1; i++) {
              const kf = kfs[i];
              const next = kfs[i + 1];
              if (kf.value === next.value) continue;
              const x1 = this.frameToX(kf.frame);
              const x2 = this.frameToX(next.frame);
              const segW = x2 - x1;
              if (x2 < 0 || x1 > W) continue;
              const isSegSel = bridgeSegSel === i;
              const isSegMulti = multiBSegs.has(bridgeSegKey(group.id, pairKey, i));
              const tooNarrow = segW < DIAMOND_SIZE * 2;
              const showSegHi = (multiActiveBridge ? isSegMulti : (isSegSel || isSegMulti));
              if (showSegHi && !tooNarrow) {
                ctx.fillStyle = accent(0.08);
                const r = 3;
                this.roundRect(ctx, x1 + 1, trackY + 3, segW - 2, trackH - 6, r);
                ctx.fill();
                ctx.strokeStyle = accent(0.25);
                ctx.lineWidth = 1;
                this.roundRect(ctx, x1 + 1, trackY + 3, segW - 2, trackH - 6, r);
                ctx.stroke();
              }
              const useBridgeAccent = (isBridgeSel && !multiActiveBridge) || showSegHi;
              const glowDark = resolvedTheme.value === 'dark' && useBridgeAccent;
              ctx.save();
              if (glowDark) { ctx.shadowColor = '#ff6b35'; ctx.shadowBlur = 6; }
              ctx.beginPath();
              ctx.moveTo(x1, bcy);
              ctx.lineTo(x2, bcy);
              ctx.strokeStyle = useBridgeAccent ? '#ff6b35' : dimLine;
              ctx.lineWidth = showSegHi ? 2.5 : useBridgeAccent ? 2.5 : 2;
              ctx.stroke();
              ctx.restore();
            }

            // Keyframe diamonds — match layer keyframe styling: size bump
            // on highlight, theme-aware dim tone, dark-mode glow on accent
            // diamonds, playhead halo when active.
            for (let ki = 0; ki < kfs.length; ki++) {
              const kf = kfs[ki];
              const x = this.frameToX(kf.frame);
              if (x < -DIAMOND_SIZE * 2 || x > W + DIAMOND_SIZE * 2) continue;
              const dimDiamond = resolvedTheme.value === 'light' ? '#bab5ad' : '#6b6b6b';
              const isMultiKf = multiBKfs.has(bridgeKfKey(group.id, pairKey, ki));
              const isKfHi = multiActiveBridge ? isMultiKf : (isBridgeSel || isMultiKf);
              const size = isKfHi ? DIAMOND_SIZE + 1 : DIAMOND_SIZE;
              const isOnPlayhead = kf.frame === frame;
              const isActiveOnPlayhead = isOnPlayhead && isKfHi;
              if (isActiveOnPlayhead) {
                ctx.save();
                ctx.translate(x, bcy); ctx.rotate(Math.PI / 4);
                ctx.fillStyle = '#ff6b35'; ctx.globalAlpha = 0.12;
                ctx.fillRect(-size - 3, -size - 3, (size + 3) * 2, (size + 3) * 2);
                ctx.globalAlpha = 1; ctx.restore();
              }
              const glowDiamond = isKfHi && resolvedTheme.value === 'dark';
              ctx.save();
              ctx.translate(x, bcy); ctx.rotate(Math.PI / 4);
              if (glowDiamond) { ctx.shadowColor = '#ff6b35'; ctx.shadowBlur = 5; }
              ctx.fillStyle = isKfHi ? '#ff6b35' : dimDiamond;
              ctx.fillRect(-size / 2, -size / 2, size, size);
              if (glowDiamond) ctx.shadowBlur = 0;
              const light = resolvedTheme.value === 'light';
              if (!(isKfHi && light)) {
                ctx.strokeStyle = isKfHi ? fg(0.5) : fg(0.15);
                ctx.lineWidth = isActiveOnPlayhead ? 1.5 : 0.5;
                ctx.strokeRect(-size / 2, -size / 2, size, size);
              }
              ctx.restore();
            }

            trackY += trackH;
          }
        }
      }
    }

    // End of clipped row area — playhead and ruler markers draw unclipped
    // so they can cross into the ruler band without being cut off.
    ctx.restore();

    // ─── Playhead ───
    const phX = this.frameToX(frame);
    if (phX >= 0 && phX <= W) {
      // Dark mode: give the accent triangle + ruler tick a soft glow so
      // the orange reads as a lit element against the dark panel.
      const glow = resolvedTheme.value === 'dark';
      ctx.save();
      if (glow) {
        ctx.shadowColor = '#ff6b35';
        ctx.shadowBlur = 8;
      }
      ctx.beginPath(); ctx.moveTo(phX, 0); ctx.lineTo(phX, RULER_HEIGHT);
      ctx.strokeStyle = '#ff6b35'; ctx.lineWidth = 2; ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(phX - 6, 0); ctx.lineTo(phX + 6, 0); ctx.lineTo(phX, 8);
      ctx.closePath(); ctx.fillStyle = '#ff6b35'; ctx.fill();
      ctx.restore();

      // Track-area line: no glow (keeps the working area calm).
      ctx.beginPath(); ctx.moveTo(phX, RULER_HEIGHT); ctx.lineTo(phX, H);
      ctx.strokeStyle = accent(0.3); ctx.lineWidth = 1; ctx.stroke();
    }

    // ─── Box select overlay ───
    if (this.boxSelect) {
      const { startX, startY, currentX, currentY } = this.boxSelect;
      const bx = Math.min(startX, currentX);
      const by = Math.min(startY, currentY);
      const bw = Math.abs(currentX - startX);
      const bh = Math.abs(currentY - startY);
      ctx.fillStyle = accent(0.08);
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = accent(0.5);
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(bx + 0.5, by + 0.5, bw, bh);
      ctx.setLineDash([]);
    }
  }

  private roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
}
