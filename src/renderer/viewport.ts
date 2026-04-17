import { Camera, createCamera, screenToWorld, applyCamera } from '../engine/camera';
import {
  metaball, conicalStub, dist, maxConnectionDist,
  type Circle, type MetaballResult, type ConicalStubResult, type Point,
} from '../engine/metaball';
import { getCirclePairsFromRelations } from '../model/types';
import type { GroupState, ConnectionParams } from '../model/types';
import {
  frameStates, currentFrame, project, showDebug,
  selectedGroupId, selectedLayerId, setKeyframeAtCurrentFrame,
  cameraZoom, zoomCommand, relationPreviewCircleId, relationHoveredTargetId,
} from '../model/store';

export class ViewportRenderer {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  cam: Camera = createCamera();
  width = 0;
  height = 0;
  dpr = 1;
  private rafId = 0;

  // Interaction state
  private dragging: { groupId: string; circleIdx: number; offsetX: number; offsetY: number } | null = null;
  private panning = false;
  private panStart = { x: 0, y: 0 };
  private camStart = { x: 0, y: 0 };
  private animTime = 0;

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
    this.canvas.width = this.width * this.dpr;
    this.canvas.height = this.height * this.dpr;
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
          this.dragging = {
            groupId: gs.groupId,
            circleIdx: ci,
            offsetX: world.x - circle.x,
            offsetY: world.y - circle.y,
          };
          selectedGroupId.value = gs.groupId;
          const grp = project.value.groups.find(g => g.id === gs.groupId);
          if (grp) {
            selectedLayerId.value = grp.circles[ci].id;
          }
          this.canvas.setPointerCapture(e.pointerId);
          return;
        }
      }
    }

    // Pan
    this.panning = true;
    this.panStart = { x: e.clientX, y: e.clientY };
    this.camStart = { x: this.cam.x, y: this.cam.y };
    this.canvas.setPointerCapture(e.pointerId);
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (this.dragging) {
      const world = screenToWorld(e.offsetX, e.offsetY, this.cam, this.width, this.height);
      const { groupId, circleIdx, offsetX, offsetY } = this.dragging;
      const group = project.value.groups.find(g => g.id === groupId);
      if (!group) return;

      const layer = group.circles[circleIdx];
      setKeyframeAtCurrentFrame(layer.id, {
        x: world.x - offsetX,
        y: world.y - offsetY,
      });
    } else if (this.panning) {
      this.cam.x = this.camStart.x + (e.clientX - this.panStart.x) / this.cam.zoom;
      this.cam.y = this.camStart.y + (e.clientY - this.panStart.y) / this.cam.zoom;
    }
  };

  private onPointerUp = (): void => {
    this.dragging = null;
    this.panning = false;
  };

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const world = screenToWorld(e.offsetX, e.offsetY, this.cam, this.width, this.height);

    // Zoom toward cursor
    const zoomFactor = e.deltaY > 0 ? 0.92 : 1.08;
    this.cam.zoom = Math.max(0.15, Math.min(8, this.cam.zoom * zoomFactor));
    const worldAfter = screenToWorld(e.offsetX, e.offsetY, this.cam, this.width, this.height);
    this.cam.x += worldAfter.x - world.x;
    this.cam.y += worldAfter.y - world.y;
  };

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
    }

    // Sync zoom to store for UI display
    cameraZoom.value = this.cam.zoom;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    applyCamera(ctx, this.cam, this.dpr, W, H);

    this.drawGrid(ctx, W, H);
    this.drawCanvasBounds(ctx);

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
      const conn = gs.connection;
      const groupData = groups.find(g => g.id === gs.groupId);
      const originalColor = groupData?.color ?? '#e8e4de';

      // During relation preview: selected group → gray, others → dark muted
      const isActiveGroup = gs.groupId === selectedGroupId.value;
      let blobColor = originalColor;
      if (rpt > 0) {
        if (isActiveGroup) {
          blobColor = lerpColor(originalColor, '#888888', rpt);
        } else {
          blobColor = lerpColor(originalColor, '#1a1a1e', rpt);
        }
      }
      const px = 0.75 / this.cam.zoom;
      const pairs = groupData ? getCirclePairsFromRelations(groupData.circles) : [];

      // Draw all circles as base
      for (const c of circles) this.drawCircle(ctx, c, blobColor);

      // Draw bridges/stubs for each pair
      for (const [i, j] of pairs) {
        const c1 = circles[i], c2 = circles[j];
        const d = dist(c1, c2);
        const maxDist = maxConnectionDist(c1.r, c2.r);
        const breakZone = (c1.r + c2.r) * conn.breakZoneFactor;
        const mb = metaball(c1, c2, conn.vFactor, conn.handleSize, conn.lineThickRatio);

        if (mb) {
          this.drawBridgeOnly(ctx, c1, c2, mb, blobColor);
          // Redraw circles with slight expansion to cover seams
          this.drawCircle(ctx, { ...c1, r: c1.r + px }, blobColor);
          this.drawCircle(ctx, { ...c2, r: c2.r + px }, blobColor);
          if (debug && rpt === 0) this.drawDebug(ctx, c1, c2, mb);
        } else if (d <= maxDist + breakZone && d > Math.abs(c1.r - c2.r)) {
          const breakT = Math.max(0, Math.min(1, (d - maxDist) / breakZone));
          const stub1 = conicalStub(c1, c2, breakT, conn.lineThickRatio, conn.vFactor, conn.breakReach, conn.breakEasePow, conn.breakEasing);
          const stub2 = conicalStub(c2, c1, breakT, conn.lineThickRatio, conn.vFactor, conn.breakReach, conn.breakEasePow, conn.breakEasing);
          this.drawConicalStub(ctx, c1, stub1, blobColor);
          this.drawConicalStub(ctx, c2, stub2, blobColor);
          if (debug && rpt === 0) {
            this.drawConicalDebug(ctx, c1, stub1);
            this.drawConicalDebug(ctx, c2, stub2);
          }
        }
      }

      // Selection highlight
      if (gs.groupId === selectedGroupId.value) {
        const selLay = selectedLayerId.value;
        const group = groupData;
        if (group && selLay) {
          const selIdx = group.circles.findIndex(c => c.id === selLay);
          if (selIdx >= 0 && selIdx < circles.length) {
            const selCircle = circles[selIdx];
            ctx.beginPath();
            ctx.arc(selCircle.x, selCircle.y, selCircle.r + 3 / this.cam.zoom, 0, Math.PI * 2);
            ctx.strokeStyle = '#ff6b35';
            ctx.lineWidth = 2 / this.cam.zoom;
            ctx.stroke();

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

                // Dashed line with animated offset moving toward target
                ctx.beginPath();
                ctx.moveTo(selCircle.x, selCircle.y);
                ctx.quadraticCurveTo(cpx, cpy, other.x, other.y);
                ctx.strokeStyle = isConnected ? '#ff6b35' : 'rgba(255,255,255,0.15)';
                ctx.lineWidth = (isConnected ? 2 : 1) * s;
                ctx.setLineDash([dashLen, gapLen]);
                ctx.lineDashOffset = isConnected ? -this.animTime * s : 0;
                ctx.stroke();
                ctx.setLineDash([]);
                ctx.lineDashOffset = 0;

                // Dot at target circle center
                ctx.beginPath();
                ctx.arc(other.x, other.y, 4 * s, 0, Math.PI * 2);
                ctx.fillStyle = isConnected ? '#ff6b35' : 'rgba(255,255,255,0.2)';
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

    // Draw rulers in screen space (sticky to edges)
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.drawStickyRulers(ctx, W, H);
  }

  private drawGrid(ctx: CanvasRenderingContext2D, W: number, H: number): void {
    ctx.strokeStyle = 'rgba(255,255,255,0.02)';
    ctx.lineWidth = 1 / this.cam.zoom;
    const gridSize = 60;
    const visL = (0 - W / 2) / this.cam.zoom + W / 2 - this.cam.x;
    const visR = (W - W / 2) / this.cam.zoom + W / 2 - this.cam.x;
    const visT = (0 - H / 2) / this.cam.zoom + H / 2 - this.cam.y;
    const visB = (H - H / 2) / this.cam.zoom + H / 2 - this.cam.y;
    const gx0 = Math.floor(visL / gridSize) * gridSize;
    const gy0 = Math.floor(visT / gridSize) * gridSize;
    for (let x = gx0; x <= visR; x += gridSize) {
      ctx.beginPath(); ctx.moveTo(x, visT); ctx.lineTo(x, visB); ctx.stroke();
    }
    for (let y = gy0; y <= visB; y += gridSize) {
      ctx.beginPath(); ctx.moveTo(visL, y); ctx.lineTo(visR, y); ctx.stroke();
    }
  }

  /** Draw the canvas boundary rectangle based on project viewport size */
  private drawCanvasBounds(ctx: CanvasRenderingContext2D): void {
    const vp = project.value.viewport;
    const lw = 1 / this.cam.zoom;
    const W = this.width, H = this.height;

    // Compute visible area in world coords
    const visL = (0 - W / 2) / this.cam.zoom + W / 2 - this.cam.x;
    const visR = (W - W / 2) / this.cam.zoom + W / 2 - this.cam.x;
    const visT = (0 - H / 2) / this.cam.zoom + H / 2 - this.cam.y;
    const visB = (H - H / 2) / this.cam.zoom + H / 2 - this.cam.y;

    // Dark overlay outside canvas — draw 4 rects around the canvas area
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    // Top
    if (visT < 0) ctx.fillRect(visL, visT, visR - visL, -visT);
    // Bottom
    if (visB > vp.height) ctx.fillRect(visL, vp.height, visR - visL, visB - vp.height);
    // Left
    ctx.fillRect(visL, Math.max(0, visT), -visL + 0, Math.min(vp.height, visB) - Math.max(0, visT));
    // Right
    if (visR > vp.width) ctx.fillRect(vp.width, Math.max(0, visT), visR - vp.width, Math.min(vp.height, visB) - Math.max(0, visT));

    // Canvas area — slightly lighter
    ctx.fillStyle = 'rgba(255,255,255,0.025)';
    ctx.fillRect(0, 0, vp.width, vp.height);

    // Border
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = lw;
    ctx.strokeRect(0, 0, vp.width, vp.height);

    // Corner markers
    const markLen = 12 / this.cam.zoom;
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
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
    const steps = [10, 25, 50, 100, 200, 500, 1000];
    const tickStep = steps.find(s => s >= rawStep) ?? 1000;
    const smallTick = tickStep / 5;

    // Helper: world coordinate → screen x/y
    const worldToScreenX = (wx: number) => W / 2 + (wx - W / 2 + this.cam.x) * zoom;
    const worldToScreenY = (wy: number) => H / 2 + (wy - H / 2 + this.cam.y) * zoom;

    // Visible world range
    const worldL = screenToWorld(0, 0, this.cam, W, H).x;
    const worldR = screenToWorld(W, 0, this.cam, W, H).x;
    const worldT = screenToWorld(0, 0, this.cam, W, H).y;
    const worldB = screenToWorld(0, H, this.cam, W, H).y;

    // Ruler backgrounds
    ctx.fillStyle = 'rgba(10,10,11,0.85)';
    ctx.fillRect(0, 0, W, RULER_SIZE); // top
    ctx.fillRect(0, RULER_SIZE, RULER_SIZE, H - RULER_SIZE); // left

    // Corner square
    ctx.fillStyle = 'rgba(10,10,11,0.9)';
    ctx.fillRect(0, 0, RULER_SIZE, RULER_SIZE);

    // Ruler borders
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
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
      ctx.strokeStyle = isMajor ? 'rgba(255,255,255,0.25)' : 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 1;
      ctx.stroke();
      if (isMajor) {
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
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
      ctx.strokeStyle = isMajor ? 'rgba(255,255,255,0.25)' : 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 1;
      ctx.stroke();
      if (isMajor) {
        ctx.save();
        ctx.translate(9, sy);
        ctx.rotate(-Math.PI / 2);
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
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

  /** Draw only the bezier bridge (no circle arcs) — seam-free when circles are drawn on top */
  private drawBridgeOnly(
    ctx: CanvasRenderingContext2D, c1: Circle, c2: Circle,
    mb: MetaballResult, color: string
  ): void {
    const { p1, p2, p3, p4, h1, h2, h3, h4 } = mb;
    // Simple quad: p1 → p3 → p4 → p2, with straight edges on the circle sides
    // The straight edges (p3→p4, p2→p1) are inside the circles, so circles cover them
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

  /** Draw a small label near a point in world space */
  private drawLabel(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string, offsetX = 6, offsetY = -6): void {
    const s = 1 / this.cam.zoom;
    ctx.font = `${9 * s}px "DM Mono"`;
    ctx.fillStyle = color;
    ctx.textBaseline = 'bottom';
    ctx.textAlign = 'left';
    ctx.fillText(text, x + offsetX * s, y + offsetY * s);
  }

  private drawDebug(ctx: CanvasRenderingContext2D, c1: Circle, c2: Circle, mb: MetaballResult): void {
    const { p1, p2, p3, p4, h1, h2, h3, h4 } = mb;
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

    // Handle points + labels
    const handleLabels = ['h1', 'h2', 'h3', 'h4'];
    for (let i = 0; i < 4; i++) {
      const h = [h1, h2, h3, h4][i];
      ctx.beginPath(); ctx.arc(h.x, h.y, ps, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(78,205,196,0.9)'; ctx.fill();
      this.drawLabel(ctx, handleLabels[i], h.x, h.y, 'rgba(78,205,196,0.7)');
    }

    // Tangent points + labels
    const tangentLabels = ['p1', 'p2', 'p3', 'p4'];
    for (let i = 0; i < 4; i++) {
      const p = [p1, p2, p3, p4][i];
      ctx.beginPath(); ctx.arc(p.x, p.y, ps * 1.25, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,107,53,1)'; ctx.fill();
      this.drawLabel(ctx, tangentLabels[i], p.x, p.y, 'rgba(255,107,53,0.8)');
    }

    // Center dots + labels
    for (const [c, label] of [[c1, 'c1'], [c2, 'c2']] as [Circle, string][]) {
      ctx.beginPath(); ctx.arc(c.x, c.y, 2 / this.cam.zoom, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fill();
      this.drawLabel(ctx, label, c.x, c.y, 'rgba(255,255,255,0.5)', 6, 12);
    }

    ctx.globalCompositeOperation = 'source-over';
  }

  private drawConicalDebug(ctx: CanvasRenderingContext2D, circle: Circle, stub: ConicalStubResult): void {
    const { p1, p2, tip, h1, h2, tipHandle1, tipHandle2 } = stub;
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

    // Handle points + labels
    const handles = [h1, h2, tipHandle1, tipHandle2];
    const hLabels = ['h1', 'h2', 'th1', 'th2'];
    for (let i = 0; i < handles.length; i++) {
      ctx.beginPath(); ctx.arc(handles[i].x, handles[i].y, ps, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(78,205,196,0.9)'; ctx.fill();
      this.drawLabel(ctx, hLabels[i], handles[i].x, handles[i].y, 'rgba(78,205,196,0.7)');
    }

    // Tangent points + labels
    const tangents = [p1, p2];
    const tLabels = ['p1', 'p2'];
    for (let i = 0; i < tangents.length; i++) {
      ctx.beginPath(); ctx.arc(tangents[i].x, tangents[i].y, ps * 1.3, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,107,53,1)'; ctx.fill();
      this.drawLabel(ctx, tLabels[i], tangents[i].x, tangents[i].y, 'rgba(255,107,53,0.8)');
    }

    // Tip point + label
    ctx.beginPath(); ctx.arc(tip.x, tip.y, ps * 1.3, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,230,109,1)'; ctx.fill();
    this.drawLabel(ctx, 'tip', tip.x, tip.y, 'rgba(255,230,109,0.8)');

    // Center dot
    ctx.beginPath(); ctx.arc(circle.x, circle.y, 2 / this.cam.zoom, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fill();

    ctx.globalCompositeOperation = 'source-over';
  }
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
