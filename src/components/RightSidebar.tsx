import { useState, useRef, useCallback } from 'preact/hooks';
import { KeyframeEditor } from './KeyframeEditor';
import { ConnectionParamsPanel } from './ConnectionParams';

export function RightSidebar() {
  const [width, setWidth] = useState(240);
  const [splitRatio, setSplitRatio] = useState(0.5);
  const [connCollapsed, setConnCollapsed] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const onResizeWidth = useCallback((e: PointerEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = width;

    const onMove = (ev: PointerEvent) => {
      const delta = startX - ev.clientX;
      setWidth(Math.max(240, Math.min(420, startW + delta)));
    };
    const onUp = () => {
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  }, [width]);

  const onResizeSplit = useCallback((e: PointerEvent) => {
    e.preventDefault();
    const container = containerRef.current;
    if (!container) return;

    const onMove = (ev: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      const y = ev.clientY - rect.top;
      const ratio = Math.max(0.15, Math.min(0.85, y / rect.height));
      setSplitRatio(ratio);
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
  }, []);

  return (
    <div class="right-sidebar" style={{ width: `${width}px` }}>
      {/* Width drag handle */}
      <div
        class="resize-handle-v"
        onPointerDown={onResizeWidth}
      />

      <div class="sidebar-content" ref={containerRef}>
        {/* Top section: Shape properties */}
        <div class="sidebar-section" style={{
          flex: connCollapsed ? '1' : `0 0 ${splitRatio * 100}%`,
        }}>
          <KeyframeEditor />
        </div>

        {/* Split drag handle — hidden when connection collapsed */}
        {!connCollapsed && (
          <div
            class="resize-handle-h"
            onPointerDown={onResizeSplit}
          />
        )}

        {/* Bottom section: Connection */}
        <div class="sidebar-section" style={{
          flex: connCollapsed ? '0 0 auto' : 1,
          overflowY: connCollapsed ? 'hidden' : 'auto',
        }}>
          <ConnectionParamsPanel
            collapsed={connCollapsed}
            onToggle={() => setConnCollapsed(!connCollapsed)}
          />
        </div>
      </div>
    </div>
  );
}
