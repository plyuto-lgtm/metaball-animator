import { useRef, useEffect, useState, useCallback } from 'preact/hooks';
import { showEasingCurves } from '../model/store';
import { PlaybackControls } from './PlaybackControls';
import { LayerList } from './LayerList';
import { TimelineCanvasRenderer } from '../renderer/timeline-canvas';

export function Timeline() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<TimelineCanvasRenderer | null>(null);
  const [height, setHeight] = useState(280);

  useEffect(() => {
    if (!canvasRef.current) return;
    const renderer = new TimelineCanvasRenderer(canvasRef.current);
    rendererRef.current = renderer;

    const ro = new ResizeObserver(() => renderer.resize());
    ro.observe(canvasRef.current.parentElement!);

    return () => {
      renderer.destroy();
      ro.disconnect();
    };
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
    <div class="timeline" style={{ height: `${height}px` }}>
      {/* Height drag handle */}
      <div class="resize-handle-h" onPointerDown={onResizeHeight} />
      <PlaybackControls />
      <div class={`timeline-body ${showEasingCurves.value ? 'easing-expanded' : ''}`}>
        <LayerList />
        <div class="track-area">
          <canvas ref={canvasRef} />
        </div>
      </div>
    </div>
  );
}
