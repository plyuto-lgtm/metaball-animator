import { useRef, useEffect, useState } from 'preact/hooks';
import { Plus, ViewGrid } from 'iconoir-react';
import { ViewportRenderer } from '../renderer/viewport';
import { addGroup } from '../model/store';
import { GlyphGridModal } from './GlyphGridModal';

export function Viewport() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<ViewportRenderer | null>(null);
  const [showGrid, setShowGrid] = useState(false);

  useEffect(() => {
    if (!canvasRef.current) return;
    const renderer = new ViewportRenderer(canvasRef.current);
    rendererRef.current = renderer;

    const onResize = () => renderer.resize();
    window.addEventListener('resize', onResize);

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
      <div class="viewport-add-row">
        <button
          class="viewport-add-floating"
          onClick={addGroup}
          title="Add metaball"
        >
          <Plus width={16} height={16} strokeWidth={2} />
          Add Metaball
        </button>
        <button
          class="viewport-add-floating"
          onClick={() => setShowGrid(true)}
          title="Build a metaball glyph on a grid"
        >
          <ViewGrid width={16} height={16} strokeWidth={2} />
          Grid Glyph
        </button>
      </div>
      {showGrid && <GlyphGridModal onClose={() => setShowGrid(false)} />}
    </div>
  );
}
