import { useRef, useEffect, useState, useCallback } from 'preact/hooks';
import { showEasingCurves } from '../model/store';
import { PlaybackControls } from './PlaybackControls';
import { LayerList } from './LayerList';
import { TimelineCanvasRenderer } from '../renderer/timeline-canvas';

export function Timeline() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<TimelineCanvasRenderer | null>(null);
  const sidebarScrollRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(320);

  useEffect(() => {
    if (!canvasRef.current) return;
    const renderer = new TimelineCanvasRenderer(canvasRef.current);
    rendererRef.current = renderer;

    // Wheel-over-canvas nudges renderer.scrollY; mirror it onto the
    // sidebar's scrollTop so the list rides along. Guarded by a simple
    // equality check to avoid re-entering the sidebar's own onScroll.
    renderer.onScrollYChange = (y) => {
      const el = sidebarScrollRef.current;
      if (el && el.scrollTop !== y) el.scrollTop = y;
    };

    const ro = new ResizeObserver(() => renderer.resize());
    ro.observe(canvasRef.current.parentElement!);

    return () => {
      renderer.destroy();
      ro.disconnect();
    };
  }, []);

  // Sidebar scroll → canvas scrollY. The canvas render loop runs every
  // frame so we don't need to explicitly request a repaint here.
  const onSidebarScroll = useCallback(() => {
    const el = sidebarScrollRef.current;
    const r = rendererRef.current;
    if (!el || !r) return;
    if (r.scrollY !== el.scrollTop) r.scrollY = el.scrollTop;
  }, []);

  const onResizeHeight = useCallback((e: PointerEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startH = height;

    const onMove = (ev: PointerEvent) => {
      const delta = startY - ev.clientY;
      setHeight(Math.max(120, Math.min(500, startH + delta)));
    };
    const onUp = () => {
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
    document.body.style.cursor = 'row-resize';
    document.body.style.userSelect = 'none';
  }, [height]);

  return (
    <div class="timeline" data-tour="timeline" style={{ height: `${height}px` }}>
      {/* Height drag handle */}
      <div class="resize-handle-h" onPointerDown={onResizeHeight} />
      <PlaybackControls />
      <div class={`timeline-body ${showEasingCurves.value ? 'easing-expanded' : ''}`} data-tour="tracks">
        <LayerList scrollRef={sidebarScrollRef} onScroll={onSidebarScroll} />
        <div class="track-area">
          <canvas ref={canvasRef} />
        </div>
      </div>
    </div>
  );
}
