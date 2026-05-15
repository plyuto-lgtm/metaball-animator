import { useState, useRef, useCallback } from 'preact/hooks';
import { project, selectedGroupId, selectedLayerId, selectedSegmentIdx, effectiveMultiLayers, selectedMultiKeyframes, selectedMultiSegments, selectedBridge, selectedCanvas } from '../model/store';
import { KeyframeEditor, AlignmentButtons, RelationEditor, MultiSegmentEditor, BridgeEditor } from './KeyframeEditor';
import { UIColorPicker } from './UI';

type Corner = 'rb' | 'rt' | 'lb' | 'lt';

const MARGIN = 12;

export function RightSidebar() {
  // Hooks have to run on every render — Preact / React rules-of-hooks.
  // The early "is the sidebar visible at all?" check used to live above
  // the hook calls; it now sits below them so the hook order stays
  // stable across renders. Hooks themselves are cheap (a few ref/state
  // slots) so the cost of always-running them is negligible.
  const [corner, setCorner] = useState<Corner>('rb');
  const [dragging, setDragging] = useState(false);
  const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const offsetRef = useRef({ x: 0, y: 0 });

  // Show whenever there's a group focus OR a cross-group multi-selection
  // (the alignment-only panel needs to render even when the multi-set was
  // promoted purely from "all keyframes selected" without a primary group),
  // OR a multi-segment selection (segments don't promote layers, so we'd
  // bail early without this branch).
  const sidebarHidden =
    !selectedGroupId.value
    && effectiveMultiLayers.value.size < 2
    && selectedMultiSegments.value.size < 2
    && !selectedBridge.value
    && !selectedCanvas.value;

  const onPointerDown = useCallback((e: PointerEvent) => {
    const panel = panelRef.current;
    if (!panel) return;
    const rect = panel.getBoundingClientRect();
    // Only drag from the top 28px of the stack — covers the topmost card's
    // header/label area without stealing clicks from inputs further down.
    if (e.clientY - rect.top > 28) return;
    // Don't drag if interacting with a control inside the header
    const target = e.target as HTMLElement;
    if (target.closest('button, input, .dropdown, .color-picker-popover, [class*="react-colorful"]')) return;

    e.preventDefault();
    window.dispatchEvent(new Event('panel-drag-start'));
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

  // ── Resolve which layers the alignment rail should target ──
  // Mirrors the same branches KeyframeEditor uses to decide what panel to
  // render. Lifting the logic up here lets the alignment card live in its
  // own floating window above the item-settings card.
  const alignLayerIds = computeAlignLayerIds();

  // The per-item inspector is suppressed in multi-selection mode (the
  // alignment card carries the only action that applies to a heterogeneous
  // set). Bridge selection also takes priority — the bridge editor replaces
  // the keyframe editor when a bridge row is the active focus.
  const showBridge = !!selectedBridge.value;
  const showInspector = !showBridge
    && effectiveMultiLayers.value.size < 2
    && selectedMultiSegments.value.size < 2
    && !!selectedGroupId.value;
  const showMultiSegment = !showBridge && selectedMultiSegments.value.size >= 2;

  // The relation editor appears as its own floating card whenever a
  // single circle is selected inside a group of 2+ — i.e. when
  // "connects to X" is even a meaningful question.
  const relationContext = (() => {
    if (effectiveMultiLayers.value.size >= 2) return null;
    if (selectedSegmentIdx.value !== null) return null;
    const groupId = selectedGroupId.value;
    const layerId = selectedLayerId.value;
    if (!groupId || !layerId) return null;
    const group = project.value.groups.find(g => g.id === groupId);
    if (!group || group.circles.length < 2) return null;
    const layer = group.circles.find(c => c.id === layerId);
    return layer ? { layer, group } : null;
  })();

  if (sidebarHidden) return null;

  return (
    <div
      ref={panelRef}
      class="floating-panel-stack"
      data-tour="right-sidebar"
      style={style}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
    >
      {/* Relations card sits at the top of the stack so the connection
          context is the first thing the user sees, and is capped at 40%
          of the stack so it never crowds the inspector below — long
          relation lists scroll inside the card. */}
      {relationContext && (
        <div class="floating-panel floating-panel--relations" style={{ padding: '10px 12px' }}>
          <RelationEditor layer={relationContext.layer} group={relationContext.group} />
        </div>
      )}
      {alignLayerIds && alignLayerIds.length > 0 && (
        <div class="floating-panel" style={{ padding: '10px 12px' }}>
          <AlignmentButtons layerIds={alignLayerIds} />
        </div>
      )}
      {showInspector && (
        <div class="floating-panel">
          <KeyframeEditor />
        </div>
      )}
      {showMultiSegment && (
        <div class="floating-panel">
          <MultiSegmentEditor />
        </div>
      )}
      {showBridge && (
        <div class="floating-panel">
          <BridgeEditor />
        </div>
      )}
      {selectedCanvas.value
        && !selectedGroupId.value
        && effectiveMultiLayers.value.size < 2
        && selectedMultiSegments.value.size < 2
        && !selectedBridge.value && (
        <div class="floating-panel">
          <CanvasInspector />
        </div>
      )}
    </div>
  );
}

/** Inspector card shown when the user clicks the empty canvas. Carries
 *  the project's canvas-fill color picker and a quick W×H readout —
 *  same level as the per-layer / per-bridge inspectors, scoped to the
 *  canvas as a "global" object. */
function CanvasInspector() {
  const bgColor = project.value.bgColor ?? '';
  const vp = project.value.viewport;

  const setBg = (color: string) => {
    project.value = { ...project.value, bgColor: color };
  };

  const resetBg = () => {
    const next = { ...project.value };
    delete next.bgColor;
    project.value = next;
  };

  return (
    <div style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{
        fontSize: 'var(--fs-xs)', color: 'var(--text-dim)',
        textTransform: 'uppercase', letterSpacing: '0.8px',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      }}>
        <span>Canvas</span>
        <span style={{ fontVariantNumeric: 'tabular-nums', color: 'var(--text-dim)' }}>
          {vp.width}×{vp.height}
        </span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{
          flexBasis: '30%', flexShrink: 0,
          fontSize: 'var(--fs-xs)', color: 'var(--text-dim)',
          textTransform: 'uppercase', letterSpacing: '0.8px',
        }}>Background</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <UIColorPicker
            color={bgColor || '#FAFAFA'}
            onChange={(c: string) => setBg(c)}
          />
        </div>
      </div>
      {bgColor && (
        <button
          class="ui-btn"
          onClick={resetBg}
          style={{
            alignSelf: 'flex-start',
            height: 22, padding: '0 8px',
            border: '1px solid var(--border)',
            borderRadius: 4,
            background: 'transparent',
            color: 'var(--text-dim)',
            fontFamily: 'var(--font-mono)',
            fontSize: 'var(--fs-xs)',
            textTransform: 'uppercase', letterSpacing: '0.5px',
            cursor: 'pointer',
          }}
        >Reset</button>
      )}
    </div>
  );
}

/** Pick the layer-id set the alignment buttons should act on, based on
 *  the current selection. Returns `null` when there's no meaningful target
 *  (e.g. a segment is selected, where alignment doesn't apply). */
function computeAlignLayerIds(): string[] | null {
  // Bridges aren't spatial — alignment doesn't apply, so the rail stays
  // hidden whenever the user is editing a bridge (regardless of which
  // keyframe / segment of the bridge is the active sub-focus).
  if (selectedBridge.value) return null;

  const effMulti = effectiveMultiLayers.value;
  if (effMulti.size >= 2) return Array.from(effMulti);

  // Single layer with ≥2 of its OWN keyframes selected: still expose the
  // rail — alignCircles routes to the per-keyframe path so distributing
  // a single layer's keyframes works too.
  if (selectedMultiKeyframes.value.size >= 2 && effMulti.size === 1) {
    return Array.from(effMulti);
  }

  const groupId = selectedGroupId.value;
  if (!groupId) return null;

  // Segment selection — KeyframeEditor shows the easing editor instead, so
  // skip the alignment rail too.
  if (selectedSegmentIdx.value !== null) return null;

  const group = project.value.groups.find(g => g.id === groupId);
  if (!group) return null;

  const layerId = selectedLayerId.value;
  if (layerId) {
    const layer = group.circles.find(c => c.id === layerId);
    return layer ? [layer.id] : null;
  }

  // Group focus, no specific circle: align the whole group.
  return group.circles.map(c => c.id);
}
