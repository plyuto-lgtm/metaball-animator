import { useEffect } from 'preact/hooks';
import { project, selectedGroupId, selectedLayerId, selectedSegmentIdx, currentFrame, setKeyframeAtCurrentFrame, removeGroup } from '../model/store';
import { EasingPicker } from './EasingPicker';
import { interpolateKeyframes } from '../engine/interpolation';
import { UIInput, UIColorPicker, panelStyle, sectionLabel } from './UI';
import type { EasingConfig, CircleLayer } from '../model/types';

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
  return <CirclePropertyEditor groupId={groupId} layerId={layerId!} layer={layer} />;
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
          fontSize: '8px', color: 'var(--text-dim)',
          background: 'rgba(255,255,255,0.04)',
          padding: '1px 5px', borderRadius: '2px',
          textTransform: 'uppercase', letterSpacing: '0.5px',
        }}>
          Group
        </span>
        <button
          onClick={() => removeGroup(group.id)}
          style={{
            fontSize: '8px', color: '#e05555',
            padding: '1px 6px', border: '1px solid rgba(224,85,85,0.3)',
            borderRadius: '2px', textTransform: 'uppercase', letterSpacing: '0.3px',
          }}
        >
          Delete
        </button>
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
        <div style={{ fontSize: '10px', color: 'var(--text)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
          {layer.name}
        </div>
        <span style={{
          fontSize: '8px', color: 'var(--handle)',
          background: 'rgba(78,205,196,0.1)',
          padding: '1px 5px', borderRadius: '2px',
          textTransform: 'uppercase', letterSpacing: '0.5px',
        }}>
          Segment
        </span>
      </div>

      <div style={{ fontSize: '9px', color: 'var(--text-dim)', display: 'flex', gap: '12px' }}>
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

function CirclePropertyEditor({ groupId, layerId, layer }: {
  groupId: string; layerId: string; layer: CircleLayer;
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
        <div style={{ fontSize: '10px', color: 'var(--text)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
          {layer.name}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          {isOnKeyframe && layer.keyframes.length > 1 && (
            <button
              onClick={deleteKeyframe}
              style={{
                fontSize: '8px', color: '#e05555',
                padding: '1px 6px', border: '1px solid rgba(224,85,85,0.3)',
                borderRadius: '2px', textTransform: 'uppercase', letterSpacing: '0.3px',
              }}
            >
              Del
            </button>
          )}
          {isOnKeyframe ? (
            <span style={{
              fontSize: '8px', color: 'var(--accent)',
              background: 'var(--accent-dim)',
              padding: '1px 5px', borderRadius: '2px',
              textTransform: 'uppercase', letterSpacing: '0.5px',
            }}>
              KF {frame}
            </span>
          ) : (
            <span style={{
              fontSize: '8px', color: 'var(--text-dim)',
              padding: '1px 5px', borderRadius: '2px',
              border: '1px dashed rgba(255,255,255,0.1)',
              textTransform: 'uppercase', letterSpacing: '0.5px',
            }}>
              F {frame}
            </span>
          )}
        </div>
      </div>

      <div>
        <div style={sectionLabel}>Position</div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <UIInput label="X" value={interpolated.x} step={1} shiftStep={10} onChange={v => updateProp({ x: v })} />
          <UIInput label="Y" value={interpolated.y} step={1} shiftStep={10} onChange={v => updateProp({ y: v })} />
        </div>
      </div>

      <div>
        <div style={sectionLabel}>Radius</div>
        <UIInput value={interpolated.r} step={1} shiftStep={10} onChange={v => updateProp({ radius: v })} min={5} max={300} />
      </div>

      {!isOnKeyframe && (
        <div style={{
          fontSize: '8px', color: 'var(--text-dim)',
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
