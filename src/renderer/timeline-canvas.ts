import { project, currentFrame, selectedGroupId, selectedLayerId, selectedSegmentIdx, showEasingCurves } from '../model/store';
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

const RULER_HEIGHT = 32;
const TRACK_HEIGHT_NORMAL = 28;
const TRACK_HEIGHT_CURVES = 56;
const GROUP_HEADER_HEIGHT = 30; // matches layer-group-header height in CSS
const DIAMOND_SIZE = 7;
const DEFAULT_PPF = 8;
const MIN_PPF = 2;
const MAX_PPF = 30;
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
  ppf = DEFAULT_PPF; // pixels per frame (zoom level)
  private rafId = 0;
  private didInitialFit = false;

  // Interaction modes
  private mode: 'idle' | 'scrub' | 'drag-kf' | 'drag-seg' = 'idle';
  private dragKf: { groupId: string; layerId: string; origFrame: number; kfIdx: number } | null = null;
  private dragSeg: { groupId: string; layerId: string; segIdx: number; startFrame: number; endFrame: number; anchorX: number; wallLeft: number; wallRight: number } | null = null;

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

    // Segment first — uses 0.3-frame buffer from each diamond end,
    // so clicking on a diamond (frame distance < 0.3) falls through to keyframe hit
    const segHit = this.hitTestSegment(x, y);
    if (segHit) {
      selectedGroupId.value = segHit.groupId;
      selectedLayerId.value = segHit.layerId;
      selectedSegmentIdx.value = segHit.segmentIdx;

      // Start segment drag
      const group = project.value.groups.find(g => g.id === segHit.groupId);
      const layer = group?.circles.find(c => c.id === segHit.layerId);
      if (layer) {
        pushSnapshot();
        const kf = layer.keyframes[segHit.segmentIdx];
        const nextKf = layer.keyframes[segHit.segmentIdx + 1];
        // Find walls: nearest keyframes outside the segment
        let wallLeft = 0;
        for (let i = segHit.segmentIdx - 1; i >= 0; i--) {
          wallLeft = layer.keyframes[i].frame;
          break;
        }
        let wallRight = project.value.duration - 1;
        for (let i = segHit.segmentIdx + 2; i < layer.keyframes.length; i++) {
          wallRight = layer.keyframes[i].frame;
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
    } else if (this.mode === 'drag-seg' && this.dragSeg) {
      this.moveSegment(e.offsetX);
    }
  };

  private onPointerUp = (): void => {
    if (this.mode === 'drag-seg') {
      this.finalizeSegmentDrag();
    }
    this.mode = 'idle';
    this.dragKf = null;
    this.dragSeg = null;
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
    } else {
      // Pan — clamp to the real timeline bounds (no overscroll sliver
      // past the last frame).
      this.scrollX = this.clampScroll(this.scrollX + e.deltaX + e.deltaY);
    }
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

  // ─── Segment Dragging ───

  private moveSegment(mouseX: number): void {
    const seg = this.dragSeg!;
    const deltaFrames = Math.round((mouseX - seg.anchorX) / this.ppf);
    if (deltaFrames === 0) return;

    // Clamp: segment start can't go below wallLeft, segment end can't go above wallRight
    const minDelta = seg.wallLeft - seg.startFrame;
    const maxDelta = seg.wallRight - seg.endFrame;
    const clampedDelta = Math.max(minDelta, Math.min(maxDelta, deltaFrames));
    if (clampedDelta === 0) return;

    const newStart = seg.startFrame + clampedDelta;
    const newEnd = seg.endFrame + clampedDelta;

    const p = project.value;
    project.value = {
      ...p,
      groups: p.groups.map(g => {
        if (g.id !== seg.groupId) return g;
        return {
          ...g,
          circles: g.circles.map(l => {
            if (l.id !== seg.layerId) return l;
            const kfs = [...l.keyframes];
            kfs[seg.segIdx] = { ...kfs[seg.segIdx], frame: newStart };
            kfs[seg.segIdx + 1] = { ...kfs[seg.segIdx + 1], frame: newEnd };
            return { ...l, keyframes: kfs };
          }),
        };
      }),
    };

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

    project.value = {
      ...p,
      groups: p.groups.map(g => {
        if (g.id !== seg.groupId) return g;
        return {
          ...g,
          circles: g.circles.map(l => {
            if (l.id !== seg.layerId) return l;
            const kfs = l.keyframes.filter((k, i) => {
              // Remove the wall keyframe that was overridden (not part of the segment)
              if (startOnWall && i !== seg.segIdx && k.frame === seg.wallLeft) return false;
              if (endOnWall && i !== seg.segIdx + 1 && k.frame === seg.wallRight) return false;
              return true;
            });
            return { ...l, keyframes: kfs };
          }),
        };
      }),
    };
  }

  // ─── Hit Testing ───

  private hitTestKeyframe(x: number, y: number): { groupId: string; layerId: string; frame: number; kfIdx: number } | null {
    const groups = project.value.groups;
    const trackH = showEasingCurves.value ? TRACK_HEIGHT_CURVES : TRACK_HEIGHT_NORMAL;
    let trackY = RULER_HEIGHT;

    for (const group of groups) {
      trackY += GROUP_HEADER_HEIGHT;
      for (const layer of group.circles) {
        const cy = trackY + trackH / 2;
        for (let ki = 0; ki < layer.keyframes.length; ki++) {
          const kf = layer.keyframes[ki];
          const kx = this.frameToX(kf.frame);
          if (Math.abs(x - kx) < DIAMOND_SIZE + 3 && Math.abs(y - cy) < DIAMOND_SIZE + 3) {
            return { groupId: group.id, layerId: layer.id, frame: kf.frame, kfIdx: ki };
          }
        }
        trackY += trackH;
      }
    }
    return null;
  }

  private hitTestSegment(x: number, y: number): { groupId: string; layerId: string; segmentIdx: number } | null {
    const groups = project.value.groups;
    const trackH = showEasingCurves.value ? TRACK_HEIGHT_CURVES : TRACK_HEIGHT_NORMAL;
    let trackY = RULER_HEIGHT;

    // Convert click to frame, then find which segment it falls in
    const clickFrame = (x - LEFT_MARGIN + this.scrollX) / this.ppf;

    for (const group of groups) {
      trackY += GROUP_HEADER_HEIGHT;
      for (const layer of group.circles) {
        const cy = trackY + trackH / 2;
        if (Math.abs(y - cy) < trackH / 2) {
          for (let i = 0; i < layer.keyframes.length - 1; i++) {
            const kf = layer.keyframes[i];
            const nextKf = layer.keyframes[i + 1];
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
    ctx.beginPath(); ctx.moveTo(0, RULER_HEIGHT); ctx.lineTo(W, RULER_HEIGHT);
    ctx.strokeStyle = fg(0.06); ctx.lineWidth = 1; ctx.stroke();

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
    let trackY = RULER_HEIGHT;

    for (const group of groups) {
      const isGroupSel = selGroup === group.id;

      // Group header row
      ctx.fillStyle = isGroupSel ? 'rgba(255,107,53,0.06)' : fg(0.02);
      ctx.fillRect(0, trackY, W, GROUP_HEADER_HEIGHT);
      // Color accent bar
      ctx.fillStyle = group.color;
      ctx.globalAlpha = 0.6;
      ctx.fillRect(0, trackY, 3, GROUP_HEADER_HEIGHT);
      ctx.globalAlpha = 1;
      // Bottom border
      ctx.beginPath(); ctx.moveTo(0, trackY + GROUP_HEADER_HEIGHT);
      ctx.lineTo(W, trackY + GROUP_HEADER_HEIGHT);
      ctx.strokeStyle = fg(0.06); ctx.lineWidth = 1; ctx.stroke();

      trackY += GROUP_HEADER_HEIGHT;

      // Layer tracks
      for (const layer of group.circles) {
        const isLayerSel = selLayer === layer.id;
        const cy = trackY + trackH / 2;

        // Track bg
        if (isLayerSel) {
          ctx.fillStyle = 'rgba(255,107,53,0.04)';
          ctx.fillRect(0, trackY, W, trackH);
        }

        // Track bottom divider
        ctx.beginPath(); ctx.moveTo(0, trackY + trackH);
        ctx.lineTo(W, trackY + trackH);
        ctx.strokeStyle = fg(0.04); ctx.lineWidth = 1; ctx.stroke();

        // ── Segments ──
        for (let i = 0; i < layer.keyframes.length - 1; i++) {
          const kf = layer.keyframes[i];
          const nextKf = layer.keyframes[i + 1];

          // Skip segment if keyframes have identical values (no transition)
          if (kf.x === nextKf.x && kf.y === nextKf.y && kf.radius === nextKf.radius) continue;

          const x1 = this.frameToX(kf.frame);
          const x2 = this.frameToX(nextKf.frame);
          const segW = x2 - x1;
          if (x2 < 0 || x1 > W) continue;

          const isSegSel = isLayerSel && selSegment === i;
          const tooNarrow = segW < DIAMOND_SIZE * 2;

          // Segment highlight
          if (isSegSel && !tooNarrow) {
            ctx.fillStyle = 'rgba(255,107,53,0.08)';
            const r = 3;
            this.roundRect(ctx, x1 + 1, trackY + 3, segW - 2, trackH - 6, r);
            ctx.fill();
            ctx.strokeStyle = 'rgba(255,107,53,0.25)';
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
            const allKfs = layer.keyframes;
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
              ctx.globalAlpha = isSegSel ? 0.8 : isLayerSel ? 0.4 : 0.15;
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
            ctx.beginPath();
            ctx.moveTo(x1, midY);
            ctx.lineTo(x2, midY);
            ctx.strokeStyle = isSegSel ? '#ff6b35' : isLayerSel ? '#ff6b35' : '#6b6b6b';
            ctx.globalAlpha = isSegSel ? 0.6 : isLayerSel ? 0.3 : 1;
            ctx.lineWidth = isSegSel ? 2.5 : 2;
            ctx.stroke();
            ctx.globalAlpha = 1;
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
          ctx.fillStyle = isLayerSel ? '#ff6b35' : '#6b6b6b';
          ctx.globalAlpha = (isLayerSel && isOnPlayhead) ? 1 : isLayerSel ? 0.8 : 1;
          ctx.fillRect(-size / 2, -size / 2, size, size);
          // Border
          ctx.strokeStyle = isLayerSel ? fg(0.5) : fg(0.15);
          ctx.lineWidth = (isOnPlayhead && isLayerSel) ? 1.5 : 0.5;
          ctx.globalAlpha = 1;
          ctx.strokeRect(-size / 2, -size / 2, size, size);
          ctx.restore();
        }

        trackY += trackH;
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
