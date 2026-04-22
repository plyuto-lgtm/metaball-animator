import { useState } from 'preact/hooks';
import { project } from '../model/store';
import { UISlider, sectionLabel } from './UI';
import { BezierEditor } from './EasingPicker';
import { NavArrowDown } from 'iconoir-react';
import type { ConnectionParams as ConnParams, EasingConfig } from '../model/types';

/** Dropdown content for connection settings — used inside Toolbar dropdown */
export function ConnectionDropdownContent() {
  const [breakOpen, setBreakOpen] = useState(false);
  const [breakHover, setBreakHover] = useState(false);

  const groups = project.value.groups;
  if (groups.length === 0) return null;

  const conn = groups[0].connection;

  const update = (key: keyof ConnParams, value: any) => {
    const p = project.value;
    project.value = {
      ...p,
      groups: p.groups.map(g => ({
        ...g,
        connection: { ...g.connection, [key]: value },
      })),
    };
  };

  const updateBreakEasing = (easing: EasingConfig) => {
    const p = project.value;
    project.value = {
      ...p,
      groups: p.groups.map(g => ({
        ...g,
        connection: { ...g.connection, breakEasing: easing },
      })),
    };
  };

  return (
    <div style={{ padding: '10px 12px 0', display: 'flex', flexDirection: 'column', gap: '8px', width: '260px' }}>
      <UISlider label="Spread" value={conn.vFactor} min={0} max={1} step={0.01}
        onChange={v => update('vFactor', v)} fmt={v => v.toFixed(2)}
        hint="How far the bridge tangents rotate around each circle. 0 = tangents meet at the closest point (skinny bridge), 1 = tangents spread to the circle's sides (wide bridge)." />
      <UISlider label="Thickness" value={conn.lineThickRatio} min={0} max={3} step={0.01}
        onChange={v => update('lineThickRatio', v)} fmt={v => v.toFixed(2)}
        hint="Multiplier on effective spread as circles move further apart. Higher = the bridge stays thick at a distance instead of narrowing." />
      <UISlider label="Merge Scale" value={conn.mergeScale ?? 1} min={0} max={4} step={0.05}
        onChange={v => update('mergeScale', v)} fmt={v => v.toFixed(2)}
        hint="Exponent applied to handle length ratio when two neighbouring tangents merge. 1 = linear (physically consistent), >1 amplifies (handles shrink/stretch faster than the chord changes), 0 disables handle scaling." />
      <UISlider label="Merge Gap" value={conn.mergeGap ?? 0} min={0} max={1.5} step={0.01}
        onChange={v => update('mergeGap', v)} fmt={v => v.toFixed(2)}
        hint="Extra angular tolerance (radians) for triggering a tangent merge. 0 merges only when tangents geometrically overlap; higher values also merge when the uncovered arc is smaller than this, closing thin-bridge cracks." />
      <UISlider label="Sib Clamp" value={conn.mergeSibClamp ?? 0.5} min={0.1} max={1} step={0.01}
        onChange={v => update('mergeSibClamp', v)} fmt={v => v.toFixed(2)}
        hint="During a merge, limits the near handle length to this fraction of the distance to its sibling tangent on the same circle, preventing a bridge from self-intersecting. 1 = no clamp, 0.5 = balanced default." />
      <UISlider label="Hole Fill" value={conn.holeFillThreshold ?? 0.85} min={0} max={3} step={0.05}
        onChange={v => update('holeFillThreshold', v)} fmt={v => v.toFixed(2)}
        hint="Closes the enclosed triangular hole between three mutually-connected circles. Fills only when the triangle centroid lies within this fraction of each circle's radius outside its edge. 0 disables; higher allows larger holes." />

      {/* Break section — collapsible */}
      <div>
        <div style={{ height: '1px', background: 'var(--border)', margin: '4px -12px 0' }} />
        <button
          type="button"
          onClick={() => setBreakOpen(!breakOpen)}
          onMouseEnter={() => setBreakHover(true)}
          onMouseLeave={() => setBreakHover(false)}
          aria-expanded={breakOpen}
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            width: 'calc(100% + 24px)', marginLeft: '-12px', marginRight: '-12px',
            cursor: 'pointer',
            padding: breakOpen ? '8px 12px 10px' : '8px 12px 6px',
            background: breakHover ? 'var(--fg-a-04)' : 'transparent',
            border: 'none', borderRadius: 0,
            color: 'inherit',
            textAlign: 'left',
            transition: 'background 0.12s',
          }}
        >
          <span style={{
            fontSize: 'var(--fs-md)',
            color: breakOpen || breakHover ? 'var(--text-bright)' : 'var(--text)',
            textTransform: 'uppercase', letterSpacing: '0.5px',
            transition: 'color 0.12s',
          }}>
            Break
          </span>
          <span style={{
            color: breakOpen || breakHover ? 'var(--text)' : 'var(--text-dim)',
            transform: breakOpen ? 'rotate(0)' : 'rotate(-90deg)',
            transition: 'transform 0.15s, color 0.12s',
            display: 'flex',
          }}>
            <NavArrowDown width={14} height={14} />
          </span>
        </button>
        {breakOpen && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', paddingBottom: '4px' }}>
            <UISlider label="Zone" value={conn.breakZoneFactor} min={0.2} max={3} step={0.05}
              onChange={v => update('breakZoneFactor', v)} fmt={v => v.toFixed(2)}
              hint="Distance (as multiple of combined radii) beyond the bridge's max distance at which conical stubs fade out. Larger = stubs persist further as circles separate." />
            <UISlider label="Reach" value={conn.breakReach} min={0.1} max={1.5} step={0.05}
              onChange={v => update('breakReach', v)} fmt={v => v.toFixed(2)}
              hint="How far the cone tips extend into the gap between circles. 1 reaches the midpoint; lower = shorter cones; higher = cones overshoot the midpoint." />

            <div style={{ marginTop: '4px' }}>
              <div style={{ ...sectionLabel, marginBottom: '4px' }}>
                Easing
              </div>
              <BezierEditor
                bezier={conn.breakEasing.bezier ?? [0, 0, 0.58, 1]}
                onChange={b => updateBreakEasing({ type: 'custom', bezier: b })}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
