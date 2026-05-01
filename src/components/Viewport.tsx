import { useRef, useEffect, useState } from 'preact/hooks';
import { Plus, ViewGrid } from 'iconoir-react';
import { ViewportRenderer } from '../renderer/viewport';
import { addGroup, addGenerativeGroup } from '../model/store';

export function Viewport() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<ViewportRenderer | null>(null);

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
      <div class="viewport-add-cluster">
        <button
          class="viewport-add-floating"
          onClick={addGroup}
          title="Add metaball"
        >
          <Plus width={16} height={16} strokeWidth={2} />
          Add Metaball
        </button>
        <AddGridButton />
      </div>
    </div>
  );
}

/** Button + popover for creating a generative grid group. The popover lets
 *  the user pick density before the grid is committed to the project, since
 *  changing density after creation rebuilds the grid and discards keyframe
 *  history (see `setGenerativeDensity`). */
function AddGridButton() {
  const [open, setOpen] = useState(false);
  const [density, setDensity] = useState(1);
  const [size, setSize] = useState(0.6);
  const wrapRef = useRef<HTMLDivElement>(null);

  // Close on outside click — popover is non-modal, so a stray viewport
  // click should dismiss without committing.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [open]);

  const commit = () => {
    addGenerativeGroup(density, size);
    setOpen(false);
  };

  return (
    <div ref={wrapRef} style={{ position: 'relative', display: 'inline-flex' }}>
      <button
        class="viewport-add-floating viewport-add-floating-secondary"
        onClick={() => setOpen(o => !o)}
        title="Add grid group"
      >
        <ViewGrid width={14} height={14} strokeWidth={2} />
        Add Grid
      </button>
      {open && (
        <div class="grid-add-popover">
          <div class="grid-add-popover-row">
            <span class="grid-add-popover-label">Density</span>
            <DensityStepper value={density} onChange={setDensity} />
          </div>
          <div class="grid-add-popover-row">
            <span class="grid-add-popover-label">Size</span>
            <input
              type="range"
              min={0.3}
              max={0.85}
              step={0.05}
              value={size}
              onInput={(e) => setSize(parseFloat((e.target as HTMLInputElement).value))}
              class="grid-add-popover-slider"
            />
            <span class="grid-add-popover-readout">{Math.round(size * 100)}%</span>
          </div>
          <button class="grid-add-popover-confirm" onClick={commit}>
            Add Grid
          </button>
        </div>
      )}
    </div>
  );
}

function DensityStepper({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <span class="density-stepper">
      <button
        onClick={() => onChange(Math.max(1, value - 1))}
        disabled={value <= 1}
        class="density-stepper-btn"
      >−</button>
      <span class="density-stepper-value">{value}</span>
      <button
        onClick={() => onChange(value + 1)}
        class="density-stepper-btn"
      >+</button>
    </span>
  );
}
