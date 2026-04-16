import { useState, useRef, useCallback } from 'preact/hooks';
import { selectedGroupId } from '../model/store';
import { KeyframeEditor } from './KeyframeEditor';

type Corner = 'rb' | 'rt' | 'lb' | 'lt';

const MARGIN = 12;

export function RightSidebar() {
  if (!selectedGroupId.value) return null;

  const [corner, setCorner] = useState<Corner>('rb');
  const [dragging, setDragging] = useState(false);
  const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const offsetRef = useRef({ x: 0, y: 0 });

  const onPointerDown = useCallback((e: PointerEvent) => {
    const panel = panelRef.current;
    if (!panel) return;
    // Only drag from the top 30px of the panel
    const rect = panel.getBoundingClientRect();
    // Don't drag from interactive elements
    const el = e.target as HTMLElement;
    const tag = el.tagName;
    if (tag === 'INPUT' || tag === 'BUTTON' || tag === 'SVG' || tag === 'path') return;
    // Don't drag from clickable elements or elements inside interactive containers
    if (el.style.cursor === 'pointer') return;
    if (el.closest('.react-colorful') || el.closest('.color-picker-popover') || el.closest('.dropdown-menu')) return;

    e.preventDefault();
    offsetRef.current = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    setDragging(true);
    setDragPos({ x: rect.left, y: rect.top });
    panel.setPointerCapture(e.pointerId);
  }, []);

  const onPointerMove = useCallback((e: PointerEvent) => {
    if (!dragging) return;
    const parent = panelRef.current?.parentElement;
    if (!parent) return;
    const parentRect = parent.getBoundingClientRect();
    const panelW = panelRef.current!.offsetWidth;
    const panelH = panelRef.current!.offsetHeight;

    const x = Math.max(parentRect.left, Math.min(parentRect.right - panelW, e.clientX - offsetRef.current.x));
    const y = Math.max(parentRect.top, Math.min(parentRect.bottom - panelH, e.clientY - offsetRef.current.y));
    setDragPos({ x, y });
  }, [dragging]);

  const onPointerUp = useCallback(() => {
    if (!dragging || !dragPos || !panelRef.current) return;
    const parent = panelRef.current.parentElement;
    if (!parent) return;
    const parentRect = parent.getBoundingClientRect();
    const panelW = panelRef.current.offsetWidth;
    const panelH = panelRef.current.offsetHeight;

    // Find nearest corner based on panel center
    const cx = dragPos.x - parentRect.left + panelW / 2;
    const cy = dragPos.y - parentRect.top + panelH / 2;
    const midX = parentRect.width / 2;
    const midY = parentRect.height / 2;

    setCorner(
      cx < midX && cy < midY ? 'lt' :
      cx >= midX && cy < midY ? 'rt' :
      cx < midX && cy >= midY ? 'lb' : 'rb'
    );
    setDragging(false);
    setDragPos(null);
  }, [dragging, dragPos]);

  // Compute style
  let style: Record<string, string | number> = {};

  if (dragging && dragPos) {
    const parent = panelRef.current?.parentElement;
    if (parent) {
      const parentRect = parent.getBoundingClientRect();
      style = {
        left: `${dragPos.x - parentRect.left}px`,
        top: `${dragPos.y - parentRect.top}px`,
        transition: 'none',
      };
    }
  } else {
    if (corner.includes('r')) style.right = `${MARGIN}px`; else style.left = `${MARGIN}px`;
    if (corner.includes('b')) style.bottom = `${MARGIN}px`; else style.top = `${MARGIN}px`;
  }

  return (
    <div
      ref={panelRef}
      class="floating-panel"
      style={style}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
    >
      <KeyframeEditor />
    </div>
  );
}
