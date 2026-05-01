import { useRef, useEffect } from 'preact/hooks';
import { Plus } from 'iconoir-react';
import { ViewportRenderer } from '../renderer/viewport';
import { addGroup } from '../model/store';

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
    <div class="viewport-container" data-tour="viewport">
      <canvas ref={canvasRef} />
      <button
        class="viewport-add-floating"
        onClick={addGroup}
        title="Add metaball"
      >
        <Plus width={16} height={16} strokeWidth={2} />
        Add Metaball
      </button>
    </div>
  );
}
