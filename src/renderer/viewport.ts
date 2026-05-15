import { Camera, createCamera, screenToWorld, applyCamera } from '../engine/camera';
import {
  metaball, conicalStub, dist, maxConnectionDist,
  mergeTangents, bridgeSources, stubSource, capBridgeHandles, capConeHandles,
  type Circle, type MetaballResult, type ConicalStubResult, type Point, type MergeSource,
} from '../engine/metaball';
import { getCirclePairsFromRelations, bridgePairKey } from '../model/types';
import type { ConnectionParams } from '../model/types';
import { interpolateBridge } from '../engine/interpolation';
import {
  frameStates, currentFrame, project, showDebug,
  selectedGroupId, selectedLayerId, selectedSegmentIdx, setKeyframeAtCurrentFrame,
  setKeyframesAtCurrentFrameBatch,
  cameraZoom, zoomCommand, relationPreviewCircleId, relationHoveredTargetId,
  clearMultiSelection, clipToCanvas,
  selectedMultiLayers, toggleMultiLayer, effectiveMultiLayers,
  hoveredBridge, selectedBridge, selectedBridgeSegmentIdx,
  selectedCanvas,
} from '../model/store';
import { resolvedTheme } from '../model/theme';

/** Shift-drag axis-lock decision. Two-stage so it stays smart at any scale:
 *
 *  • INITIAL pick uses (dx, dy) from the original pointerdown position. The
 *    first decisive direction off the origin chooses the axis.
 *  • SWITCH check uses (rdx, rdy) — the *recent* pointer velocity (delta
 *    from the previous move) — gated by an absolute pixel threshold so
 *    sub-pixel jitter can't flip the lock. Using recent motion (not
 *    cumulative origin delta) means a clear push in the orthogonal
 *    direction switches axes regardless of how far the cumulative drag
 *    has already gone. Without this, a 500px X-drag needs 600px of
 *    accumulated Y to flip, which feels broken at large distances.
 *
 *  Ratios are intentionally low (1.2) since the recent-velocity signal is
 *  intent-driven; the absolute threshold (4 world px) provides the
 *  stability that ratio-only checks would lose at small scales. */
const AXIS_SWITCH_RATIO = 1.2;
const AXIS_SWITCH_MIN_PX = 4;
function pickLockAxis(
  dx: number,
  dy: number,
  rdx: number,
  rdy: number,
  current: 'x' | 'y' | null,
): 'x' | 'y' | null {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax < 0.5 && ay < 0.5) return current;
  if (current === null) return ax >= ay ? 'x' : 'y';
  const rax = Math.abs(rdx);
  const ray = Math.abs(rdy);
  if (current === 'x' && ray > AXIS_SWITCH_MIN_PX && ray > rax * AXIS_SWITCH_RATIO) return 'y';
  if (current === 'y' && rax > AXIS_SWITCH_MIN_PX && rax > ray * AXIS_SWITCH_RATIO) return 'x';
  return current;
}

/** Snap distance in screen pixels (converted to world units per-call by
 *  dividing by camera zoom). Picked to feel ~Figma-like: close enough to
 *  catch intentional alignment, loose enough that you don't fight it. */
const SNAP_SCREEN_PX = 6;

/** Find the closest snap between any value in `sources` (positions on the
 *  dragged ball — center / leading edge / trailing edge along one axis)
 *  and any value in `targets` (the same three on every *other* ball).
 *
 *  Returns the offset to apply to the dragged ball's coordinate plus the
 *  matching target value (used to draw the alignment guide). Returns null
 *  when no pair is within `threshold`. */
function findSnap(
  sources: number[],
  targets: number[],
  threshold: number,
): { offset: number; guideAt: number } | null {
  let best: { offset: number; guideAt: number } | null = null;
  for (const s of sources) {
    for (const t of targets) {
      const diff = t - s;
      const abs = Math.abs(diff);
      if (abs <= threshold && (!best || abs < Math.abs(best.offset))) {
        best = { offset: diff, guideAt: t };
      }
    }
  }
  return best;
}

/** Returns canvas-chrome colors derived from the current theme. */
function themeColors() {
  const light = resolvedTheme.value === 'light';
  return {
    grid: light ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.02)',
    gridOutside: light ? 'rgba(0,0,0,0.02)' : 'rgba(255,255,255,0.008)',
    outside: light ? '#F7F7F7' : 'rgba(0,0,0,0.35)',
    // Soft off-white canvas in light mode — slightly brighter than the
    // cream viewport bg (#FBFAF7) so the work area still reads as "the
    // page," but without the harsh pure-white glare.
    canvasFill: light ? '#FAFAFA' : 'rgba(255,255,255,0.025)',
    canvasBorder: light ? 'rgba(0,0,0,0.22)' : 'rgba(255,255,255,0.12)',
    corner: light ? 'rgba(0,0,0,0.35)' : 'rgba(255,255,255,0.2)',
    // Rulers: plain white in light (no cream tint) to match the clean
    // document look; in dark mode tint with a near-black so the strip
    // reads as ruler chrome instead of a washed-out grey.
    rulerBg: light ? 'rgba(255,255,255,0.50)' : 'rgba(18,18,20,0.55)',
    rulerBgCorner: light ? 'rgba(255,255,255,0.60)' : 'rgba(18,18,20,0.70)',
    // Solid base painted under the blurred copy so the blur's faded
    // edges (kernel sampling beyond canvas bounds) compose on a clean
    // surface instead of mixing with the sharp original underneath.
    rulerBase: light ? '#FBFAF7' : '#121214',
    rulerBorder: light ? 'rgba(0,0,0,0.10)' : 'rgba(255,255,255,0.06)',
    tickMajor: light ? 'rgba(0,0,0,0.40)' : 'rgba(255,255,255,0.25)',
    tickMinor: light ? 'rgba(0,0,0,0.15)' : 'rgba(255,255,255,0.08)',
    tickLabel: light ? 'rgba(0,0,0,0.55)' : 'rgba(255,255,255,0.35)',
  };
}

export class ViewportRenderer {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  cam: Camera = createCamera();
  width = 0;
  height = 0;
  dpr = 1;
  private rafId = 0;
  // Reused offscreen canvas for ruler backdrop-blur. Allocating once and
  // reusing avoids per-frame GC pressure from temporary canvases.
  private rulerBlurCanvas: HTMLCanvasElement | null = null;

  // Interaction state
  //
  // Single-target drag uses `circleIdx + offsetX/offsetY` on the primary
  // group; multi-target drag stores an anchor (the world point grabbed) and
  // every target's origin so we can translate them rigidly by (world − anchor).
  // The multi path also handles shift axis-lock and batches writes via
  // setKeyframesAtCurrentFrameBatch to avoid N project mutations per frame.
  private dragging:
    | {
        mode: 'single';
        groupId: string;
        circleIdx: number;
        offsetX: number;
        offsetY: number;
        origX: number;
        origY: number;
        lockAxis: 'x' | 'y' | null;
        prevWorldX: number;
        prevWorldY: number;
      }
    | {
        mode: 'multi';
        anchorX: number;
        anchorY: number;
        targets: Array<{ layerId: string; origX: number; origY: number }>;
        lockAxis: 'x' | 'y' | null;
        prevWorldX: number;
        prevWorldY: number;
      }
    | null = null;
  private panning = false;
  private panStart = { x: 0, y: 0 };
  private camStart = { x: 0, y: 0 };
  private animTime = 0;
  // Axis-lock guide shown while shift-dragging. The line passes through
  // (x, y) in world space and runs along the locked axis ('x' = horizontal
  // line, 'y' = vertical line). Cleared on pointer-up or when shift is
  // released mid-drag.
  private axisGuide: { axis: 'x' | 'y'; x: number; y: number } | null = null;
  // Snap guides shown while dragging when the dragged ball's center or
  // edges align to another ball's center / left / right / top / bottom.
  // Multiple guides can be active (e.g. an X-snap + a Y-snap firing
  // together). Cleared on pointer-up or when no candidate is in range.
  private snapGuides: Array<{ axis: 'x' | 'y'; value: number }> = [];
  // Track last-seen project canvas dimensions so we can keep the visual
  // centre fixed when the user changes width/height — the canvas rect is
  // anchored at world (0,0), so we shift the camera by half the delta to
  // make it appear to grow/shrink from its own centre.
  private prevVpW = 0;
  private prevVpH = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    const vp0 = project.value.viewport;
    this.prevVpW = vp0.width;
    this.prevVpH = vp0.height;
    // Queue a fit-to-viewport + centre command BEFORE the first resize so
    // the very first render picks it up — otherwise the user sees one
    // frame at the raw camera defaults before the fit lands.
    zoomCommand.value = { zoom: -1, centerOnCanvas: true };
    this.resize();
    this.bindEvents();
    this.start();
  }

  resize(): void {
    this.dpr = window.devicePixelRatio || 1;
    const rect = this.canvas.getBoundingClientRect();
    // Shift camera by half the delta of the viewport element's size so
    // the project canvas stays anchored to the visible centre when the
    // browser window (or surrounding panels) resize.
    const prevW = this.width;
    const prevH = this.height;
    if (prevW && prevH) {
      this.cam.x += (rect.width - prevW) / 2;
      this.cam.y += (rect.height - prevH) / 2;
    }
    this.width = rect.width;
    this.height = rect.height;
    const pxW = Math.round(this.width * this.dpr);
    const pxH = Math.round(this.height * this.dpr);
    // Only touch canvas.width/height when they actually change — any
    // assignment clears the canvas to transparent, which causes a one-
    // frame blink while we wait for the next requestAnimationFrame.
    if (this.canvas.width !== pxW) this.canvas.width = pxW;
    if (this.canvas.height !== pxH) this.canvas.height = pxH;
    this.clampCam();
    // Draw immediately so the new dimensions are filled in the same
    // frame the browser just invalidated — no visible blank gap.
    this.render();
  }

  private bindEvents(): void {
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
  }

  destroy(): void {
    cancelAnimationFrame(this.rafId);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('wheel', this.onWheel);
  }

  private start(): void {
    const loop = () => {
      this.render();
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  // ─── Interaction ───

  private onPointerDown = (e: PointerEvent): void => {
    const world = screenToWorld(e.offsetX, e.offsetY, this.cam, this.width, this.height);
    const states = frameStates.value;

    // Check circles (reverse order for z-order)
    for (let gi = states.length - 1; gi >= 0; gi--) {
      const gs = states[gi];
      if (!gs.visible) continue;

      for (let ci = gs.circles.length - 1; ci >= 0; ci--) {
        const cs = gs.circles[ci];
        const circle = { x: cs.x, y: cs.y, r: cs.r };
        if (Math.hypot(world.x - circle.x, world.y - circle.y) < circle.r + 10 / this.cam.zoom) {
          const grp = project.value.groups.find(g => g.id === gs.groupId);
          const layerId = grp?.circles[ci].id;

          // Shift+click → toggle this layer in the multi-set and DON'T
          // start a drag. This mirrors the layer-sidebar shift-click and
          // is how users extend a selection across multiple groups.
          if (e.shiftKey && layerId) {
            toggleMultiLayer(gs.groupId, layerId);
            return;
          }

          // If the clicked circle is part of an active multi-selection
          // (explicit OR promoted from full-keyframe coverage), drag the
          // entire set rigidly. Capture every target's current origin so
          // the translation is `world - anchor`, even across groups.
          const effMulti = effectiveMultiLayers.value;
          if (layerId && effMulti.has(layerId) && effMulti.size >= 2) {
            const targets: Array<{ layerId: string; origX: number; origY: number }> = [];
            for (const gsi of states) {
              if (!gsi.visible) continue;
              const gdi = project.value.groups.find(g => g.id === gsi.groupId);
              if (!gdi) continue;
              for (let k = 0; k < gdi.circles.length; k++) {
                const lid = gdi.circles[k].id;
                if (!effMulti.has(lid)) continue;
                if (k >= gsi.circles.length) continue;
                const cs2 = gsi.circles[k];
                targets.push({ layerId: lid, origX: cs2.x, origY: cs2.y });
              }
            }
            this.dragging = {
              mode: 'multi',
              anchorX: world.x,
              anchorY: world.y,
              targets,
              lockAxis: null,
              prevWorldX: world.x,
              prevWorldY: world.y,
            };
            // Keep primary in sync with the last-clicked circle — the
            // editor panel should follow what the user just grabbed.
            selectedGroupId.value = gs.groupId;
            selectedLayerId.value = layerId;
            this.canvas.setPointerCapture(e.pointerId);
            return;
          }

          // Plain click → replace any existing multi-selection with this
          // single circle, then start dragging it.
          if (selectedMultiLayers.value.size) {
            selectedMultiLayers.value = new Set();
          }
          this.dragging = {
            mode: 'single',
            groupId: gs.groupId,
            circleIdx: ci,
            offsetX: world.x - circle.x,
            offsetY: world.y - circle.y,
            origX: circle.x,
            origY: circle.y,
            lockAxis: null,
            prevWorldX: world.x,
            prevWorldY: world.y,
          };
          selectedGroupId.value = gs.groupId;
          if (layerId) selectedLayerId.value = layerId;
          selectedCanvas.value = false;
          this.canvas.setPointerCapture(e.pointerId);
          return;
        }
      }
    }

    // Missed every circle — deselect group/layer/segment, bridge, and any
    // multi-selections, then promote the canvas itself as the focus so
    // the right sidebar can show its inspector (bg color, dimensions…).
    selectedGroupId.value = null;
    selectedLayerId.value = null;
    selectedSegmentIdx.value = null;
    selectedBridge.value = null;
    selectedBridgeSegmentIdx.value = null;
    clearMultiSelection();
    selectedCanvas.value = true;

    // Pan
    this.panning = true;
    this.panStart = { x: e.clientX, y: e.clientY };
    this.camStart = { x: this.cam.x, y: this.cam.y };
    this.canvas.setPointerCapture(e.pointerId);
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (this.dragging) {
      const world = screenToWorld(e.offsetX, e.offsetY, this.cam, this.width, this.height);

      if (this.dragging.mode === 'single') {
        const { groupId, circleIdx, offsetX, offsetY, origX, origY, prevWorldX, prevWorldY } = this.dragging;
        const group = project.value.groups.find(g => g.id === groupId);
        if (!group) return;
        const layer = group.circles[circleIdx];

        let nx = world.x - offsetX;
        let ny = world.y - offsetY;
        if (e.shiftKey) {
          const dx = nx - origX;
          const dy = ny - origY;
          const rdx = world.x - prevWorldX;
          const rdy = world.y - prevWorldY;
          this.dragging.lockAxis = pickLockAxis(dx, dy, rdx, rdy, this.dragging.lockAxis);
          if (this.dragging.lockAxis === 'x') {
            ny = origY;
            this.axisGuide = { axis: 'x', x: origX, y: origY };
          } else if (this.dragging.lockAxis === 'y') {
            nx = origX;
            this.axisGuide = { axis: 'y', x: origX, y: origY };
          }
          // Axis-lock and snapping fight each other; skip snap while shift held.
          this.snapGuides = [];
        } else {
          this.dragging.lockAxis = null;
          this.axisGuide = null;
          ({ x: nx, y: ny } = this.applySnap(layer.id, nx, ny));
        }
        this.dragging.prevWorldX = world.x;
        this.dragging.prevWorldY = world.y;
        setKeyframeAtCurrentFrame(layer.id, { x: nx, y: ny });
      } else {
        // Multi-target rigid translate.
        const { anchorX, anchorY, targets } = this.dragging;
        let dx = world.x - anchorX;
        let dy = world.y - anchorY;
        // Shift axis-lock: whichever axis has the larger magnitude wins,
        // the other is zeroed. Applied to the shared delta so every target
        // moves together on the same axis.
        if (e.shiftKey) {
          const rdx = world.x - this.dragging.prevWorldX;
          const rdy = world.y - this.dragging.prevWorldY;
          this.dragging.lockAxis = pickLockAxis(dx, dy, rdx, rdy, this.dragging.lockAxis);
          if (this.dragging.lockAxis === 'x') {
            dy = 0;
            this.axisGuide = { axis: 'x', x: anchorX, y: anchorY };
          } else if (this.dragging.lockAxis === 'y') {
            dx = 0;
            this.axisGuide = { axis: 'y', x: anchorX, y: anchorY };
          }
          this.snapGuides = [];
        } else {
          this.dragging.lockAxis = null;
          this.axisGuide = null;
          // Pick the primary (last-clicked) target to drive the snap; if it
          // can't be found fall back to the first. Snap returns an adjusted
          // (px, py) for that one ball, from which we derive a corrected
          // (dx, dy) the whole group inherits.
          const primaryId = selectedLayerId.value;
          const primary = (primaryId && targets.find(t => t.layerId === primaryId)) || targets[0];
          if (primary) {
            const px0 = primary.origX + dx;
            const py0 = primary.origY + dy;
            const { x: px, y: py } = this.applySnap(primary.layerId, px0, py0);
            dx = px - primary.origX;
            dy = py - primary.origY;
          }
        }
        this.dragging.prevWorldX = world.x;
        this.dragging.prevWorldY = world.y;
        const updates = new Map<string, { x: number; y: number }>();
        for (const t of targets) {
          updates.set(t.layerId, { x: t.origX + dx, y: t.origY + dy });
        }
        setKeyframesAtCurrentFrameBatch(updates);
      }
    } else if (this.panning) {
      this.cam.x = this.camStart.x + (e.clientX - this.panStart.x) / this.cam.zoom;
      this.cam.y = this.camStart.y + (e.clientY - this.panStart.y) / this.cam.zoom;
      this.clampCam();
    }
  };

  private onPointerUp = (): void => {
    this.dragging = null;
    this.panning = false;
    this.axisGuide = null;
    this.snapGuides = [];
  };

  /** Snap the proposed (nx, ny) for layer `draggedId` against every other
   *  visible ball's center / left / right / top / bottom at the current
   *  frame. Updates `this.snapGuides` to reflect which alignments fired.
   *  Returns the adjusted position. Pure aside from the guide assignment. */
  private applySnap(draggedId: string, nx: number, ny: number): { x: number; y: number } {
    const threshold = SNAP_SCREEN_PX / this.cam.zoom;
    const states = frameStates.value;

    // Locate dragged ball's interpolated radius — needed because we snap
    // its edges, not just its center.
    let draggedR = 0;
    for (const gs of states) {
      const gd = project.value.groups.find(g => g.id === gs.groupId);
      if (!gd) continue;
      for (let i = 0; i < gd.circles.length; i++) {
        if (gd.circles[i].id === draggedId && i < gs.circles.length) {
          draggedR = gs.circles[i].r;
          break;
        }
      }
    }

    // Collect candidate target positions across every OTHER visible ball.
    const targetXs: number[] = [];
    const targetYs: number[] = [];
    for (const gs of states) {
      if (!gs.visible) continue;
      const gd = project.value.groups.find(g => g.id === gs.groupId);
      if (!gd) continue;
      for (let i = 0; i < gd.circles.length; i++) {
        const lid = gd.circles[i].id;
        if (lid === draggedId) continue;
        if (i >= gs.circles.length) continue;
        const c = gs.circles[i];
        targetXs.push(c.x, c.x - c.r, c.x + c.r);
        targetYs.push(c.y, c.y - c.r, c.y + c.r);
      }
    }

    const guides: Array<{ axis: 'x' | 'y'; value: number }> = [];

    if (targetXs.length) {
      const sx = [nx, nx - draggedR, nx + draggedR];
      const snap = findSnap(sx, targetXs, threshold);
      if (snap) {
        nx += snap.offset;
        guides.push({ axis: 'y', value: snap.guideAt }); // vertical line at this X
      }
    }
    if (targetYs.length) {
      const sy = [ny, ny - draggedR, ny + draggedR];
      const snap = findSnap(sy, targetYs, threshold);
      if (snap) {
        ny += snap.offset;
        guides.push({ axis: 'x', value: snap.guideAt }); // horizontal line at this Y
      }
    }

    this.snapGuides = guides;
    return { x: nx, y: ny };
  }

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const world = screenToWorld(e.offsetX, e.offsetY, this.cam, this.width, this.height);

    // Zoom toward cursor
    const zoomFactor = e.deltaY > 0 ? 0.92 : 1.08;
    this.cam.zoom = Math.max(0.15, Math.min(8, this.cam.zoom * zoomFactor));
    const worldAfter = screenToWorld(e.offsetX, e.offsetY, this.cam, this.width, this.height);
    this.cam.x += worldAfter.x - world.x;
    this.cam.y += worldAfter.y - world.y;
    this.clampCam();
  };

  /** Keep the canvas from being panned far from the work area. The
   *  constraint is on the view's *world-space centre*, not the raw
   *  cam.x/y offset, because what the user actually sees depends on
   *  zoom. We require the view centre to lie within an expanded
   *  canvas rect: canvas bounds padded by a margin. The margin is
   *  `min(half visible area, half the canvas)` — at HIGH zoom it's
   *  half the visible area (so the canvas edge can reach the screen
   *  centre for detail work); at LOW zoom it caps out at half the
   *  canvas, preventing the user from drifting so far out that the
   *  canvas becomes a tiny speck in the middle of a grey sea. */
  private clampCam(): void {
    const vp = project.value.viewport;
    const W = this.width, H = this.height, zoom = this.cam.zoom;
    if (!W || !H || !zoom) return;
    const visW = W / zoom;
    const visH = H / zoom;
    const marginX = Math.min(visW * 0.5, vp.width * 0.5);
    const marginY = Math.min(visH * 0.5, vp.height * 0.5);
    // Screen-centre world position = W/2 − cam.x. Invert to get cam.x
    // range for the allowed centre range [−marginX, vp.width + marginX].
    const minCamX = W / 2 - vp.width - marginX;
    const maxCamX = W / 2 + marginX;
    const minCamY = H / 2 - vp.height - marginY;
    const maxCamY = H / 2 + marginY;
    this.cam.x = Math.max(minCamX, Math.min(maxCamX, this.cam.x));
    this.cam.y = Math.max(minCamY, Math.min(maxCamY, this.cam.y));
  }

  // ─── Rendering ───

  render(): void {
    const ctx = this.ctx;
    const W = this.width, H = this.height;

    // Handle zoom commands from UI
    const cmd = zoomCommand.value;
    if (cmd) {
      zoomCommand.value = null;
      if (cmd.zoom === -1) {
        // "Fit" — calculate zoom to fit canvas in viewport with padding
        const vp = project.value.viewport;
        const padFactor = 0.9;
        const zx = (W * padFactor) / vp.width;
        const zy = (H * padFactor) / vp.height;
        this.cam.zoom = Math.min(zx, zy);
      } else {
        this.cam.zoom = cmd.zoom;
      }
      if (cmd.centerOnCanvas) {
        const vp = project.value.viewport;
        this.cam.x = W / 2 - vp.width / 2;
        this.cam.y = H / 2 - vp.height / 2;
      }
      this.clampCam();
    }

    // When the project canvas dimensions change, re-fit and recenter so
    // the canvas stays centered in the viewport at a "fit" zoom — this
    // makes the rect appear to grow/shrink symmetrically from its centre.
    const vpNow = project.value.viewport;
    if (vpNow.width !== this.prevVpW || vpNow.height !== this.prevVpH) {
      this.prevVpW = vpNow.width;
      this.prevVpH = vpNow.height;
      const padFactor = 0.9;
      const zx = (W * padFactor) / vpNow.width;
      const zy = (H * padFactor) / vpNow.height;
      this.cam.zoom = Math.min(zx, zy);
      this.cam.x = W / 2 - vpNow.width / 2;
      this.cam.y = H / 2 - vpNow.height / 2;
      this.clampCam();
    }

    // Sync zoom to store for UI display
    cameraZoom.value = this.cam.zoom;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    applyCamera(ctx, this.cam, this.dpr, W, H);

    // Order matters: paint the canvas fill + outside overlay first,
    // THEN the grid (so grid lines sit ON TOP of the white canvas and
    // are visible inside it), THEN the canvas border + corner markers
    // on top of both.
    this.drawCanvasFill(ctx);
    this.drawGrid(ctx, W, H);
    this.drawCanvasBorder(ctx);

    const states = frameStates.value;
    const debug = showDebug.value;
    const groups = project.value.groups;

    const rpt = relationPreviewCircleId.value !== null ? 1 : 0;

    // Sort: during relation preview, draw selected group last (on top)
    const sortedStates = rpt > 0
      ? [...states].sort((a, b) => {
          const aActive = a.groupId === selectedGroupId.value ? 1 : 0;
          const bActive = b.groupId === selectedGroupId.value ? 1 : 0;
          return aActive - bActive;
        })
      : states;

    for (const gs of sortedStates) {
      if (!gs.visible) continue;

      const circles: Circle[] = gs.circles.map(cs => ({ x: cs.x, y: cs.y, r: cs.r }));
      const groupData = groups.find(g => g.id === gs.groupId);
      // `connectionProgress` (default 1) fades the bridges/stubs continuously:
      // scale the parameters that control "how much the circles want to
      // join" — bulge (`vFactor`), proximity bias, break-zone reach, and
      // hole-fill triangle. Visual thickness (`lineThickRatio`,
      // `handleSize`) is left alone: the bridge gets *narrower in shape*,
      // not *thinner in stroke*, as it fades to nothing.
      const cprogDefault = Math.max(0, Math.min(1, groupData?.connectionProgress ?? 1));
      const baseConn = gs.connection;
      // Group-level conn (used by phases that operate on shared geometry —
      // tangent merging, hole-fill thresholds — where a single shared
      // value is the right semantics; per-pair scaling lives below in the
      // pair-render phase).
      const conn: ConnectionParams = cprogDefault >= 1 ? baseConn : {
        ...baseConn,
        vFactor: baseConn.vFactor * cprogDefault,
        proximityWeight: (baseConn.proximityWeight ?? 0.7) * cprogDefault,
        breakZoneFactor: baseConn.breakZoneFactor * cprogDefault,
        holeFillThreshold: (baseConn.holeFillThreshold ?? 0.85) * cprogDefault,
      };
      // Per-pair conn: bridges with their own keyframe timeline override
      // the group-level cprog, sampled at the current frame. Falls back
      // to cprogDefault when the pair has no bridge timeline.
      const scaleConn = (cp: number): ConnectionParams => cp >= 1 ? baseConn : {
        ...baseConn,
        vFactor: baseConn.vFactor * cp,
        proximityWeight: (baseConn.proximityWeight ?? 0.7) * cp,
        breakZoneFactor: baseConn.breakZoneFactor * cp,
        holeFillThreshold: (baseConn.holeFillThreshold ?? 0.85) * cp,
      };
      const frameNow = currentFrame.value;
      const cprogFor = (i: number, j: number): number => {
        if (!groupData) return cprogDefault;
        const idA = groupData.circles[i]?.id;
        const idB = groupData.circles[j]?.id;
        if (!idA || !idB) return cprogDefault;
        const sampled = interpolateBridge(groupData.bridges?.[bridgePairKey(idA, idB)], frameNow);
        return sampled !== null ? sampled : cprogDefault;
      };
      const originalColor = groupData?.color ?? '#e8e4de';

      // During relation preview: selected group → muted, others → faded into the page.
      //
      // In DARK mode we lerp toward mid-to-near-bg grays (the fill fades down
      // in lightness). In LIGHT mode we instead lerp toward *lighter* tones
      // close to the canvas bg (#f6f5f2) so muted shapes fade UP into the
      // page rather than turning visibly darker than the background — the
      // orange selection ring keeps the active circle identifiable on its own.
      const isActiveGroup = gs.groupId === selectedGroupId.value;
      let blobColor = originalColor;
      if (rpt > 0) {
        const light = resolvedTheme.value === 'light';
        const activeMute   = light ? '#e0ddd5' : '#888888';
        const inactiveMute = light ? '#eeece6' : '#1a1a1e';
        blobColor = lerpColor(originalColor, isActiveGroup ? activeMute : inactiveMute, rpt);
      }
      const pairs = groupData ? getCirclePairsFromRelations(groupData.circles) : [];

      // ── Optional canvas clip ──
      // When clipToCanvas is on, every pixel of the metaball fills + stubs
      // below is confined to the project canvas rect — a preview of what
      // the exported frame actually contains. Selection rings and relation
      // previews are drawn AFTER ctx.restore() so they remain visible even
      // when a circle extends past the canvas edge.
      const doClip = clipToCanvas.value;
      if (doClip) {
        ctx.save();
        const vp = project.value.viewport;
        ctx.beginPath();
        ctx.rect(0, 0, vp.width, vp.height);
        ctx.clip();
      }

      // Bridge-hover fade: when the user is hovering a bridge row in the
      // sidebar, dim every circle that isn't one of the bridge's two
      // endpoints (and likewise non-pair bridges/stubs). Reads the same
      // pair indices below so phase-1 connector geometry can apply the
      // same alpha rule.
      const hb = hoveredBridge.value;
      const hbIndices = new Set<number>();
      if (hb && groupData && hb.groupId === groupData.id) {
        const [hbA, hbB] = hb.pairKey.split('__');
        const ia = groupData.circles.findIndex(c => c.id === hbA);
        const ib = groupData.circles.findIndex(c => c.id === hbB);
        if (ia >= 0) hbIndices.add(ia);
        if (ib >= 0) hbIndices.add(ib);
      }
      const fadingForHover = hbIndices.size > 0;
      const FADE_ALPHA = 0.2;
      // Instead of fading muted items with globalAlpha (which makes
      // overlapping muted shapes accumulate to visibly darker patches),
      // paint them in a pre-mixed solid color that matches what blob
      // would look like at FADE_ALPHA over the canvas bg. Solid +
      // overlap = same color = no visible overlap soup.
      const fadeBg = resolvedTheme.value === 'light' ? '#FAFAFA' : '#121214';
      const mutedBlobColor = fadingForHover
        ? lerpColor(blobColor, fadeBg, 1 - FADE_ALPHA)
        : blobColor;
      const colorFor = (mutedFlag: boolean) => mutedFlag ? mutedBlobColor : blobColor;


      // ── Phase 1: compute every pair's connector (bridge or stub pair) ──
      interface PairRender {
        kind: 'bridge' | 'stub' | 'none';
        mb?: MetaballResult;
        stub1?: ConicalStubResult;
        stub2?: ConicalStubResult;
      }
      // Treat anything below this as "fully off" — the bridge contributes
      // no bulge, no stub, no hole-fill participation, no merge source.
      // 1e-3 is well below visual contribution threshold yet large enough
      // to absorb floating-point noise around an explicit-zero keyframe.
      const CP_OFF = 1e-3;

      const renders: PairRender[] = pairs.map(([i, j]) => {
        const c1 = circles[i], c2 = circles[j];
        const d = dist(c1, c2);
        const cp = cprogFor(i, j);
        if (cp <= CP_OFF) return { kind: 'none' };
        const pairConn = scaleConn(cp);
        const maxDist = maxConnectionDist(c1.r, c2.r);
        const breakZone = (c1.r + c2.r) * pairConn.breakZoneFactor;
        const mb = metaball(c1, c2, pairConn.vFactor, pairConn.handleSize, pairConn.lineThickRatio, pairConn.proximityWeight ?? 0.7, pairConn.proximityCurve ?? 1);
        if (mb) return { kind: 'bridge', mb };
        if (d <= maxDist + breakZone && d > Math.abs(c1.r - c2.r)) {
          const breakT = Math.max(0, Math.min(1, (d - maxDist) / breakZone));
          // First pass: let each cone compute its natural length.
          let stub1 = conicalStub(c1, c2, breakT, pairConn.lineThickRatio, pairConn.vFactor, pairConn.breakReach, pairConn.breakEasePow, pairConn.breakEasing);
          let stub2 = conicalStub(c2, c1, breakT, pairConn.lineThickRatio, pairConn.vFactor, pairConn.breakReach, pairConn.breakEasePow, pairConn.breakEasing);
          // Within-pair anti-intersection: if the two cones would overrun
          // each other along the c1↔c2 axis, cap them proportionally so
          // their tips meet at (or just short of) the shared midpoint
          // without the polygons crossing. Leave a small SAFETY gap so
          // the two fills kiss rather than overlap — overlap creates a
          // visible sliver/X where their edges cross.
          const gap = d - c1.r - c2.r;
          const SAFETY = 1e-3;
          const totalReach = stub1.coneLen + stub2.coneLen;
          if (totalReach > gap - SAFETY && totalReach > 0 && gap > 0) {
            const allowed = Math.max(0, gap - SAFETY);
            const share = allowed / totalReach;
            const cap1 = stub1.coneLen * share;
            const cap2 = stub2.coneLen * share;
            stub1 = conicalStub(c1, c2, breakT, pairConn.lineThickRatio, pairConn.vFactor, pairConn.breakReach, pairConn.breakEasePow, pairConn.breakEasing, cap1);
            stub2 = conicalStub(c2, c1, breakT, pairConn.lineThickRatio, pairConn.vFactor, pairConn.breakReach, pairConn.breakEasePow, pairConn.breakEasing, cap2);
          }
          return { kind: 'stub', stub1, stub2 };
        }
        return { kind: 'none' };
      });

      // ── Phase 2: gather merge sources from bridges + cones, then merge ──
      const sources: MergeSource[] = [];
      for (let pi = 0; pi < renders.length; pi++) {
        const r = renders[pi];
        const [i, j] = pairs[pi];
        if (r.kind === 'bridge' && r.mb) {
          sources.push(...bridgeSources(pi, i, j, circles, r.mb));
        } else if (r.kind === 'stub' && r.stub1 && r.stub2) {
          const ci = circles[i], cj = circles[j];
          sources.push(stubSource(`s${pi}a`, i, Math.atan2(cj.y - ci.y, cj.x - ci.x), r.stub1));
          sources.push(stubSource(`s${pi}b`, j, Math.atan2(ci.y - cj.y, ci.x - cj.x), r.stub2));
        }
      }
      if (sources.length > 1) {
        mergeTangents(circles, sources, conn.mergeScale ?? 1, conn.mergeGap ?? 0, conn.mergeSibClamp ?? 0.5);
      }

      // ── Phase 2a: handle non-crossing cap ──
      // On a bridge, the two handle segments leaving the same circle
      // (h1/h2 on c_a, h3/h4 on c_b) must not cross each other —
      // otherwise the two bezier sides cross and the fill shows an X
      // pinch. Same rule holds for a conical stub at its wide end
      // (p1/h1 and p2/h2 on the circle). Intrinsic to the curve,
      // independent of merging: run on every connector after merge has
      // finalised the tangent positions.
      for (const r of renders) {
        if (r.kind === 'bridge' && r.mb) capBridgeHandles(r.mb);
        else if (r.kind === 'stub') {
          if (r.stub1) capConeHandles(r.stub1);
          if (r.stub2) capConeHandles(r.stub2);
        }
      }

      // ── Phase 2b: fill enclosed triangular holes ──
      // For every triple (i,j,k) where all three pairs are bridges,
      // find each circle's inward-facing tangent (closest to the triple's
      // centroid) and fill that triangle with blobColor — covers the
      // negative space in the middle of three close circles.
      const pairIdxByKey = new Map<string, number>();
      for (let pi = 0; pi < pairs.length; pi++) {
        const [a, b] = pairs[pi];
        pairIdxByKey.set(a < b ? `${a}-${b}` : `${b}-${a}`, pi);
      }
      const keyOf = (a: number, b: number) => a < b ? `${a}-${b}` : `${b}-${a}`;
      const TWO_PI = Math.PI * 2;
      // For a given bridge `pi` and circle `n` on that bridge, return the
      // tangent + handle on n AND on the other circle, for the bridge side
      // facing the centroid (cx, cy). This side's bezier is the edge of
      // the bridge that bounds the hole.
      const bridgeHoleSide = (pi: number, n: number, cx: number, cy: number)
        : { pOnN: Point; hOnN: Point; pOnOther: Point; hOnOther: Point } | null => {
        const r = renders[pi];
        if (r.kind !== 'bridge' || !r.mb) return null;
        const mb = r.mb;
        const [a, b] = pairs[pi];
        const d2 = (p: Point) => (p.x - cx) ** 2 + (p.y - cy) ** 2;
        if (a === n) {
          return d2(mb.p1) < d2(mb.p2)
            ? { pOnN: mb.p1, hOnN: mb.h1, pOnOther: mb.p3, hOnOther: mb.h3 }
            : { pOnN: mb.p2, hOnN: mb.h2, pOnOther: mb.p4, hOnOther: mb.h4 };
        }
        if (b === n) {
          return d2(mb.p3) < d2(mb.p4)
            ? { pOnN: mb.p3, hOnN: mb.h3, pOnOther: mb.p1, hOnOther: mb.h1 }
            : { pOnN: mb.p4, hOnN: mb.h4, pOnOther: mb.p2, hOnOther: mb.h2 };
        }
        return null;
      };
      for (let i = 0; i < circles.length; i++) {
        for (let j = i + 1; j < circles.length; j++) {
          for (let k = j + 1; k < circles.length; k++) {
            const pij = pairIdxByKey.get(keyOf(i, j));
            const pjk = pairIdxByKey.get(keyOf(j, k));
            const pik = pairIdxByKey.get(keyOf(i, k));
            if (pij === undefined || pjk === undefined || pik === undefined) continue;
            if (renders[pij].kind !== 'bridge' || renders[pjk].kind !== 'bridge' || renders[pik].kind !== 'bridge') continue;
            const cx = (circles[i].x + circles[j].x + circles[k].x) / 3;
            const cy = (circles[i].y + circles[j].y + circles[k].y) / 3;

            // Threshold gate: only fill when the centroid is close to
            // (or inside) every circle — otherwise the "hole" is too
            // large to plausibly cap.
            const threshold = conn.holeFillThreshold ?? 0.5;
            let withinThreshold = true;
            for (const n of [i, j, k]) {
              const cn = circles[n];
              const edgeDist = Math.hypot(cx - cn.x, cy - cn.y) - cn.r;
              if (edgeDist > cn.r * threshold) { withinThreshold = false; break; }
            }
            if (!withinThreshold) continue;

            // Walk triangle i → j → k → i. For each circle n collect the
            // hole-facing bridge side going to the NEXT circle — its
            // bezier edge + the pair of tangents / handles on both ends.
            const order = [i, j, k];
            const bridgeIdxFor = (a: number, b: number) => pairIdxByKey.get(keyOf(a, b))!;
            const sides: ReturnType<typeof bridgeHoleSide>[] = [];
            let ok = true;
            for (let idx = 0; idx < 3; idx++) {
              const n = order[idx];
              const next = order[(idx + 1) % 3];
              const s = bridgeHoleSide(bridgeIdxFor(n, next), n, cx, cy);
              if (!s) { ok = false; break; }
              sides.push(s);
            }
            if (!ok) continue;

            // Path: start at circle i's hole-tangent from bridge k→i
            // (== sides[2].pOnOther, the far end of k's outgoing side).
            // Then for each circle: arc from incoming tangent to outgoing
            // tangent, then bezier along the outgoing bridge edge.
            ctx.beginPath();
            const startP = sides[2]!.pOnOther;
            ctx.moveTo(startP.x, startP.y);
            for (let idx = 0; idx < 3; idx++) {
              const c = circles[order[idx]];
              const incoming = sides[(idx + 2) % 3]!.pOnOther; // tangent arriving on this circle
              const outgoing = sides[idx]!.pOnN;               // tangent leaving this circle
              const aIn  = Math.atan2(incoming.y - c.y, incoming.x - c.x);
              const aOut = Math.atan2(outgoing.y - c.y, outgoing.x - c.x);
              const cDir = Math.atan2(cy - c.y, cx - c.x);
              const sweepInc = (aOut - aIn + TWO_PI) % TWO_PI;
              const offInc   = (cDir - aIn + TWO_PI) % TWO_PI;
              const useIncreasing = offInc <= sweepInc;
              // Arc along the hole-facing side of this circle (may be
              // near-zero when merge fired — that's fine).
              ctx.arc(c.x, c.y, c.r, aIn, aOut, !useIncreasing);
              // Follow the outgoing bridge's hole-side bezier to the
              // next circle.
              const side = sides[idx]!;
              ctx.bezierCurveTo(
                side.hOnN.x, side.hOnN.y,
                side.hOnOther.x, side.hOnOther.y,
                side.pOnOther.x, side.pOnOther.y
              );
            }
            ctx.closePath();
            // If any of the three circles is muted, this hole bridges
            // muted geometry — fill in the pre-mixed muted color so it
            // composites flat with neighbouring muted bridges/circles.
            const tripleMuted = fadingForHover
              && (!hbIndices.has(i) || !hbIndices.has(j) || !hbIndices.has(k));
            ctx.fillStyle = colorFor(tripleMuted);
            ctx.fill();
          }
        }
      }

      // ── Phase 2.5: draw circles as "disk minus minor caps" ──
      // Each bridge/stub attaches at two points on the circle; the arc
      // BETWEEN them on the partner-facing side is filled by the connector.
      // The cap to subtract is the arc containing the direction toward the
      // partner — vector-driven, not angle-magnitude driven, so wide
      // attachments (sweep > π) still cut the correct side.
      type Cap = { p1: Point; p2: Point; toward: Point };
      const circleCaps: Cap[][] = circles.map(() => []);
      // Bridge-hover preview rule: a "mixed" pair (one highlighted
      // endpoint, one muted) is suppressed from the preview entirely
      // — neither circle gets the cap, and the bridge/stub itself is
      // skipped in phase 3 below. The highlighted disk reads clean,
      // and the muted disk on the other side stays a tidy round shape
      // instead of a circle with a missing wedge.
      const isMixedPair = (i: number, j: number): boolean =>
        fadingForHover && (hbIndices.has(i) !== hbIndices.has(j));
      for (let pi = 0; pi < renders.length; pi++) {
        const r = renders[pi];
        const [i, j] = pairs[pi];
        if (isMixedPair(i, j)) continue;
        const c1 = circles[i], c2 = circles[j];
        if (r.kind === 'bridge' && r.mb) {
          circleCaps[i].push({ p1: r.mb.p1, p2: r.mb.p2, toward: c2 });
          circleCaps[j].push({ p1: r.mb.p3, p2: r.mb.p4, toward: c1 });
        } else if (r.kind === 'stub' && r.stub1 && r.stub2) {
          circleCaps[i].push({ p1: r.stub1.p1, p2: r.stub1.p2, toward: c2 });
          circleCaps[j].push({ p1: r.stub2.p1, p2: r.stub2.p2, toward: c1 });
        }
      }
      for (let ci = 0; ci < circles.length; ci++) {
        const c = circles[ci];
        const muted = fadingForHover && !hbIndices.has(ci);
        this.drawCircleWithCaps(ctx, c, circleCaps[ci], colorFor(muted));
      }

      // ── Phase 3: draw using the (possibly merged) results ──
      // Bridge-hover fade also applies to bridges/stubs: only the pair
      // matching the hovered bridge keeps the live blob color; everything
      // else gets the pre-mixed muted color so the inactive cluster
      // composites as one flat shape (no overlap accumulation).
      for (let pi = 0; pi < renders.length; pi++) {
        const r = renders[pi];
        const [i, j] = pairs[pi];
        // Mixed pairs (one highlighted endpoint, one muted) are
        // suppressed during hover preview so the highlighted disk
        // reads clean — see the cap-collection above for the matching
        // skip. Both-muted pairs still render in muted color so the
        // background cluster keeps its silhouette.
        if (isMixedPair(i, j)) continue;
        const c1 = circles[i], c2 = circles[j];
        const muted = fadingForHover && !(hbIndices.has(i) && hbIndices.has(j));
        const col = colorFor(muted);

        if (r.kind === 'bridge' && r.mb) {
          this.drawBridgeOnly(ctx, c1, c2, r.mb, col);
        } else if (r.kind === 'stub' && r.stub1 && r.stub2) {
          this.drawConicalStub(ctx, c1, r.stub1, col);
          this.drawConicalStub(ctx, c2, r.stub2, col);
        }
      }

      // ── Phase 3.5 (debug): bridge/stub overlays — lines, dots, labels.
      // Runs AFTER every bridge has rendered so a later pair's circle fill
      // can't cover an earlier pair's tangent lines (which used to leave
      // only the last-drawn pair visible on hub circles like A).
      if (debug && rpt === 0) {
        for (let pi = 0; pi < renders.length; pi++) {
          const r = renders[pi];
          const [i, j] = pairs[pi];
          const c1 = circles[i], c2 = circles[j];
          if (r.kind === 'bridge' && r.mb) {
            this.drawDebug(ctx, c1, c2, r.mb, letterFor(i), letterFor(j));
          } else if (r.kind === 'stub' && r.stub1 && r.stub2) {
            this.drawConicalDebug(ctx, c1, r.stub1, letterFor(i), letterFor(j));
            this.drawConicalDebug(ctx, c2, r.stub2, letterFor(j), letterFor(i));
          }
        }
      }

      // ── Phase 4 (debug): 0.5px silhouette strokes ──
      // Trace the exact filled paths so the user can see every shape
      // boundary crisply — useful for spotting sub-pixel gaps, overshoot,
      // or handle-crossing artefacts that the filled look hides.
      if (debug && rpt === 0) {
        const strokeW = 0.5 / this.cam.zoom;
        ctx.strokeStyle = 'rgba(255, 107, 53, 0.9)';
        ctx.lineWidth = strokeW;
        // Every circle (full outline, uses the raw r — not the seam-cover
        // expansion — so the stroke sits exactly on the geometric edge).
        for (const c of circles) {
          if (c.r <= 0) continue;
          ctx.beginPath();
          ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
          ctx.stroke();
        }
        // Every bridge / stub silhouette.
        for (let pi = 0; pi < renders.length; pi++) {
          const r = renders[pi];
          const [i, j] = pairs[pi];
          const c1 = circles[i], c2 = circles[j];
          if (r.kind === 'bridge' && r.mb) {
            const { p1, p2, p3, p4, h1, h2, h3, h4 } = r.mb;
            // Two bezier sides of the bridge. Circle-side edges are
            // buried inside the circles and already traced by the
            // circle strokes above.
            ctx.beginPath();
            ctx.moveTo(p1.x, p1.y);
            ctx.bezierCurveTo(h1.x, h1.y, h3.x, h3.y, p3.x, p3.y);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(p2.x, p2.y);
            ctx.bezierCurveTo(h2.x, h2.y, h4.x, h4.y, p4.x, p4.y);
            ctx.stroke();
          } else if (r.kind === 'stub') {
            if (r.stub1) this.strokeStubSilhouette(ctx, c1, r.stub1);
            if (r.stub2) this.strokeStubSilhouette(ctx, c2, r.stub2);
          }
        }
      }

      // Close the canvas clip before drawing selection / relation overlays
      // so they remain visible when circles hang off the edge.
      if (doClip) ctx.restore();

      // ── Multi-select rings ──
      // Draw an accent ring around every circle in this group that is part
      // of the effective multi-layer set. Runs before the single-selection
      // ring so the primary (last clicked) circle's ring paints on top.
      // Uses `effectiveMultiLayers` (explicit set ∪ layers whose every
      // keyframe is selected on the timeline) so "all-keyframes-selected"
      // layers get the same ring as explicitly shift-clicked ones.
      const multiSet = effectiveMultiLayers.value;
      if (multiSet.size > 0 && groupData) {
        const darkGlow = resolvedTheme.value === 'dark';
        ctx.save();
        if (darkGlow) {
          ctx.shadowColor = '#ff6b35';
          ctx.shadowBlur = 10;
        }
        ctx.strokeStyle = '#ff6b35';
        ctx.lineWidth = 2 / this.cam.zoom;
        for (let ci = 0; ci < groupData.circles.length; ci++) {
          const layer = groupData.circles[ci];
          if (!multiSet.has(layer.id)) continue;
          if (ci >= circles.length) continue;
          const c = circles[ci];
          ctx.beginPath();
          ctx.arc(c.x, c.y, c.r + 3 / this.cam.zoom, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Selection highlight
      if (gs.groupId === selectedGroupId.value) {
        const selLay = selectedLayerId.value;
        const group = groupData;
        if (group && selLay) {
          const selIdx = group.circles.findIndex(c => c.id === selLay);
          if (selIdx >= 0 && selIdx < circles.length) {
            const selCircle = circles[selIdx];
            // In dark theme, give the accent ring a soft glow — shadows
            // render in screen-space so the blur radius doesn't scale with
            // camera zoom. Skipped in light mode where the orange already
            // pops plenty against the near-white canvas.
            const glow = resolvedTheme.value === 'dark';
            ctx.save();
            if (glow) {
              ctx.shadowColor = '#ff6b35';
              ctx.shadowBlur = 10;
            }
            ctx.beginPath();
            ctx.arc(selCircle.x, selCircle.y, selCircle.r + 3 / this.cam.zoom, 0, Math.PI * 2);
            ctx.strokeStyle = '#ff6b35';
            ctx.lineWidth = 2 / this.cam.zoom;
            ctx.stroke();
            ctx.restore();

            // Relation preview — dashed animated lines + center dots
            if (relationPreviewCircleId.value === selLay) {
              this.animTime += 0.4;
              const layer = group.circles[selIdx];
              const s = 1 / this.cam.zoom;
              const dashLen = 2 * s;
              const gapLen = 3 * s;

              for (let j = 0; j < group.circles.length; j++) {
                if (j === selIdx) continue;
                const other = circles[j];
                const isConnected = layer.relation.targets.includes(group.circles[j].id);
                const mx = (selCircle.x + other.x) / 2;
                const my = (selCircle.y + other.y) / 2;
                const dx = other.x - selCircle.x;
                const dy = other.y - selCircle.y;
                const len = Math.sqrt(dx * dx + dy * dy) || 1;
                const curvature = len * 0.25;
                const cpx = mx - (dy / len) * curvature;
                const cpy = my + (dx / len) * curvature;

                // Dashed line with animated offset moving toward target.
                // The "disconnected" stroke polarity flips with the theme so it
                // stays visible on both light and dark backgrounds.
                const disconnectedInk = resolvedTheme.value === 'light'
                  ? 'rgba(0,0,0,0.25)'
                  : 'rgba(255,255,255,0.25)';
                ctx.beginPath();
                ctx.moveTo(selCircle.x, selCircle.y);
                ctx.quadraticCurveTo(cpx, cpy, other.x, other.y);
                ctx.strokeStyle = isConnected ? '#ff6b35' : disconnectedInk;
                ctx.lineWidth = (isConnected ? 2 : 1) * s;
                ctx.setLineDash([dashLen, gapLen]);
                ctx.lineDashOffset = isConnected ? -this.animTime * s : 0;
                ctx.stroke();
                ctx.setLineDash([]);
                ctx.lineDashOffset = 0;

                // Dot at target circle center
                ctx.beginPath();
                ctx.arc(other.x, other.y, 4 * s, 0, Math.PI * 2);
                ctx.fillStyle = isConnected ? '#ff6b35' : disconnectedInk;
                ctx.fill();

                // Highlight border when hovering this item in the list
                if (relationHoveredTargetId.value === group.circles[j].id) {
                  ctx.beginPath();
                  ctx.arc(other.x, other.y, other.r + 3 * s, 0, Math.PI * 2);
                  ctx.strokeStyle = '#ff6b35';
                  ctx.lineWidth = 2 * s;
                  ctx.stroke();
                }
              }

              // Dot at selected circle center
              ctx.beginPath();
              ctx.arc(selCircle.x, selCircle.y, 4 * s, 0, Math.PI * 2);
              ctx.fillStyle = '#ff6b35';
              ctx.fill();
            }
          }
        }
      }
    }

    // Render all queued debug labels. Doing this after every bridge has
    // been drawn (a) puts labels on top of the metaball fills and (b)
    // lets the flush stack labels that landed on the same merge point.
    this.flushDebugLabels(ctx);

    // Snap guides (drag without shift) — full-bleed dashed lines through
    // each detected alignment. Drawn before the axis-lock guide so the
    // accent line stays on top when both could fire.
    if (this.snapGuides.length) {
      const visL = (0 - W / 2) / this.cam.zoom + W / 2 - this.cam.x;
      const visR = (W - W / 2) / this.cam.zoom + W / 2 - this.cam.x;
      const visT = (0 - H / 2) / this.cam.zoom + H / 2 - this.cam.y;
      const visB = (H - H / 2) / this.cam.zoom + H / 2 - this.cam.y;
      const s = 1 / this.cam.zoom;
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
      ctx.lineWidth = 1 * s;
      ctx.setLineDash([4 * s, 3 * s]);
      ctx.beginPath();
      for (const g of this.snapGuides) {
        if (g.axis === 'x') {
          ctx.moveTo(visL, g.value);
          ctx.lineTo(visR, g.value);
        } else {
          ctx.moveTo(g.value, visT);
          ctx.lineTo(g.value, visB);
        }
      }
      ctx.stroke();
      ctx.restore();
    }

    // Axis-lock guide (shift-drag) — drawn in world space across the
    // visible area, dashed in the accent ink so it reads as an overlay
    // rather than canvas geometry.
    if (this.axisGuide) {
      const visL = (0 - W / 2) / this.cam.zoom + W / 2 - this.cam.x;
      const visR = (W - W / 2) / this.cam.zoom + W / 2 - this.cam.x;
      const visT = (0 - H / 2) / this.cam.zoom + H / 2 - this.cam.y;
      const visB = (H - H / 2) / this.cam.zoom + H / 2 - this.cam.y;
      const s = 1 / this.cam.zoom;
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 107, 53, 0.8)';
      ctx.lineWidth = 1.25 * s;
      ctx.setLineDash([5 * s, 4 * s]);
      ctx.beginPath();
      if (this.axisGuide.axis === 'x') {
        ctx.moveTo(visL, this.axisGuide.y);
        ctx.lineTo(visR, this.axisGuide.y);
      } else {
        ctx.moveTo(this.axisGuide.x, visT);
        ctx.lineTo(this.axisGuide.x, visB);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Draw rulers in screen space (sticky to edges)
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.drawStickyRulers(ctx, W, H);
  }

  private drawGrid(ctx: CanvasRenderingContext2D, W: number, H: number): void {
    const tc = themeColors();
    const lw = 1 / this.cam.zoom;
    const gridSize = 40;
    const vp = project.value.viewport;

    const visL = (0 - W / 2) / this.cam.zoom + W / 2 - this.cam.x;
    const visR = (W - W / 2) / this.cam.zoom + W / 2 - this.cam.x;
    const visT = (0 - H / 2) / this.cam.zoom + H / 2 - this.cam.y;
    const visB = (H - H / 2) / this.cam.zoom + H / 2 - this.cam.y;
    const gx0 = Math.floor(visL / gridSize) * gridSize;
    const gy0 = Math.floor(visT / gridSize) * gridSize;

    // Alternate solid / dashed every other gridline. Pattern is
    // anchored to world coordinates (multiples of gridSize from origin)
    // so the rhythm stays stable while panning. Dash length scales
    // inversely with zoom so dashes read consistently at any zoom.
    const dash = [4 / this.cam.zoom, 4 / this.cam.zoom];
    const solid: number[] = [];
    const drawLines = () => {
      for (let x = gx0; x <= visR; x += gridSize) {
        const idx = Math.round(x / gridSize);
        ctx.setLineDash(idx % 2 === 0 ? solid : dash);
        ctx.beginPath(); ctx.moveTo(x, visT); ctx.lineTo(x, visB); ctx.stroke();
      }
      for (let y = gy0; y <= visB; y += gridSize) {
        const idx = Math.round(y / gridSize);
        ctx.setLineDash(idx % 2 === 0 ? solid : dash);
        ctx.beginPath(); ctx.moveTo(visL, y); ctx.lineTo(visR, y); ctx.stroke();
      }
      ctx.setLineDash(solid);
    };

    // ── Pass 1: grid OUTSIDE the project canvas — extra-faint.
    // Clip to "visible area minus project rect" using evenodd fill.
    ctx.save();
    ctx.beginPath();
    ctx.rect(visL, visT, visR - visL, visB - visT);     // outer ring
    ctx.rect(0, 0, vp.width, vp.height);                // hole (canvas rect)
    ctx.clip('evenodd');
    ctx.strokeStyle = tc.gridOutside;
    ctx.lineWidth = lw;
    drawLines();
    ctx.restore();

    // ── Pass 2: grid INSIDE the project canvas — normal alpha.
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, vp.width, vp.height);
    ctx.clip();
    ctx.strokeStyle = tc.grid;
    ctx.lineWidth = lw;
    drawLines();
    ctx.restore();
  }

  /** Paint the background layers: dark overlay outside the project
   *  canvas rect, and the opaque canvas fill inside it. Runs before the
   *  grid so grid lines end up painted ON TOP of the white canvas (and
   *  thus stay visible inside it). */
  private drawCanvasFill(ctx: CanvasRenderingContext2D): void {
    const vp = project.value.viewport;
    const W = this.width, H = this.height;

    // Compute visible area in world coords
    const visL = (0 - W / 2) / this.cam.zoom + W / 2 - this.cam.x;
    const visR = (W - W / 2) / this.cam.zoom + W / 2 - this.cam.x;
    const visT = (0 - H / 2) / this.cam.zoom + H / 2 - this.cam.y;
    const visB = (H - H / 2) / this.cam.zoom + H / 2 - this.cam.y;

    const tc = themeColors();
    // Overlay outside canvas — draw 4 rects around the canvas area
    ctx.fillStyle = tc.outside;
    // Top
    if (visT < 0) ctx.fillRect(visL, visT, visR - visL, -visT);
    // Bottom
    if (visB > vp.height) ctx.fillRect(visL, vp.height, visR - visL, visB - vp.height);
    // Left
    ctx.fillRect(visL, Math.max(0, visT), -visL + 0, Math.min(vp.height, visB) - Math.max(0, visT));
    // Right
    if (visR > vp.width) ctx.fillRect(vp.width, Math.max(0, visT), visR - vp.width, Math.min(vp.height, visB) - Math.max(0, visT));

    // Canvas area — opaque fill. Project-defined `bgColor` wins (it
    // persists in the blob and exports), falling back to the theme's
    // neutral when unset.
    ctx.fillStyle = project.value.bgColor || tc.canvasFill;
    ctx.fillRect(0, 0, vp.width, vp.height);
  }

  /** Paint the canvas-rect border + corner markers on top of grid and
   *  fill — runs last so the chrome is always crisp. */
  private drawCanvasBorder(ctx: CanvasRenderingContext2D): void {
    const vp = project.value.viewport;
    const lw = 1 / this.cam.zoom;
    const tc = themeColors();

    // Border
    ctx.strokeStyle = tc.canvasBorder;
    ctx.lineWidth = lw;
    ctx.strokeRect(0, 0, vp.width, vp.height);

    // Corner markers
    const markLen = 12 / this.cam.zoom;
    ctx.strokeStyle = tc.corner;
    ctx.lineWidth = lw;
    for (const [cx, cy] of [[0, 0], [vp.width, 0], [0, vp.height], [vp.width, vp.height]]) {
      const sx = cx === 0 ? 1 : -1;
      const sy = cy === 0 ? 1 : -1;
      ctx.beginPath();
      ctx.moveTo(cx + sx * markLen, cy);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx, cy + sy * markLen);
      ctx.stroke();
    }
  }

  /** Draw pixel rulers in screen space (sticky to viewport edges) */
  private drawStickyRulers(ctx: CanvasRenderingContext2D, W: number, H: number): void {
    const RULER_SIZE = 20;
    const zoom = this.cam.zoom;

    // Determine tick spacing based on zoom
    const worldPerPx = 1 / zoom;
    const rawStep = 80 * worldPerPx; // ~80px between major ticks on screen
    // Grid-aligned presets: grid is 40 world units, so ruler majors land on
    // multiples of the grid (e.g. at zoom=1 tickStep=80 → label every 2 grid lines).
    const steps = [10, 20, 40, 80, 160, 400, 800, 1600];
    const tickStep = steps.find(s => s >= rawStep) ?? 1600;
    const smallTick = tickStep / 4; // 4 minor ticks per major keeps them on grid-friendly multiples

    // Helper: world coordinate → screen x/y
    const worldToScreenX = (wx: number) => W / 2 + (wx - W / 2 + this.cam.x) * zoom;
    const worldToScreenY = (wy: number) => H / 2 + (wy - H / 2 + this.cam.y) * zoom;

    // Visible world range
    const worldL = screenToWorld(0, 0, this.cam, W, H).x;
    const worldR = screenToWorld(W, 0, this.cam, W, H).x;
    const worldT = screenToWorld(0, 0, this.cam, W, H).y;
    const worldB = screenToWorld(0, H, this.cam, W, H).y;

    const tc = themeColors();

    // ── Backdrop blur ──
    // Canvas has no native CSS-style backdrop-filter, so we fake it: copy
    // the already-drawn canvas content into an offscreen buffer with
    // ctx.filter = 'blur(...)', then paint the blurred copy back into the
    // ruler strips. The 20%-alpha bg fill below tints what we just blurred,
    // giving the rulers a frosted-glass look over the grid + content behind.
    if (!this.rulerBlurCanvas) this.rulerBlurCanvas = document.createElement('canvas');
    const blurEl = this.rulerBlurCanvas;
    if (blurEl.width !== W || blurEl.height !== H) {
      blurEl.width = W;
      blurEl.height = H;
    }
    const bctx = blurEl.getContext('2d');
    if (bctx) {
      bctx.clearRect(0, 0, W, H);
      bctx.filter = 'blur(12px)';
      bctx.drawImage(ctx.canvas, 0, 0, W, H);
      bctx.filter = 'none';
      // Paint a solid base over the ruler area first so the partial-alpha
      // edges of the blurred copy don't reveal the sharp original below.
      ctx.fillStyle = tc.rulerBase;
      ctx.fillRect(0, 0, W, RULER_SIZE);
      ctx.fillRect(0, RULER_SIZE, RULER_SIZE, H - RULER_SIZE);
      // Top strip
      ctx.drawImage(blurEl, 0, 0, W, RULER_SIZE, 0, 0, W, RULER_SIZE);
      // Left strip (skip the corner — it's already covered by the top strip)
      ctx.drawImage(
        blurEl,
        0, RULER_SIZE, RULER_SIZE, H - RULER_SIZE,
        0, RULER_SIZE, RULER_SIZE, H - RULER_SIZE,
      );
    }

    // Ruler backgrounds — 20% tint over the blurred strips above
    ctx.fillStyle = tc.rulerBg;
    ctx.fillRect(0, 0, W, RULER_SIZE); // top
    ctx.fillRect(0, RULER_SIZE, RULER_SIZE, H - RULER_SIZE); // left

    // Corner square — slightly stronger tint so the intersection reads
    ctx.fillStyle = tc.rulerBgCorner;
    ctx.fillRect(0, 0, RULER_SIZE, RULER_SIZE);

    // Ruler borders
    ctx.strokeStyle = tc.rulerBorder;
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, RULER_SIZE); ctx.lineTo(W, RULER_SIZE); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(RULER_SIZE, 0); ctx.lineTo(RULER_SIZE, H); ctx.stroke();

    ctx.font = '8px "DM Mono"';

    // Horizontal ruler (top)
    const startX = Math.floor(worldL / smallTick) * smallTick;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'center';
    for (let wx = startX; wx <= worldR; wx += smallTick) {
      const sx = worldToScreenX(wx);
      if (sx < RULER_SIZE || sx > W) continue;
      const isMajor = Math.abs(wx % tickStep) < 0.1;
      const tickLen = isMajor ? 8 : 4;
      ctx.beginPath();
      ctx.moveTo(sx, RULER_SIZE - tickLen);
      ctx.lineTo(sx, RULER_SIZE);
      ctx.strokeStyle = isMajor ? tc.tickMajor : tc.tickMinor;
      ctx.lineWidth = 1;
      ctx.stroke();
      if (isMajor) {
        ctx.fillStyle = tc.tickLabel;
        ctx.fillText(String(Math.round(wx)), sx, 3);
      }
    }

    // Vertical ruler (left)
    const startY = Math.floor(worldT / smallTick) * smallTick;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    for (let wy = startY; wy <= worldB; wy += smallTick) {
      const sy = worldToScreenY(wy);
      if (sy < RULER_SIZE || sy > H) continue;
      const isMajor = Math.abs(wy % tickStep) < 0.1;
      const tickLen = isMajor ? 8 : 4;
      ctx.beginPath();
      ctx.moveTo(RULER_SIZE - tickLen, sy);
      ctx.lineTo(RULER_SIZE, sy);
      ctx.strokeStyle = isMajor ? tc.tickMajor : tc.tickMinor;
      ctx.lineWidth = 1;
      ctx.stroke();
      if (isMajor) {
        ctx.save();
        ctx.translate(9, sy);
        ctx.rotate(-Math.PI / 2);
        ctx.fillStyle = tc.tickLabel;
        ctx.fillText(String(Math.round(wy)), 0, 0);
        ctx.restore();
      }
    }
  }

  private drawCircle(ctx: CanvasRenderingContext2D, c: Circle, color: string): void {
    ctx.beginPath();
    ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }

  /** Fill the disk minus a minor cap for each `(p1, p2)` attachment pair.
   *  Each cap is added as a closed subpath (partner-facing arc + chord),
   *  and the disk is filled with even-odd so the caps subtract cleanly.
   *  Cap chords align with the connector path's chord on the same side, so
   *  circle and connector tile along the shared edge with no seam. The arc
   *  side is chosen by the direction toward the partner (`toward`), so a
   *  wide attachment (sweep > π) still cuts the correct lens. */
  private drawCircleWithCaps(
    ctx: CanvasRenderingContext2D, c: Circle,
    caps: { p1: Point; p2: Point; toward: Point }[], color: string
  ): void {
    const TWO_PI = Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(c.x + c.r, c.y);
    ctx.arc(c.x, c.y, c.r, 0, TWO_PI);
    for (const { p1, p2, toward } of caps) {
      const a1 = Math.atan2(p1.y - c.y, p1.x - c.x);
      const a2 = Math.atan2(p2.y - c.y, p2.x - c.x);
      const aMid = Math.atan2(toward.y - c.y, toward.x - c.x);
      const sweepFwd = (a2 - a1 + TWO_PI) % TWO_PI;
      const offMid   = (aMid - a1 + TWO_PI) % TWO_PI;
      const forwardContainsMid = offMid < sweepFwd;
      const anticlockwise = !forwardContainsMid;
      ctx.moveTo(p1.x, p1.y);
      ctx.arc(c.x, c.y, c.r, a1, a2, anticlockwise);
      ctx.closePath();
    }
    ctx.fillStyle = color;
    ctx.fill('evenodd');
  }

  /** Draw only the bezier bridge — straight chords on the circle sides
   *  (p3→p4 inside c2, p2→p1 inside c1). The disks are not drawn, so the
   *  visible result is just the connector geometry between attachment
   *  points. Matches the prior "Bridges only" mode. */
  private drawBridgeOnly(
    ctx: CanvasRenderingContext2D, c1: Circle, c2: Circle,
    mb: MetaballResult, color: string
  ): void {
    void c1; void c2;
    const { p1, p2, p3, p4, h1, h2, h3, h4 } = mb;
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.bezierCurveTo(h1.x, h1.y, h3.x, h3.y, p3.x, p3.y);
    ctx.lineTo(p4.x, p4.y);
    ctx.bezierCurveTo(h4.x, h4.y, h2.x, h2.y, p2.x, p2.y);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }

  /** Render metaball without seams by drawing all shapes then filling once via offscreen */
  private drawMetaballSeamless(
    ctx: CanvasRenderingContext2D, c1: Circle, c2: Circle,
    mb: MetaballResult, color: string
  ): void {
    // Build one combined path with all sub-shapes, fill with nonzero rule
    ctx.beginPath();

    // Bridge path
    const { p1, p2, p3, p4, h1, h2, h3, h4, r2, escaped } = mb;
    ctx.moveTo(p1.x, p1.y);
    ctx.bezierCurveTo(h1.x, h1.y, h3.x, h3.y, p3.x, p3.y);
    ctx.arc(c2.x, c2.y, r2,
      Math.atan2(p3.y - c2.y, p3.x - c2.x),
      Math.atan2(p4.y - c2.y, p4.x - c2.x), !escaped);
    ctx.bezierCurveTo(h4.x, h4.y, h2.x, h2.y, p2.x, p2.y);
    ctx.arc(c1.x, c1.y, c1.r,
      Math.atan2(p2.y - c1.y, p2.x - c1.x),
      Math.atan2(p1.y - c1.y, p1.x - c1.x), !escaped);
    ctx.closePath();

    // Circle 1 — slightly enlarged to cover seam
    const expand = 0.5 / this.cam.zoom;
    ctx.moveTo(c1.x + c1.r + expand, c1.y);
    ctx.arc(c1.x, c1.y, c1.r + expand, 0, Math.PI * 2);

    // Circle 2 — slightly enlarged
    ctx.moveTo(c2.x + c2.r + expand, c2.y);
    ctx.arc(c2.x, c2.y, c2.r + expand, 0, Math.PI * 2);

    ctx.fillStyle = color;
    ctx.fill('nonzero');
  }

  /** Draw circles + bridge as a single combined fill to avoid anti-aliasing seams */
  private drawMetaballComposite(
    ctx: CanvasRenderingContext2D, c1: Circle, c2: Circle,
    mb: MetaballResult, color: string
  ): void {
    const { p1, p2, p3, p4, h1, h2, h3, h4, r2, escaped } = mb;
    ctx.beginPath();
    // Circle 1 (full)
    ctx.arc(c1.x, c1.y, c1.r, 0, Math.PI * 2);
    // Circle 2 (full, as sub-path)
    ctx.moveTo(c2.x + c2.r, c2.y);
    ctx.arc(c2.x, c2.y, c2.r, 0, Math.PI * 2);
    // Bridge path (as sub-path)
    ctx.moveTo(p1.x, p1.y);
    ctx.bezierCurveTo(h1.x, h1.y, h3.x, h3.y, p3.x, p3.y);
    ctx.arc(c2.x, c2.y, r2,
      Math.atan2(p3.y - c2.y, p3.x - c2.x),
      Math.atan2(p4.y - c2.y, p4.x - c2.x), !escaped);
    ctx.bezierCurveTo(h4.x, h4.y, h2.x, h2.y, p2.x, p2.y);
    ctx.arc(c1.x, c1.y, c1.r,
      Math.atan2(p2.y - c1.y, p2.x - c1.x),
      Math.atan2(p1.y - c1.y, p1.x - c1.x), !escaped);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }

  private drawMetaballPath(
    ctx: CanvasRenderingContext2D, c1: Circle, c2: Circle,
    mb: MetaballResult, color: string, strokeOnly = false
  ): void {
    const { p1, p2, p3, p4, h1, h2, h3, h4, r2, escaped } = mb;
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.bezierCurveTo(h1.x, h1.y, h3.x, h3.y, p3.x, p3.y);
    ctx.arc(c2.x, c2.y, r2,
      Math.atan2(p3.y - c2.y, p3.x - c2.x),
      Math.atan2(p4.y - c2.y, p4.x - c2.x), !escaped);
    ctx.bezierCurveTo(h4.x, h4.y, h2.x, h2.y, p2.x, p2.y);
    ctx.arc(c1.x, c1.y, c1.r,
      Math.atan2(p2.y - c1.y, p2.x - c1.x),
      Math.atan2(p1.y - c1.y, p1.x - c1.x), !escaped);
    ctx.closePath();
    if (strokeOnly) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5 / this.cam.zoom;
      ctx.stroke();
    } else {
      ctx.fillStyle = color;
      ctx.fill();
    }
  }

  private drawConicalStub(
    ctx: CanvasRenderingContext2D, circle: Circle,
    stub: ConicalStubResult, color: string
  ): void {
    const { p1, p2, tip, h1, h2, tipHandle1, tipHandle2, spread } = stub;
    if (stub.coneLen < 0.5 || spread < 0.001) return;

    const a2 = Math.atan2(p2.y - circle.y, p2.x - circle.x);
    const a1 = Math.atan2(p1.y - circle.y, p1.x - circle.x);
    let diff = a1 - a2;
    while (diff > Math.PI) diff -= 2 * Math.PI;
    while (diff < -Math.PI) diff += 2 * Math.PI;
    const ccw = diff > 0;

    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.bezierCurveTo(h1.x, h1.y, tipHandle1.x, tipHandle1.y, tip.x, tip.y);
    ctx.bezierCurveTo(tipHandle2.x, tipHandle2.y, h2.x, h2.y, p2.x, p2.y);
    ctx.arc(circle.x, circle.y, circle.r, a2, a1, ccw);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }

  /** Debug: stroke just the two bezier arms of a cone (the arc side is
   *  already covered by the per-circle stroke pass, so we skip it to
   *  avoid doubling the line weight there). */
  private strokeStubSilhouette(
    ctx: CanvasRenderingContext2D, _circle: Circle, stub: ConicalStubResult
  ): void {
    const { p1, p2, tip, h1, h2, tipHandle1, tipHandle2, spread } = stub;
    if (stub.coneLen < 0.5 || spread < 0.001) return;
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.bezierCurveTo(h1.x, h1.y, tipHandle1.x, tipHandle1.y, tip.x, tip.y);
    ctx.bezierCurveTo(tipHandle2.x, tipHandle2.y, h2.x, h2.y, p2.x, p2.y);
    ctx.stroke();
  }

  /** Buffered debug labels. Each `drawDebug` / `drawConicalDebug` call
   *  pushes its labels here instead of rendering inline; once every
   *  bridge has been drawn we run `flushDebugLabels` which dedupes labels
   *  at the same point and stacks colliding text vertically. Without this
   *  step a hub circle (e.g. A with 4 spokes) shows only one of each
   *  pair of labels because `mergeTangents` puts adjacent pairs on the
   *  exact same point and the later draw overwrites the earlier one. */
  private pendingDebugLabels: Array<{ x: number; y: number; text: string; color: string; offsetX: number; offsetY: number }> = [];

  private pushDebugLabel(text: string, x: number, y: number, color: string, offsetX = 6, offsetY = -6): void {
    this.pendingDebugLabels.push({ x, y, text, color, offsetX, offsetY });
  }

  /** Render queued labels with collision handling. Labels at (very nearly)
   *  the same world position are grouped; identical text within a group
   *  is deduped (same letter from multiple pairs draws once); distinct
   *  text is stacked vertically with `+` joiner so both names read. */
  private flushDebugLabels(ctx: CanvasRenderingContext2D): void {
    if (this.pendingDebugLabels.length === 0) return;
    const s = 1 / this.cam.zoom;
    // Bucket size for "same point": ~3 world px feels right at typical zoom.
    const BUCKET = 3;
    const groups = new Map<string, typeof this.pendingDebugLabels>();
    for (const lbl of this.pendingDebugLabels) {
      // Round to bucket. Distinct color / offset still collapse if the
      // physical points overlap — that's fine, they all read the same.
      const key = `${Math.round(lbl.x / BUCKET)},${Math.round(lbl.y / BUCKET)},${lbl.color}`;
      let arr = groups.get(key);
      if (!arr) { arr = []; groups.set(key, arr); }
      arr.push(lbl);
    }

    ctx.save();
    ctx.globalCompositeOperation = 'difference';
    ctx.font = `${9 * s}px "DM Mono"`;
    ctx.textBaseline = 'bottom';
    ctx.textAlign = 'left';

    for (const arr of groups.values()) {
      // Dedupe identical text within the group (same letter pushed by
      // multiple pairs).
      const seen = new Set<string>();
      const uniq: typeof arr = [];
      for (const l of arr) {
        if (seen.has(l.text)) continue;
        seen.add(l.text);
        uniq.push(l);
      }
      const head = uniq[0];
      ctx.fillStyle = head.color;
      // Stack vertically with one line gap. The first label sits at the
      // original offset; each subsequent label shifts up by ~10px so all
      // members of the merge cluster remain readable.
      const lineH = 10 * s;
      for (let i = 0; i < uniq.length; i++) {
        const l = uniq[i];
        ctx.fillText(l.text, l.x + l.offsetX * s, l.y + l.offsetY * s - i * lineH);
      }
    }

    ctx.restore();
    this.pendingDebugLabels = [];
  }

  private drawDebug(ctx: CanvasRenderingContext2D, c1: Circle, c2: Circle, mb: MetaballResult, la: string, lb: string): void {
    const { p1, p2, p3, p4, h1, h2, h3, h4 } = mb;
    // Bridge-local labels: circle A side uses `${la}${lb}…`, circle B side uses `${lb}${la}…`
    const A = la + lb.toLowerCase();
    const B = lb + la.toLowerCase();
    const lw = 1 / this.cam.zoom;
    const ps = 4 / this.cam.zoom;

    ctx.globalCompositeOperation = 'difference';

    // Center line
    ctx.beginPath(); ctx.moveTo(c1.x, c1.y); ctx.lineTo(c2.x, c2.y);
    ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.lineWidth = lw;
    ctx.setLineDash([4 / this.cam.zoom, 6 / this.cam.zoom]); ctx.stroke(); ctx.setLineDash([]);

    // Tangent lines
    for (const [from, to] of [[c1, p1], [c1, p2], [c2, p3], [c2, p4]] as [Point, Point][]) {
      ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.lineTo(to.x, to.y);
      ctx.strokeStyle = 'rgba(255,107,53,0.5)'; ctx.lineWidth = lw; ctx.stroke();
    }

    // Control lines
    for (const [from, to] of [[p1, h1], [h1, h3], [h3, p3], [p4, h4], [h4, h2], [h2, p2]] as [Point, Point][]) {
      ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.lineTo(to.x, to.y);
      ctx.strokeStyle = 'rgba(78,205,196,0.5)'; ctx.lineWidth = lw;
      ctx.setLineDash([3 / this.cam.zoom, 4 / this.cam.zoom]); ctx.stroke(); ctx.setLineDash([]);
    }

    // Handle points (dots inline; labels deferred to flush).
    const handleLabels = [`${A}1h`, `${A}2h`, `${B}1h`, `${B}2h`];
    for (let i = 0; i < 4; i++) {
      const h = [h1, h2, h3, h4][i];
      ctx.beginPath(); ctx.arc(h.x, h.y, ps, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(78,205,196,0.9)'; ctx.fill();
      this.pushDebugLabel(handleLabels[i], h.x, h.y, 'rgba(78,205,196,0.7)');
    }

    // Tangent points (dots inline; labels deferred).
    const tangentLabels = [`${A}1`, `${A}2`, `${B}1`, `${B}2`];
    for (let i = 0; i < 4; i++) {
      const p = [p1, p2, p3, p4][i];
      ctx.beginPath(); ctx.arc(p.x, p.y, ps * 1.25, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,107,53,1)'; ctx.fill();
      this.pushDebugLabel(tangentLabels[i], p.x, p.y, 'rgba(255,107,53,0.8)');
    }

    // Center dots (labels deferred — same circle's letter is pushed by
    // every pair it participates in; the flush dedupes).
    for (const [c, label] of [[c1, la], [c2, lb]] as [Circle, string][]) {
      ctx.beginPath(); ctx.arc(c.x, c.y, 2 / this.cam.zoom, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fill();
      this.pushDebugLabel(label, c.x, c.y, 'rgba(255,255,255,0.5)', 6, 12);
    }

    ctx.globalCompositeOperation = 'source-over';
  }

  private drawConicalDebug(ctx: CanvasRenderingContext2D, circle: Circle, stub: ConicalStubResult, la: string, lb: string): void {
    const { p1, p2, tip, h1, h2, tipHandle1, tipHandle2 } = stub;
    const S = la + lb.toLowerCase(); // stub prefix: circle letter + toward-target letter
    if (stub.coneLen < 0.5) return;
    const lw = 1 / this.cam.zoom;
    const ps = 3 / this.cam.zoom;

    ctx.globalCompositeOperation = 'difference';

    for (const p of [p1, p2]) {
      ctx.beginPath(); ctx.moveTo(circle.x, circle.y); ctx.lineTo(p.x, p.y);
      ctx.strokeStyle = 'rgba(255,107,53,0.5)'; ctx.lineWidth = lw; ctx.stroke();
    }

    for (const [from, to] of [
      [p1, h1], [h1, tipHandle1], [tipHandle1, tip],
      [tip, tipHandle2], [tipHandle2, h2], [h2, p2],
    ] as [Point, Point][]) {
      ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.lineTo(to.x, to.y);
      ctx.strokeStyle = 'rgba(78,205,196,0.5)'; ctx.lineWidth = lw;
      ctx.setLineDash([3 / this.cam.zoom, 4 / this.cam.zoom]); ctx.stroke(); ctx.setLineDash([]);
    }

    // Handle points (labels deferred to flush).
    const handles = [h1, h2, tipHandle1, tipHandle2];
    const hLabels = [`${S}1h`, `${S}2h`, `${S}t1h`, `${S}t2h`];
    for (let i = 0; i < handles.length; i++) {
      ctx.beginPath(); ctx.arc(handles[i].x, handles[i].y, ps, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(78,205,196,0.9)'; ctx.fill();
      this.pushDebugLabel(hLabels[i], handles[i].x, handles[i].y, 'rgba(78,205,196,0.7)');
    }

    // Tangent points (labels deferred).
    const tangents = [p1, p2];
    const tLabels = [`${S}1`, `${S}2`];
    for (let i = 0; i < tangents.length; i++) {
      ctx.beginPath(); ctx.arc(tangents[i].x, tangents[i].y, ps * 1.3, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,107,53,1)'; ctx.fill();
      this.pushDebugLabel(tLabels[i], tangents[i].x, tangents[i].y, 'rgba(255,107,53,0.8)');
    }

    // Tip point (label deferred).
    ctx.beginPath(); ctx.arc(tip.x, tip.y, ps * 1.3, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,230,109,1)'; ctx.fill();
    this.pushDebugLabel(`${S}t`, tip.x, tip.y, 'rgba(255,230,109,0.8)');

    // Center dot
    ctx.beginPath(); ctx.arc(circle.x, circle.y, 2 / this.cam.zoom, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fill();

    ctx.globalCompositeOperation = 'source-over';
  }
}

/** Short stable letter for a circle index: A, B, … Z, AA, AB, … */
function letterFor(i: number): string {
  let s = '';
  let n = i;
  do {
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return s;
}

function lerpColor(a: string, b: string, t: number): string {
  const pa = parseHex(a), pb = parseHex(b);
  const r = Math.round(pa[0] + (pb[0] - pa[0]) * t);
  const g = Math.round(pa[1] + (pb[1] - pa[1]) * t);
  const bl = Math.round(pa[2] + (pb[2] - pa[2]) * t);
  return `rgb(${r},${g},${bl})`;
}

function parseHex(hex: string): [number, number, number] {
  hex = hex.replace('#', '');
  if (hex.length === 3) hex = hex[0]+hex[0]+hex[1]+hex[1]+hex[2]+hex[2];
  return [parseInt(hex.slice(0,2),16), parseInt(hex.slice(2,4),16), parseInt(hex.slice(4,6),16)];
}
