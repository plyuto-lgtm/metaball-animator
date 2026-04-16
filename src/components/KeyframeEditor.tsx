import { useEffect, useState, useRef, useCallback } from 'preact/hooks';
import { project, selectedGroupId, selectedLayerId, selectedSegmentIdx, currentFrame, setKeyframeAtCurrentFrame, removeGroup, snapToPixel } from '../model/store';
import { EasingPicker } from './EasingPicker';
import { interpolateKeyframes } from '../engine/interpolation';
import { UIInput, UIColorPicker, UIButton, panelStyle, sectionLabel, getDropdownPosition } from './UI';
import { Trash, NavArrowDown } from 'iconoir-react';
import type { EasingConfig, CircleLayer, RelationMode } from '../model/types';

export function KeyframeEditor() {
  const groupId = selectedGroupId.value;
  const layerId = selectedLayerId.value;
  const segIdx = selectedSegmentIdx.value;

  if (!groupId) return null;

  const group = project.value.groups.find(g => g.id === groupId);
  if (!group) return null;

  const layer: CircleLayer | undefined = layerId
    ? (group.circles.find(c => c.id === layerId))
    : undefined;

  // Delete keyframe (layer selected) or group (group selected) with Delete/Backspace key
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Delete' && e.key !== 'Backspace') return;
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;

      if (!layer) {
        e.preventDefault();
        removeGroup(groupId);
        return;
      }

      const frame = currentFrame.value;
      const kf = layer.keyframes.find(k => k.frame === frame);
      if (!kf || layer.keyframes.length <= 1) return;

      e.preventDefault();
      const p = project.value;
      project.value = {
        ...p,
        groups: p.groups.map(g => {
          if (g.id !== groupId) return g;
          const patchLayer = (l: CircleLayer): CircleLayer => {
            if (l.id !== layerId) return l;
            return { ...l, keyframes: l.keyframes.filter(k => k.frame !== frame) };
          };
          return { ...g, circles: g.circles.map(c => patchLayer(c)) };
        }),
      };
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (!layer) {
    return <GroupPropertiesPanel group={group} />;
  }

  if (segIdx !== null && segIdx >= 0 && segIdx < layer.keyframes.length - 1) {
    return <SegmentEditor groupId={groupId} layerId={layerId!} layer={layer} segIdx={segIdx} />;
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
    <div style={panelStyle}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{
          fontSize: 'var(--fs-sm)', color: 'var(--text-dim)',
          textTransform: 'uppercase', letterSpacing: '0.8px',
        }}>
          Group
        </span>
        <UIButton size="sm" variant="danger" icon onClick={() => removeGroup(group.id)} title="Delete group">
          <Trash width={12} height={12} />
        </UIButton>
      </div>

      <div>
        <div style={sectionLabel}>Name</div>
        <UIInput type="text" value={group.name} onChange={updateName} />
      </div>

      <div>
        <div style={sectionLabel}>Fill Color</div>
        <UIColorPicker color={group.color} onChange={updateColor} />
      </div>
    </div>
  );
}

// ─── Segment Easing Editor ───

function SegmentEditor({ groupId, layerId, layer, segIdx }: {
  groupId: string; layerId: string; layer: CircleLayer; segIdx: number;
}) {
  const kfFrom = layer.keyframes[segIdx];
  const kfTo = layer.keyframes[segIdx + 1];
  const duration = kfTo.frame - kfFrom.frame;

  const updateSegmentEasing = (easing: EasingConfig) => {
    const p = project.value;
    project.value = {
      ...p,
      groups: p.groups.map(g => {
        if (g.id !== groupId) return g;
        const patchLayer = (l: CircleLayer): CircleLayer => {
          if (l.id !== layerId) return l;
          return {
            ...l,
            keyframes: l.keyframes.map((k, i) =>
              i === segIdx ? { ...k, easing } : k
            ),
          };
        };
        return { ...g, circles: g.circles.map(c => patchLayer(c)) };
      }),
    };
  };

  return (
    <div style={panelStyle}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ fontSize: 'var(--fs-md)', color: 'var(--text)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
          {layer.name}
        </div>
        <span style={{
          fontSize: 'var(--fs-xs)', color: 'var(--handle)',
          background: 'rgba(78,205,196,0.1)',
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

      <div style={{ borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: '10px' }}>
        <div style={sectionLabel}>Easing</div>
        <EasingPicker
          value={kfFrom.easing}
          onChange={updateSegmentEasing}
        />
      </div>
    </div>
  );
}

// ─── Circle Property Editor ───

function CirclePropertyEditor({ groupId, layerId, layer, group }: {
  groupId: string; layerId: string; layer: CircleLayer; group: import('../model/types').MetaballGroup;
}) {
  const frame = currentFrame.value;
  const kfAtFrame = layer.keyframes.find(k => k.frame === frame);
  const interpolated = interpolateKeyframes(layer.keyframes, frame);
  const isOnKeyframe = !!kfAtFrame;

  const updateProp = (props: Partial<{ x: number; y: number; radius: number }>) => {
    setKeyframeAtCurrentFrame(layer.id, props);
  };

  const deleteKeyframe = () => {
    if (!kfAtFrame || layer.keyframes.length <= 1) return;
    const p = project.value;
    project.value = {
      ...p,
      groups: p.groups.map(g => {
        if (g.id !== groupId) return g;
        const patchLayer = (l: CircleLayer): CircleLayer => {
          if (l.id !== layerId) return l;
          return { ...l, keyframes: l.keyframes.filter(k => k.frame !== frame) };
        };
        return { ...g, circles: g.circles.map(c => patchLayer(c)) };
      }),
    };
  };

  return (
    <div style={panelStyle}>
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
              textTransform: 'uppercase', letterSpacing: '0.5px',
            }}>
              KF {frame}
            </span>
          ) : (
            <span style={{
              fontSize: 'var(--fs-xs)', color: 'var(--text-dim)',
              padding: '1px 5px', borderRadius: '2px',
              border: '1px dashed rgba(255,255,255,0.1)',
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

      <UIInput label="R" value={snapToPixel.value ? Math.round(interpolated.r) : interpolated.r} step={snapToPixel.value ? 1 : 0.1} shiftStep={10} onChange={v => updateProp({ radius: v })} min={5} max={300} inline />

      {/* Relation — show when group has 2+ circles */}
      {group.circles.length >= 2 && (
        <RelationEditor layer={layer} group={group} />
      )}

      {!isOnKeyframe && (
        <div style={{
          fontSize: 'var(--fs-xs)', color: 'var(--text-dim)',
          fontStyle: 'italic', lineHeight: '1.4',
          padding: '6px 0',
          borderTop: '1px solid rgba(255,255,255,0.06)',
        }}>
          Editing will create a keyframe at frame {frame}
        </div>
      )}
    </div>
  );
}

// ─── Relation Editor ───

const RELATION_LABELS: Record<RelationMode, string> = {
  all: 'All to All',
  single: 'Single (1→1)',
  multi: 'Multiple (1→N)',
};

function RelationEditor({ layer, group }: { layer: CircleLayer; group: typeof project.value.groups[0] }) {
  const [modeOpen, setModeOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const rel = layer.relation;
  const otherCircles = group.circles.filter(c => c.id !== layer.id);

  // Close on outside click (deferred to avoid catching the opening click)
  useEffect(() => {
    if (!modeOpen) return;
    let id: number;
    const close = (e: MouseEvent) => {
      if (!dropdownRef.current?.contains(e.target as Node)) setModeOpen(false);
    };
    id = requestAnimationFrame(() => {
      document.addEventListener('mousedown', close);
    });
    return () => { cancelAnimationFrame(id); document.removeEventListener('mousedown', close); };
  }, [modeOpen]);

  // Close on panel drag
  useEffect(() => {
    const close = () => setModeOpen(false);
    window.addEventListener('panel-drag-start', close);
    return () => window.removeEventListener('panel-drag-start', close);
  }, []);

  const updateRelation = (patch: Partial<typeof rel>) => {
    const p = project.value;
    project.value = {
      ...p,
      groups: p.groups.map(g => {
        if (g.id !== group.id) return g;
        return {
          ...g,
          circles: g.circles.map(c => {
            if (c.id !== layer.id) return c;
            return { ...c, relation: { ...c.relation, ...patch } };
          }),
        };
      }),
    };
  };

  const setMode = (mode: RelationMode) => {
    const patch: Partial<typeof rel> = { mode };
    // Reset targets when switching modes
    if (mode === 'all') patch.targets = [];
    else if (mode === 'single') patch.targets = otherCircles.length > 0 ? [otherCircles[0].id] : [];
    else if (mode === 'multi') patch.targets = otherCircles.map(c => c.id);
    updateRelation(patch);
    setModeOpen(false);
  };

  const toggleTarget = (id: string) => {
    const targets = rel.targets.includes(id)
      ? rel.targets.filter(t => t !== id)
      : [...rel.targets, id];
    updateRelation({ targets });
  };

  const setTarget = (id: string) => {
    updateRelation({ targets: [id] });
  };

  return (
    <div style={{ borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: '8px', marginTop: '4px' }}>
      <div style={sectionLabel}>Relation</div>

      {/* Mode dropdown */}
      <div class="dropdown" ref={dropdownRef} style={{ position: 'relative', width: '100%' }}>
        <button
          onClick={(e) => { e.stopPropagation(); setModeOpen(!modeOpen); }}
          style={{
            width: '100%', height: '24px', display: 'flex', alignItems: 'center',
            justifyContent: 'space-between', padding: '0 8px',
            fontSize: 'var(--fs-sm)', color: 'var(--text)',
            background: 'rgba(255,255,255,0.04)', border: '1px solid var(--border)',
            borderRadius: '3px', cursor: 'pointer',
          }}
        >
          <span>{RELATION_LABELS[rel.mode]}</span>
          <NavArrowDown width={12} height={12} style={{ opacity: 0.4 }} />
        </button>
        {modeOpen && (
          <div class="dropdown-menu" style={{ left: 0, right: 0, minWidth: 'auto', ...getDropdownPosition(dropdownRef.current, 120) }}>
            {(['all', 'single', 'multi'] as RelationMode[]).map(mode => (
              <button
                key={mode}
                class={`dropdown-item ${rel.mode === mode ? 'active' : ''}`}
                onClick={(e) => { e.stopPropagation(); setMode(mode); }}
              >
                {RELATION_LABELS[mode]}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Target selection for single/multi */}
      {rel.mode !== 'all' && otherCircles.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', marginTop: '6px' }}>
          {otherCircles.map(c => {
            const isSelected = rel.targets.includes(c.id);
            return (
              <button
                key={c.id}
                onClick={(e) => { e.stopPropagation(); rel.mode === 'single' ? setTarget(c.id) : toggleTarget(c.id); }}
                style={{
                  display: 'flex', alignItems: 'center', gap: '6px',
                  height: '22px', padding: '0 6px',
                  fontSize: 'var(--fs-sm)', color: isSelected ? 'var(--text)' : 'var(--text-dim)',
                  background: isSelected ? 'rgba(255,255,255,0.06)' : 'transparent',
                  border: 'none', borderRadius: '3px', cursor: 'pointer',
                  textAlign: 'left', width: '100%',
                }}
              >
                <span style={{
                  width: '6px', height: '6px', borderRadius: '50%',
                  background: isSelected ? group.color : 'rgba(255,255,255,0.15)',
                  flexShrink: 0,
                }} />
                {c.name}
              </button>
            );
          })}
        </div>
      )}

    </div>
  );
}
