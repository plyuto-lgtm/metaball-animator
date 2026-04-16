import { useState, useCallback } from 'preact/hooks';
import { KeyframeEditor } from './KeyframeEditor';

export function RightSidebar() {
  const [width, setWidth] = useState(240);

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

  return (
    <div class="right-sidebar" style={{ width: `${width}px` }}>
      <div
        class="resize-handle-v"
        onPointerDown={onResizeWidth}
      />
      <div class="sidebar-content">
        <div class="sidebar-section" style={{ flex: 1 }}>
          <KeyframeEditor />
        </div>
      </div>
    </div>
  );
}
