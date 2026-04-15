import { project, currentFrame, selectedGroupId, selectedLayerId, selectedSegmentIdx } from '../model/store';
import { scrubTo } from '../model/playback';
import { evaluateEasing } from '../engine/easing';
import { pushSnapshot } from '../model/history';
import type { CircleLayer } from '../model/types';

const RULER_HEIGHT = 24;
const TRACK_HEIGHT = 28;       // matches layer-item height in CSS
const GROUP_HEADER_HEIGHT = 30; // matches layer-group-header height in CSS
const DIAMOND_SIZE = 7;
const PIXELS_PER_FRAME = 8;
const LEFT_MARGIN = 14; // gap so first diamond at frame 0 is fully visible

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
  private rafId = 0;

  // Interaction modes
  private mode: 'idle' | 'scrub' | 'drag-kf' = 'idle';
  private dragKf: { groupId: string; layerId: string; origFrame: number; kfIdx: number } | null = null;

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
    return Math.max(0, Math.round((x - LEFT_MARGIN + this.scrollX) / PIXELS_PER_FRAME));
  }

  private frameToX(frame: number): number {
    return LEFT_MARGIN + frame * PIXELS_PER_FRAME - this.scrollX;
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

    // Keyframe diamond → select + start drag
    const kfHit = this.hitTestKeyframe(x, y);
    if (kfHit) {
      selectedGroupId.value = kfHit.groupId;
      selectedLayerId.value = kfHit.layerId;
      selectedSegmentIdx.value = null;
      scrubTo(kfHit.frame);

      // Start drag mode
      pushSnapshot();
      this.mode = 'drag-kf';
      this.dragKf = {
        groupId: kfHit.groupId,
        layerId: kfHit.layerId,
        origFrame: kfHit.frame,
        kfIdx: kfHit.kfIdx,
      };
      this.canvas.setPointerCapture(e.pointerId);
      return;
    }

    // Segment → select segment
    const segHit = this.hitTestSegment(x, y);
    if (segHit) {
      selectedGroupId.value = segHit.groupId;
      selectedLayerId.value = segHit.layerId;
      selectedSegmentIdx.value = segHit.segmentIdx;
      return;
    }

    // Empty area → scrub
    selectedSegmentIdx.value = null;
    this.mode = 'scrub';
    scrubTo(this.xToFrame(x));
    this.canvas.setPointerCapture(e.pointerId);
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (this.mode === 'scrub') {
      scrubTo(this.xToFrame(e.offsetX));
    } else if (this.mode === 'drag-kf' && this.dragKf) {
      const newFrame = Math.max(0, this.xToFrame(e.offsetX));
      this.moveKeyframe(this.dragKf, newFrame);
    }
  };

  private onPointerUp = (): void => {
    this.mode = 'idle';
    this.dragKf = null;
  };

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    this.scrollX = Math.max(0, this.scrollX + e.deltaX + e.deltaY);
  };

  // ─── Keyframe Dragging ───

  private moveKeyframe(
    drag: { groupId: string; layerId: string; kfIdx: number },
    newFrame: number
  ): void {
    const p = project.value;
    const duration = p.duration;
    const clampedFrame = Math.max(0, Math.min(duration - 1, newFrame));

    project.value = {
      ...p,
      groups: p.groups.map(g => {
        if (g.id !== drag.groupId) return g;
        const patchLayer = (l: CircleLayer): CircleLayer => {
          if (l.id !== drag.layerId) return l;
          // Check no other keyframe at this frame
          const hasConflict = l.keyframes.some((k, i) => i !== drag.kfIdx && k.frame === clampedFrame);
          if (hasConflict) return l;

          const kfs = l.keyframes.map((k, i) =>
            i === drag.kfIdx ? { ...k, frame: clampedFrame } : k
          );
          kfs.sort((a, b) => a.frame - b.frame);
          // Update kfIdx after sort
          const newIdx = kfs.findIndex(k => k.frame === clampedFrame);
          if (newIdx >= 0) drag.kfIdx = newIdx;
          return { ...l, keyframes: kfs };
        };
        return { ...g, circles: g.circles.map(c => patchLayer(c)) };
      }),
    };

    // Move playhead to follow the dragged keyframe
    scrubTo(clampedFrame);
  }

  // ─── Hit Testing ───

  private hitTestKeyframe(x: number, y: number): { groupId: string; layerId: string; frame: number; kfIdx: number } | null {
    const groups = project.value.groups;
    let trackY = RULER_HEIGHT;

    for (const group of groups) {
      trackY += GROUP_HEADER_HEIGHT;
      for (const layer of group.circles) {
        const cy = trackY + TRACK_HEIGHT / 2;
        for (let ki = 0; ki < layer.keyframes.length; ki++) {
          const kf = layer.keyframes[ki];
          const kx = this.frameToX(kf.frame);
          if (Math.abs(x - kx) < DIAMOND_SIZE + 3 && Math.abs(y - cy) < DIAMOND_SIZE + 3) {
            return { groupId: group.id, layerId: layer.id, frame: kf.frame, kfIdx: ki };
          }
        }
        trackY += TRACK_HEIGHT;
      }
    }
    return null;
  }

  private hitTestSegment(x: number, y: number): { groupId: string; layerId: string; segmentIdx: number } | null {
    const groups = project.value.groups;
    let trackY = RULER_HEIGHT;

    for (const group of groups) {
      trackY += GROUP_HEADER_HEIGHT;
      for (const layer of group.circles) {
        const cy = trackY + TRACK_HEIGHT / 2;
        if (Math.abs(y - cy) < TRACK_HEIGHT / 2) {
          for (let i = 0; i < layer.keyframes.length - 1; i++) {
            const x1 = this.frameToX(layer.keyframes[i].frame);
            const x2 = this.frameToX(layer.keyframes[i + 1].frame);
            if (x > x1 + DIAMOND_SIZE && x < x2 - DIAMOND_SIZE) {
              return { groupId: group.id, layerId: layer.id, segmentIdx: i };
            }
          }
        }
        trackY += TRACK_HEIGHT;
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
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    const duration = project.value.duration;
    const groups = project.value.groups;
    const frame = currentFrame.value;
    const selGroup = selectedGroupId.value;
    const selLayer = selectedLayerId.value;
    const selSegment = selectedSegmentIdx.value;

    // ─── Ruler ───
    ctx.fillStyle = 'rgba(255,255,255,0.02)';
    ctx.fillRect(0, 0, W, RULER_HEIGHT);
    ctx.font = '9px "DM Mono"';
    ctx.textBaseline = 'top';

    for (let f = 0; f <= duration; f++) {
      const x = this.frameToX(f);
      if (x < -10 || x > W + 10) continue;
      if (f % 10 === 0) {
        ctx.beginPath(); ctx.moveTo(x, RULER_HEIGHT - 8); ctx.lineTo(x, RULER_HEIGHT);
        ctx.strokeStyle = 'rgba(255,255,255,0.15)'; ctx.lineWidth = 1; ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.25)';
        ctx.fillText(String(f), x + 3, 5);
      } else if (f % 5 === 0) {
        ctx.beginPath(); ctx.moveTo(x, RULER_HEIGHT - 5); ctx.lineTo(x, RULER_HEIGHT);
        ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.lineWidth = 1; ctx.stroke();
      }
    }
    ctx.beginPath(); ctx.moveTo(0, RULER_HEIGHT); ctx.lineTo(W, RULER_HEIGHT);
    ctx.strokeStyle = 'rgba(255,255,255,0.06)'; ctx.lineWidth = 1; ctx.stroke();

    // ─── Tracks ───
    let trackY = RULER_HEIGHT;

    for (const group of groups) {
      const isGroupSel = selGroup === group.id;

      // Group header row
      ctx.fillStyle = isGroupSel ? 'rgba(255,107,53,0.06)' : 'rgba(255,255,255,0.015)';
      ctx.fillRect(0, trackY, W, GROUP_HEADER_HEIGHT);
      // Color accent bar
      ctx.fillStyle = group.color;
      ctx.globalAlpha = 0.6;
      ctx.fillRect(0, trackY, 3, GROUP_HEADER_HEIGHT);
      ctx.globalAlpha = 1;
      // Bottom border
      ctx.beginPath(); ctx.moveTo(0, trackY + GROUP_HEADER_HEIGHT);
      ctx.lineTo(W, trackY + GROUP_HEADER_HEIGHT);
      ctx.strokeStyle = 'rgba(255,255,255,0.04)'; ctx.lineWidth = 1; ctx.stroke();

      trackY += GROUP_HEADER_HEIGHT;

      // Layer tracks
      for (const layer of group.circles) {
        const isLayerSel = selLayer === layer.id;
        const cy = trackY + TRACK_HEIGHT / 2;

        // Track bg
        if (isLayerSel) {
          ctx.fillStyle = 'rgba(255,107,53,0.04)';
          ctx.fillRect(0, trackY, W, TRACK_HEIGHT);
        }

        // Track bottom divider
        ctx.beginPath(); ctx.moveTo(0, trackY + TRACK_HEIGHT);
        ctx.lineTo(W, trackY + TRACK_HEIGHT);
        ctx.strokeStyle = 'rgba(255,255,255,0.03)'; ctx.lineWidth = 1; ctx.stroke();

        // ── Segments ──
        for (let i = 0; i < layer.keyframes.length - 1; i++) {
          const kf = layer.keyframes[i];
          const nextKf = layer.keyframes[i + 1];
          const x1 = this.frameToX(kf.frame);
          const x2 = this.frameToX(nextKf.frame);
          const segW = x2 - x1;
          if (x2 < 0 || x1 > W || segW < 4) continue;

          const isSegSel = isLayerSel && selSegment === i;

          // Segment highlight
          if (isSegSel) {
            ctx.fillStyle = 'rgba(255,107,53,0.08)';
            const r = 3;
            this.roundRect(ctx, x1 + 1, trackY + 3, segW - 2, TRACK_HEIGHT - 6, r);
            ctx.fill();
            ctx.strokeStyle = 'rgba(255,107,53,0.25)';
            ctx.lineWidth = 1;
            this.roundRect(ctx, x1 + 1, trackY + 3, segW - 2, TRACK_HEIGHT - 6, r);
            ctx.stroke();
          }

          // Easing curve
          const curveH = TRACK_HEIGHT - 12;
          const curveBot = trackY + TRACK_HEIGHT - 6;
          ctx.beginPath();
          const steps = Math.max(8, Math.min(40, Math.floor(segW / 3)));
          for (let s = 0; s <= steps; s++) {
            const t = s / steps;
            const v = evaluateEasing(kf.easing, t);
            const px = x1 + t * segW;
            const py = curveBot - v * curveH;
            if (s === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
          }
          ctx.strokeStyle = group.color;
          ctx.globalAlpha = isSegSel ? 0.65 : isLayerSel ? 0.3 : 0.12;
          ctx.lineWidth = isSegSel ? 2 : 1.5;
          ctx.stroke();
          ctx.globalAlpha = 1;

          // Easing label
          if (segW > 36) {
            const label = EASING_LABELS[kf.easing.type] || kf.easing.type.slice(0, 3).toUpperCase();
            ctx.font = '7px "DM Mono"';
            ctx.textBaseline = 'bottom';
            ctx.textAlign = 'center';
            ctx.fillStyle = isSegSel ? group.color : 'rgba(255,255,255,0.12)';
            ctx.globalAlpha = isSegSel ? 0.8 : 0.5;
            ctx.fillText(label, x1 + segW / 2, trackY + TRACK_HEIGHT - 1);
            ctx.globalAlpha = 1;
            ctx.textAlign = 'left'; ctx.textBaseline = 'top';
          }
        }

        // ── Keyframe diamonds ──
        for (let ki = 0; ki < layer.keyframes.length; ki++) {
          const kf = layer.keyframes[ki];
          const x = this.frameToX(kf.frame);
          if (x < -DIAMOND_SIZE * 2 || x > W + DIAMOND_SIZE * 2) continue;

          const isOnPlayhead = kf.frame === frame;
          const isDraggingThis = this.mode === 'drag-kf' && this.dragKf?.layerId === layer.id && this.dragKf?.kfIdx === ki;
          const size = (isLayerSel ? DIAMOND_SIZE + 1 : DIAMOND_SIZE) + (isDraggingThis ? 2 : 0);

          // Glow
          if (isLayerSel && isOnPlayhead) {
            ctx.save();
            ctx.translate(x, cy); ctx.rotate(Math.PI / 4);
            ctx.fillStyle = '#ff6b35'; ctx.globalAlpha = 0.12;
            ctx.fillRect(-size - 3, -size - 3, (size + 3) * 2, (size + 3) * 2);
            ctx.globalAlpha = 1; ctx.restore();
          }

          // Diamond
          ctx.save();
          ctx.translate(x, cy); ctx.rotate(Math.PI / 4);
          ctx.fillStyle = (isLayerSel) ? '#ff6b35' : group.color;
          ctx.globalAlpha = (isLayerSel && isOnPlayhead) ? 1 : isLayerSel ? 0.8 : 0.55;
          ctx.fillRect(-size / 2, -size / 2, size, size);
          // Border
          ctx.strokeStyle = isLayerSel ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.1)';
          ctx.lineWidth = (isOnPlayhead && isLayerSel) ? 1.5 : 0.5;
          ctx.globalAlpha = 1;
          ctx.strokeRect(-size / 2, -size / 2, size, size);
          ctx.restore();
        }

        trackY += TRACK_HEIGHT;
      }
    }

    // ─── Playhead ───
    const phX = this.frameToX(frame);
    if (phX >= 0 && phX <= W) {
      ctx.beginPath(); ctx.moveTo(phX, 0); ctx.lineTo(phX, RULER_HEIGHT);
      ctx.strokeStyle = '#ff6b35'; ctx.lineWidth = 2; ctx.stroke();

      ctx.beginPath(); ctx.moveTo(phX, RULER_HEIGHT); ctx.lineTo(phX, H);
      ctx.strokeStyle = 'rgba(255,107,53,0.3)'; ctx.lineWidth = 1; ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(phX - 6, 0); ctx.lineTo(phX + 6, 0); ctx.lineTo(phX, 8);
      ctx.closePath(); ctx.fillStyle = '#ff6b35'; ctx.fill();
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
