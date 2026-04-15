import { useRef, useEffect } from 'preact/hooks';
import { ViewportRenderer } from '../renderer/viewport';

export function Viewport() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<ViewportRenderer | null>(null);

  useEffect(() => {
    if (!canvasRef.current) return;
    const renderer = new ViewportRenderer(canvasRef.current);
    rendererRef.current = renderer;

    const onResize = () => renderer.resize();
    window.addEventListener('resize', onResize);

    // Also observe the container for size changes
    const ro = new ResizeObserver(() => renderer.resize());
    ro.observe(canvasRef.current.parentElement!);

    return () => {
      renderer.destroy();
      window.removeEventListener('resize', onResize);
      ro.disconnect();
    };
  }, []);

  return (
    <div class="viewport-container">
      <canvas ref={canvasRef} />
    </div>
  );
}
