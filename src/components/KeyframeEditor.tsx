import { useEffect, useState, useRef } from 'preact/hooks';
import { project, selectedGroupId, selectedLayerId, selectedSegmentIdx, currentFrame, setKeyframeAtCurrentFrame, removeGroup, removeCircleFromGroup, snapToPixel, relationPreviewCircleId, relationHoveredTargetId, selectedMultiKeyframes, selectedMultiSegments, clearMultiSelection, effectiveMultiLayers, alignCircles, easingEqual, getSelectedSegmentEasings, applyEasingToSelectedSegments, selectedBridge, selectedBridgeSegmentIdx, setBridgeSegmentEasing, getBridgeProgressAtCurrentFrame, setBridgeProgressAtCurrentFrame, type AlignMode } from '../model/store';
import { EasingPicker } from './EasingPicker';
import { sampleCircle } from '../engine/interpolation';
import { UIInput, UIColorPicker, UIButton, UISlider, UIPanel, UIPanelLabel } from './UI';
import { Trash, ArrowRight } from 'iconoir-react';
import { DEFAULT_EASING, type EasingConfig, type CircleLayer, zipChannelsToLegacy, splitLegacyKeyframes } from '../model/types';

export function KeyframeEditor() {
  const groupId = selectedGroupId.value;
  const layerId = selectedLayerId.value;
  const segIdx = selectedSegmentIdx.value;
  const effMulti = effectiveMultiLayers.value;

  const group = groupId ? project.value.groups.find(g => g.id === groupId) : undefined;
  const layer: CircleLayer | undefined = group && layerId
    ? group.circles.find(c => c.id === layerId)
    : undefined;

  // Delete/Backspace behaviour:
  //  - no layer selected  → remove the whole group
  //  - layer + current frame has a removable keyframe → remove the keyframe
  //  - layer otherwise   → remove the circle itself
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Delete' && e.key !== 'Backspace') return;
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;

      // Multi-select delete takes priority: wipe every keyframe in the
      // multi-set (and both endpoints of every multi-selected segment).
      const multiKfs = selectedMultiKeyframes.value;
      const multiSegs = selectedMultiSegments.value;
      if (multiKfs.size > 0 || multiSegs.size > 0) {
        e.preventDefault();
        // Build "which kfIdx to drop" set per layer.
        const drops = new Map<string, Set<number>>();
        const add = (layerId: string, idx: number) => {
          let s = drops.get(layerId);
          if (!s) { s = new Set(); drops.set(layerId, s); }
          s.add(idx);
        };
        for (const key of multiKfs) {
          const [lid, idxStr] = key.split(':');
          add(lid, parseInt(idxStr, 10));
        }
        for (const key of multiSegs) {
          const [lid, idxStr] = key.split(':');
          const segIdx = parseInt(idxStr, 10);
          add(lid, segIdx);
          add(lid, segIdx + 1);
        }

        const p = project.value;
        project.value = {
          ...p,
          groups: p.groups.map(g => ({
            ...g,
            circles: g.circles.map(l => {
              const s = drops.get(l.id);
              if (!s) return l;
              // Always keep at least one keyframe so the layer survives.
              const kept = zipChannelsToLegacy(l).filter((_, i) => !s.has(i));
              if (kept.length === 0) return { ...l, ...splitLegacyKeyframes([zipChannelsToLegacy(l)[0]]) };
              return { ...l, ...splitLegacyKeyframes(kept) };
            }),
          })),
        };
        clearMultiSelection();
        return;
      }

      // Past this point we need an active group + layer. Bail when
      // we're in a state without one (e.g. cross-group multi-select
      // where no `selectedGroupId` is set).
      if (!groupId) return;

      if (!layer) {
        e.preventDefault();
        removeGroup(groupId);
        return;
      }

      const frame = currentFrame.value;
      const kf = zipChannelsToLegacy(layer).find(k => k.frame === frame);
      const canRemoveKeyframe = kf && zipChannelsToLegacy(layer).length > 1;

      e.preventDefault();
      if (canRemoveKeyframe) {
        const p = project.value;
        project.value = {
          ...p,
          groups: p.groups.map(g => {
            if (g.id !== groupId) return g;
            const patchLayer = (l: CircleLayer): CircleLayer => {
              if (l.id !== layerId) return l;
              return { ...l, ...splitLegacyKeyframes(zipChannelsToLegacy(l).filter(k => k.frame !== frame)) };
            };
            return { ...g, circles: g.circles.map(c => patchLayer(c)) };
          }),
        };
        return;
      }

      // Fall-through: delete the circle layer itself.
      removeCircleFromGroup(groupId, layer.id);
      selectedLayerId.value = null;
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // Multi-selection: the alignment card (rendered by RightSidebar) is the
  // only action that applies across a heterogeneous set, so we suppress
  // the per-item inspector entirely. Keeping the keyboard handler mounted
  // above this return preserves Backspace/Delete behaviour.
  if (effMulti.size >= 2) return null;

  // Multi-segment selection (without a multi-layer promotion — i.e. the
  // shift-click flow that picks segments only) gets its own panel rendered
  // by RightSidebar. Suppress the single-segment inspector in that case so
  // we don't show two competing easing controls.
  if (selectedMultiSegments.value.size >= 2) return null;

  if (!groupId || !group) return null;

  if (!layer) {
    return <GroupPropertiesPanel group={group} />;
  }

  if (segIdx !== null) {
    const arr = segIdx.channel === 'size' ? layer.sizeKeyframes : layer.posKeyframes;
    if (segIdx.idx >= 0 && segIdx.idx < arr.length - 1) {
      return <SegmentEditor groupId={groupId} layerId={layerId!} layer={layer} seg={segIdx} />;
    }
  }
  return <CirclePropertyEditor groupId={groupId} layerId={layerId!} layer={layer} group={group} />;
}

// ─── Group Properties Panel ───

function GroupPropertiesPanel({ group }: { group: import('../model/types').MetaballGroup }) {
  const updateColor = (newColor: string) => {
    const p = project.value;
    project.value = {
      ...p,
      groups: p.groups.map(g =>
        g.id === group.id ? { ...g, color: newColor } : g
      ),
    };
  };

  const updateConnectionProgress = (v: number) => {
    const p = project.value;
    project.value = {
      ...p,
      groups: p.groups.map(g =>
        g.id === group.id ? { ...g, connectionProgress: v } : g
      ),
    };
  };

  const updateName = (newName: string) => {
    const p = project.value;
    project.value = {
      ...p,
      groups: p.groups.map(g =>
        g.id === group.id ? { ...g, name: newName } : g
      ),
    };
  };

  return (
    <UIPanel>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{
          fontSize: 'var(--fs-sm)', color: 'var(--text-dim)',
          textTransform: 'uppercase', letterSpacing: '0.8px',
        }}>
          Group
        </span>
        <UIButton size="sm" variant="ghost" icon onClick={() => removeGroup(group.id)} title="Delete group">
          <Trash width={12} height={12} strokeWidth={2.2} />
        </UIButton>
      </div>

      <div>
        <UIPanelLabel>Name</UIPanelLabel>
        <UIInput type="text" value={group.name} onChange={updateName} />
      </div>

      <div>
        <UIPanelLabel>Fill Color</UIPanelLabel>
        <UIColorPicker color={group.color} onChange={updateColor} />
      </div>

      <div>
        <UISlider
          label="Connection"
          value={group.connectionProgress ?? 1}
          min={0} max={1} step={0.01}
          onChange={updateConnectionProgress}
          fmt={v => `${Math.round(v * 100)}%`}
          hint="Fades bridges between circles. 0 = bare circles, 100% = full connection."
        />
      </div>

      {/* Alignment lives in its own floating card above this panel —
          rendered by RightSidebar from `AlignmentButtons` directly. */}
    </UIPanel>
  );
}

// ─── Segment Easing Editor ───

function SegmentEditor({ groupId, layerId, layer, seg }: {
  groupId: string; layerId: string; layer: CircleLayer;
  seg: { idx: number; channel: 'pos' | 'size' };
}) {
  const arr = seg.channel === 'size' ? layer.sizeKeyframes : layer.posKeyframes;
  const kfFrom = arr[seg.idx];
  const kfTo = arr[seg.idx + 1];
  const duration = kfTo.frame - kfFrom.frame;

  const updateSegmentEasing = (easing: EasingConfig) => {
    const p = project.value;
    project.value = {
      ...p,
      groups: p.groups.map(g => {
        if (g.id !== groupId) return g;
        const patchLayer = (l: CircleLayer): CircleLayer => {
          if (l.id !== layerId) return l;
          if (seg.channel === 'size') {
            return {
              ...l,
              sizeKeyframes: l.sizeKeyframes.map((k, i) => i === seg.idx ? { ...k, easing } : k),
            };
          }
          return {
            ...l,
            posKeyframes: l.posKeyframes.map((k, i) => i === seg.idx ? { ...k, easing } : k),
          };
        };
        return { ...g, circles: g.circles.map(c => patchLayer(c)) };
      }),
    };
  };

  return (
    <UIPanel>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ fontSize: 'var(--fs-md)', color: 'var(--text)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
          {layer.name}
        </div>
        <span style={{
          fontSize: 'var(--fs-xs)', color: 'var(--text-dim)',
          background: 'var(--fg-a-06)',
          padding: '1px 5px', borderRadius: '2px',
          textTransform: 'uppercase', letterSpacing: '0.5px',
        }}>
          Segment
        </span>
      </div>

      <div style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-dim)', display: 'flex', gap: '12px' }}>
        <span>Frame {kfFrom.frame} → {kfTo.frame}</span>
        <span>{duration} frames</span>
      </div>

      <div style={{ borderTop: '1px solid var(--border)', paddingTop: '10px' }}>
        <UIPanelLabel>Easing</UIPanelLabel>
        <EasingPicker
          value={kfFrom.easing}
          onChange={updateSegmentEasing}
        />
      </div>
    </UIPanel>
  );
}

// ─── Circle Property Editor ───

function CirclePropertyEditor({ groupId, layerId, layer, group }: {
  groupId: string; layerId: string; layer: CircleLayer; group: import('../model/types').MetaballGroup;
}) {
  const frame = currentFrame.value;
  const kfAtFrame = zipChannelsToLegacy(layer).find(k => k.frame === frame);
  const interpolated = sampleCircle(layer, frame);
  const isOnKeyframe = !!kfAtFrame;

  const updateProp = (props: Partial<{ x: number; y: number; radius: number }>) => {
    setKeyframeAtCurrentFrame(layer.id, props);
  };

  const deleteKeyframe = () => {
    if (!kfAtFrame || zipChannelsToLegacy(layer).length <= 1) return;
    const p = project.value;
    project.value = {
      ...p,
      groups: p.groups.map(g => {
        if (g.id !== groupId) return g;
        const patchLayer = (l: CircleLayer): CircleLayer => {
          if (l.id !== layerId) return l;
          return { ...l, ...splitLegacyKeyframes(zipChannelsToLegacy(l).filter(k => k.frame !== frame)) };
        };
        return { ...g, circles: g.circles.map(c => patchLayer(c)) };
      }),
    };
  };

  return (
    <UIPanel>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ fontSize: 'var(--fs-md)', color: 'var(--text)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
          {layer.name}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          {isOnKeyframe ? (
            <span style={{
              fontSize: 'var(--fs-xs)', color: 'var(--accent)',
              background: 'var(--accent-dim)',
              padding: '1px 5px', borderRadius: '2px',
              border: '1px solid transparent',
              textTransform: 'uppercase', letterSpacing: '0.5px',
            }}>
              KF {frame}
            </span>
          ) : (
            <span style={{
              fontSize: 'var(--fs-xs)', color: 'var(--text-dim)',
              padding: '1px 5px', borderRadius: '2px',
              border: '1px dashed var(--border-strong)',
              textTransform: 'uppercase', letterSpacing: '0.5px',
            }}>
              F {frame}
            </span>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', gap: '8px' }}>
        <UIInput label="X" value={snapToPixel.value ? Math.round(interpolated.x) : interpolated.x} step={snapToPixel.value ? 1 : 0.1} shiftStep={10} onChange={v => updateProp({ x: v })} inline />
        <UIInput label="Y" value={snapToPixel.value ? Math.round(interpolated.y) : interpolated.y} step={snapToPixel.value ? 1 : 0.1} shiftStep={10} onChange={v => updateProp({ y: v })} inline />
      </div>

      {/* Diameter input — the user-facing value is 2× the internal
          radius (which still drives the metaball math). Keeps storage
          stable while letting the UI speak in diameter, matching how
          design tools express "circle size". */}
      <UIInput label="⌀" value={snapToPixel.value ? Math.round(interpolated.r * 2) : interpolated.r * 2} step={snapToPixel.value ? 1 : 0.1} shiftStep={10} onChange={v => updateProp({ radius: v / 2 })} min={10} max={600} inline />

      {/* Alignment + Relation editor both live in their own floating
          cards above/around this panel — rendered by RightSidebar from
          `AlignmentButtons` and `RelationEditor` directly. */}
    </UIPanel>
  );
}

// ─── Alignment Buttons ───

/** Six alignment actions + two distribute actions laid out in two rows of
 *  four. The button row is disabled for distribute unless there are 3+
 *  targets. The header label flips between "Align to canvas" (1 target)
 *  and "Align" (2+ targets) so the current mode reads at a glance.
 *
 *  Exported so `RightSidebar` can render it as its own floating panel
 *  above the item-settings panel — moving the alignment controls out of
 *  the scroll stack inside the main inspector. */
export function AlignmentButtons({ layerIds }: { layerIds: string[] }) {
  if (layerIds.length === 0) return null;
  const isSingle = layerIds.length === 1;
  const canDistribute = layerIds.length >= 3;

  const Btn = ({ mode, title, disabled }: { mode: AlignMode; title: string; disabled?: boolean }) => (
    <button
      onClick={() => { if (!disabled) alignCircles(layerIds, mode); }}
      disabled={disabled}
      title={title}
      style={alignBtnStyle(disabled)}
      onMouseEnter={(e) => { if (!disabled) (e.currentTarget as HTMLElement).style.background = 'var(--fg-a-06)'; }}
      onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.background = 'transparent'; }}
    >
      <AlignIcon mode={mode} />
    </button>
  );

  // Bare section (no border-top / margin-top). RightSidebar wraps this
  // in a `.floating-panel` that supplies the chrome; stacking extra
  // separators on top of the panel border looked redundant.
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
        <UIPanelLabel>{isSingle ? 'Align to canvas' : `Align (${layerIds.length})`}</UIPanelLabel>
      </div>
      {/* Single row, borderless ghost icons — matches the transport-button
          visual weight so the panel doesn't look like a separate form. */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: '2px' }}>
        <Btn mode="left" title="Align left" />
        <Btn mode="center-h" title="Align center" />
        <Btn mode="right" title="Align right" />
        <Btn mode="distribute-h" title="Distribute horizontal" disabled={!canDistribute} />
        <Btn mode="top" title="Align top" />
        <Btn mode="center-v" title="Align middle" />
        <Btn mode="bottom" title="Align bottom" />
        <Btn mode="distribute-v" title="Distribute vertical" disabled={!canDistribute} />
      </div>
    </div>
  );
}

function alignBtnStyle(disabled?: boolean): Record<string, string> {
  // Ghost / borderless — same visual weight as the transport play/step
  // buttons. Hover feedback comes from the background tint alone so the
  // eight icons read as a single horizontal rail of actions rather than
  // eight separate form controls.
  return {
    height: '24px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    color: disabled ? 'var(--text-dim)' : 'var(--text)',
    background: 'transparent',
    border: 'none',
    borderRadius: '3px',
    padding: '0',
    cursor: disabled ? 'default' : 'pointer',
    opacity: disabled ? '0.35' : '1',
    transition: 'background var(--dur-press) var(--ease-out), color var(--dur-press) var(--ease-out)',
  };
}

/** Inline SVG alignment icons. Each 16×16 viewport shows a reference edge
 *  (line) and two stylised bars/boxes snapping to it, matching the action
 *  the button will perform. Distribute icons show three evenly-spaced bars
 *  along the axis. Stays theme-agnostic via `currentColor`. */
function AlignIcon({ mode }: { mode: AlignMode }) {
  const common = { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'currentColor' };
  const stroke = { stroke: 'currentColor', strokeWidth: 1.25, strokeLinecap: 'round' as const };
  switch (mode) {
    case 'left':
      return (
        <svg {...common}>
          <line x1="2" y1="1.5" x2="2" y2="14.5" {...stroke} />
          <rect x="3" y="3.5" width="8" height="3" rx="0.5" />
          <rect x="3" y="9.5" width="11" height="3" rx="0.5" />
        </svg>
      );
    case 'right':
      return (
        <svg {...common}>
          <line x1="14" y1="1.5" x2="14" y2="14.5" {...stroke} />
          <rect x="5" y="3.5" width="8" height="3" rx="0.5" />
          <rect x="2" y="9.5" width="11" height="3" rx="0.5" />
        </svg>
      );
    case 'center-h':
      return (
        <svg {...common}>
          <line x1="8" y1="1.5" x2="8" y2="14.5" {...stroke} />
          <rect x="4" y="3.5" width="8" height="3" rx="0.5" />
          <rect x="2.5" y="9.5" width="11" height="3" rx="0.5" />
        </svg>
      );
    case 'top':
      return (
        <svg {...common}>
          <line x1="1.5" y1="2" x2="14.5" y2="2" {...stroke} />
          <rect x="3.5" y="3" width="3" height="8" rx="0.5" />
          <rect x="9.5" y="3" width="3" height="11" rx="0.5" />
        </svg>
      );
    case 'bottom':
      return (
        <svg {...common}>
          <line x1="1.5" y1="14" x2="14.5" y2="14" {...stroke} />
          <rect x="3.5" y="5" width="3" height="8" rx="0.5" />
          <rect x="9.5" y="2" width="3" height="11" rx="0.5" />
        </svg>
      );
    case 'center-v':
      return (
        <svg {...common}>
          <line x1="1.5" y1="8" x2="14.5" y2="8" {...stroke} />
          <rect x="3.5" y="4" width="3" height="8" rx="0.5" />
          <rect x="9.5" y="2.5" width="3" height="11" rx="0.5" />
        </svg>
      );
    case 'distribute-h':
      return (
        <svg {...common}>
          <rect x="1" y="4" width="3" height="8" rx="0.5" />
          <rect x="6.5" y="4" width="3" height="8" rx="0.5" />
          <rect x="12" y="4" width="3" height="8" rx="0.5" />
        </svg>
      );
    case 'distribute-v':
      return (
        <svg {...common}>
          <rect x="4" y="1" width="8" height="3" rx="0.5" />
          <rect x="4" y="6.5" width="8" height="3" rx="0.5" />
          <rect x="4" y="12" width="8" height="3" rx="0.5" />
        </svg>
      );
  }
}

// ─── Relation Editor (simple toggles) ───

/** Per-circle "Connects to" list. Lives in its own floating card on the
 *  RightSidebar stack so it doesn't have to share scroll real estate
 *  with the X/Y/R inputs. Borderless — the card chrome is supplied by
 *  the host `.floating-panel` wrapper. */
export function RelationEditor({ layer, group }: { layer: CircleLayer; group: typeof project.value.groups[0] }) {
  const rel = layer.relation;
  const otherCircles = group.circles.filter(c => c.id !== layer.id);

  const toggleTarget = (targetId: string) => {
    const adding = !rel.targets.includes(targetId);
    const p = project.value;
    project.value = {
      ...p,
      groups: p.groups.map(g => {
        if (g.id !== group.id) return g;
        return {
          ...g,
          circles: g.circles.map(c => {
            if (c.id === layer.id) {
              // Toggle target on this circle
              const targets = adding
                ? [...c.relation.targets, targetId]
                : c.relation.targets.filter(t => t !== targetId);
              return { ...c, relation: { ...c.relation, targets } };
            }
            if (c.id === targetId) {
              // Mirror: toggle this circle on the target
              const targets = adding
                ? [...c.relation.targets, layer.id]
                : c.relation.targets.filter(t => t !== layer.id);
              return { ...c, relation: { ...c.relation, targets } };
            }
            return c;
          }),
        };
      }),
    };
  };

  // Bulk connect / disconnect this layer against every other circle in
  // the group. Mirrors on both sides so the graph stays symmetric.
  const setAllTargets = (connect: boolean) => {
    const p = project.value;
    const otherIds = otherCircles.map(c => c.id);
    project.value = {
      ...p,
      groups: p.groups.map(g => {
        if (g.id !== group.id) return g;
        return {
          ...g,
          circles: g.circles.map(c => {
            if (c.id === layer.id) {
              return {
                ...c,
                relation: { ...c.relation, targets: connect ? [...otherIds] : [] },
              };
            }
            const had = c.relation.targets.includes(layer.id);
            if (connect && !had) {
              return { ...c, relation: { ...c.relation, targets: [...c.relation.targets, layer.id] } };
            }
            if (!connect && had) {
              return {
                ...c,
                relation: { ...c.relation, targets: c.relation.targets.filter(t => t !== layer.id) },
              };
            }
            return c;
          }),
        };
      }),
    };
  };

  const allConnected = otherCircles.length > 0 && otherCircles.every(c => rel.targets.includes(c.id));
  const noneConnected = rel.targets.length === 0;

  // The relations card caps at 40% of the AVAILABLE canvas-area
  // height (i.e. the stack's containing block), not 40% of the stack's
  // own content — otherwise a small stack pins this panel to a tiny
  // value even when there's plenty of room. We measure the stack's
  // parent and write the cap onto the panel inline. Width also bumps
  // to 320px when the inner list is overflowing so cramped lists get
  // breathing room.
  const listRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const panel = el.closest('.floating-panel--relations') as HTMLElement | null;
    if (!panel) return;
    const stack = panel.parentElement as HTMLElement | null;
    const container = stack?.parentElement as HTMLElement | null;
    const update = () => {
      if (container) {
        const cap = Math.max(120, Math.round(container.clientHeight * 0.4));
        panel.style.maxHeight = `${cap}px`;
      }
      const overflow = el.scrollHeight > el.clientHeight + 1;
      panel.classList.toggle('is-overflow', overflow);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    if (container) ro.observe(container);
    return () => { ro.disconnect(); panel.classList.remove('is-overflow'); panel.style.maxHeight = ''; };
  }, [otherCircles.length]);

  return (
    <div
      onMouseEnter={() => { relationPreviewCircleId.value = layer.id; }}
      onMouseLeave={() => { relationPreviewCircleId.value = null; relationHoveredTargetId.value = null; }}
      style={{ display: 'flex', flexDirection: 'column', minHeight: 0, height: '100%' }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px', flexShrink: 0 }}>
        <UIPanelLabel>Connects to</UIPanelLabel>
        <div style={{ display: 'flex', gap: '4px' }}>
          <button
            onClick={(e) => { e.stopPropagation(); setAllTargets(true); }}
            disabled={allConnected}
            style={miniBtnStyle(allConnected)}
            title="Connect all"
          >
            All
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); setAllTargets(false); }}
            disabled={noneConnected}
            style={miniBtnStyle(noneConnected)}
            title="Disconnect all"
          >
            None
          </button>
        </div>
      </div>
      <div ref={listRef} style={{ display: 'flex', flexDirection: 'column', gap: '2px', flex: 1, minHeight: 0, overflowY: 'auto' }}>
        {otherCircles.map(c => {
          const isConnected = rel.targets.includes(c.id);
          return (
            <RelationRow
              key={c.id}
              name={c.name}
              connected={isConnected}
              groupColor={group.color}
              onClick={() => toggleTarget(c.id)}
              onHoverIn={() => { relationHoveredTargetId.value = c.id; }}
              onHoverOut={() => { relationHoveredTargetId.value = null; }}
            />
          );
        })}
      </div>
    </div>
  );
}

/** A single row in the "Connects to" list. Uses filled/hollow bullet, a
 *  colored leading edge, and weight change so connectedness reads clearly
 *  on both dark and light themes (no rgba-over-white invisibility). */
function RelationRow({ name, connected, groupColor, onClick, onHoverIn, onHoverOut }: {
  name: string;
  connected: boolean;
  groupColor: string;
  onClick: () => void;
  onHoverIn: () => void;
  onHoverOut: () => void;
}) {
  const [hover, setHover] = useState(false);

  return (
    <button
      onClick={(e) => { e.stopPropagation(); onClick(); }}
      onMouseEnter={() => { setHover(true); onHoverIn(); }}
      onMouseLeave={() => { setHover(false); onHoverOut(); }}
      style={{
        display: 'flex', alignItems: 'center', gap: '8px',
        height: '24px', padding: '0 6px 0 0',
        // Keep the 24px row height even when the list overflows its
        // capped container — without this, the default flex-shrink:1
        // squeezes rows into a vertical mush instead of scrolling.
        flexShrink: 0,
        fontSize: 'var(--fs-sm)',
        color: connected ? 'var(--accent)' : 'var(--text-dim)',
        fontWeight: connected ? 500 : 400,
        background: hover ? 'var(--fg-a-06)' : connected ? 'var(--fg-a-02)' : 'transparent',
        border: 'none', borderRadius: '3px', cursor: 'pointer',
        textAlign: 'left', width: '100%',
        position: 'relative',
        transition: 'background var(--dur-press) var(--ease-out), color var(--dur-press) var(--ease-out)',
      }}
    >
      {/* Bullet: filled accent when connected, hollow ring when not */}
      <span
        aria-hidden
        style={{
          width: '8px', height: '8px', borderRadius: '50%',
          background: connected ? 'var(--accent)' : 'transparent',
          boxShadow: connected ? 'none' : 'inset 0 0 0 1.5px var(--fg-a-25)',
          flexShrink: 0,
          marginLeft: '8px',
        }}
      />
      <span style={{ flex: 1 }}>{name}</span>
      {/* Status pill */}
      <span style={{
        fontSize: 'var(--fs-xs)',
        color: connected ? 'var(--accent)' : 'var(--text-dim)',
        textTransform: 'uppercase', letterSpacing: '0.5px',
        opacity: connected ? 1 : 0.7,
      }}>
        {connected ? 'ON' : 'OFF'}
      </span>
    </button>
  );
}

// ─── Mini button style for the Select/Deselect all controls ───
function miniBtnStyle(disabled: boolean): Record<string, string> {
  return {
    height: '18px',
    padding: '0 6px',
    fontSize: 'var(--fs-sm)',
    color: disabled ? 'var(--text-dim)' : 'var(--text)',
    background: 'transparent',
    border: '1px solid var(--border-strong)',
    borderRadius: '3px',
    cursor: disabled ? 'default' : 'pointer',
    opacity: disabled ? '0.4' : '1',
    lineHeight: '1',
  };
}

// ─── Multi-Segment Easing Editor ───

/** Inspector shown when 2+ timeline segments are multi-selected (shift-click
 *  on segments, or box-select capturing several). Mirrors `SegmentEditor`'s
 *  layout but applies edits across the whole set in one snapshot. */
export function MultiSegmentEditor() {
  const segs = selectedMultiSegments.value;
  if (segs.size < 2) return null;

  const easings = getSelectedSegmentEasings();
  if (easings.length === 0) return null;

  const allSame = easings.every(e => easingEqual(e, easings[0]));

  const onChange = (next: EasingConfig) => applyEasingToSelectedSegments(next);

  return (
    <UIPanel>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ fontSize: 'var(--fs-md)', color: 'var(--text)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
          Segments
        </div>
        <span style={{
          fontSize: 'var(--fs-xs)', color: 'var(--text-dim)',
          background: 'var(--fg-a-06)',
          padding: '1px 5px', borderRadius: '2px',
          textTransform: 'uppercase', letterSpacing: '0.5px',
        }}>
          {segs.size} selected
        </span>
      </div>

      <div style={{ borderTop: '1px solid var(--border)', paddingTop: '10px' }}>
        <UIPanelLabel>Easing</UIPanelLabel>
        {allSame ? (
          <EasingPicker value={easings[0]} onChange={onChange} />
        ) : (
          <MixedEasingPlaceholder onApply={() => onChange(DEFAULT_EASING)} />
        )}
      </div>
    </UIPanel>
  );
}

/** Empty-state shown when the multi-selected segments don't share a
 *  single easing. The dropdown reads "Mixed" and the would-be preview
 *  area carries an explicit "Apply to all" affordance — picking through
 *  the dropdown directly would feel like an accidental override. */
function MixedEasingPlaceholder({ onApply }: { onApply: () => void }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <div
        style={{
          height: '28px',
          padding: '0 10px',
          display: 'flex',
          alignItems: 'center',
          color: 'var(--text-dim)',
          background: 'var(--fg-a-02)',
          border: '1px solid var(--border)',
          borderRadius: '4px',
          fontSize: 'var(--fs-md)',
          fontStyle: 'italic',
        }}
        title="Selected segments use different easings"
      >
        Mixed
      </div>
      <div
        style={{
          height: '96px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '8px',
          color: 'var(--text-dim)',
          background: 'var(--fg-a-02)',
          border: '1px dashed var(--border)',
          borderRadius: '4px',
        }}
      >
        <button
          onClick={onApply}
          style={{
            height: '24px',
            padding: '0 12px',
            background: 'var(--accent)',
            color: 'var(--text-on-accent)',
            border: 0,
            borderRadius: 'var(--radius-sm)',
            fontSize: 'var(--fs-sm)',
            fontWeight: 600,
            cursor: 'pointer',
            letterSpacing: '0.3px',
          }}
        >
          Apply to all
        </button>
      </div>
    </div>
  );
}

// ─── Bridge editor (per-pair connection progress) ───

/** Inspector card for an active bridge selection. Shows "A ↔ B" + a 0–1
 *  progress slider with quick None / Full buttons. Edits create/update a
 *  bridge keyframe at the current frame so changes are animatable. */
export function BridgeEditor() {
  const sel = selectedBridge.value;
  if (!sel) return null;
  const group = project.value.groups.find(g => g.id === sel.groupId);
  if (!group) return null;
  const [idA, idB] = sel.pairKey.split('__');
  const a = group.circles.find(c => c.id === idA);
  const b = group.circles.find(c => c.id === idB);
  if (!a || !b) return null;

  const value = getBridgeProgressAtCurrentFrame(group, sel.pairKey);
  const set = (v: number) => setBridgeProgressAtCurrentFrame(group.id, sel.pairKey, v);

  // Bridge segment selection → expose its easing curve in the same picker
  // used by layer segments. Easing lives on the segment's start keyframe
  // (matches the layer convention).
  const segIdx = selectedBridgeSegmentIdx.value;
  const bridgeKfs = group.bridges?.[sel.pairKey] ?? [];
  const segStartKf = segIdx !== null ? bridgeKfs[segIdx] : null;
  const segEnding = segIdx !== null ? bridgeKfs[segIdx + 1] : null;
  const segEasing: EasingConfig = segStartKf?.easing ?? DEFAULT_EASING;

  return (
    <UIPanel>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{
          fontSize: 'var(--fs-sm)', color: 'var(--text-dim)',
          textTransform: 'uppercase', letterSpacing: '0.8px',
        }}>
          Bridge
        </span>
        <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-dim)' }}>
          F {currentFrame.value}
        </span>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 'var(--fs-md)', color: 'var(--text)' }}>
        <span>{a.name}</span>
        <ArrowRight width={11} height={11} strokeWidth={2.5} style={{ opacity: 0.6 }} />
        <span>{b.name}</span>
      </div>

      <UISlider
        label="Progress"
        value={value}
        min={0} max={1} step={0.01}
        onChange={set}
        fmt={v => `${Math.round(v * 100)}%`}
        hint="0 = no bridge, 100% = full connection. Edits create/update a keyframe at the current frame."
      />

      <div style={{ display: 'inline-flex', gap: 6, alignSelf: 'flex-start' }}>
        <UIButton size="sm" variant="default" onClick={() => set(0)} active={value <= 0.001}>None</UIButton>
        <UIButton size="sm" variant="default" onClick={() => set(1)} active={value >= 0.999}>Full</UIButton>
      </div>

      {segStartKf && segEnding && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span style={{
            fontSize: 'var(--fs-sm)', color: 'var(--text-dim)',
            textTransform: 'uppercase', letterSpacing: '0.8px',
          }}>
            Transition · F{segStartKf.frame} → F{segEnding.frame}
          </span>
          <EasingPicker
            value={segEasing}
            onChange={(e) => setBridgeSegmentEasing(group.id, sel.pairKey, segIdx!, e)}
          />
        </div>
      )}
    </UIPanel>
  );
}
