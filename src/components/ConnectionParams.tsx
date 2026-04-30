import { project } from '../model/store';
import { UISlider, sectionLabel } from './UI';
import { BezierEditor } from './EasingPicker';
import { DEFAULT_CONNECTION } from '../model/types';
import type { ConnectionParams as ConnParams, EasingConfig } from '../model/types';

/** Dropdown content for connection settings — used inside Toolbar dropdown */
export function ConnectionDropdownContent() {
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

  // Wholesale revert to ship defaults — wipes every slider + the break
  // easing curve at once. Applied to every group (the dropdown edits
  // the global geometry, not a per-group override).
  const resetToDefault = () => {
    const p = project.value;
    project.value = {
      ...p,
      groups: p.groups.map(g => ({ ...g, connection: { ...DEFAULT_CONNECTION } })),
    };
  };

  // Cheap shallow check so the button can disable when there's nothing
  // to reset. Compares only the keys the dropdown actually edits.
  const isAtDefaults = (() => {
    const c = conn;
    const d = DEFAULT_CONNECTION;
    if (
      c.vFactor !== d.vFactor ||
      c.lineThickRatio !== d.lineThickRatio ||
      (c.proximityWeight ?? 0.7) !== d.proximityWeight ||
      (c.mergeScale ?? 1) !== d.mergeScale ||
      (c.mergeGap ?? 0) !== d.mergeGap ||
      (c.mergeSibClamp ?? 0.5) !== d.mergeSibClamp ||
      (c.holeFillThreshold ?? 0.85) !== d.holeFillThreshold ||
      c.breakZoneFactor !== d.breakZoneFactor ||
      c.breakReach !== d.breakReach
    ) return false;
    const cb = c.breakEasing.bezier ?? [];
    const db = d.breakEasing.bezier ?? [];
    return cb.length === db.length && cb.every((v, i) => v === db[i]);
  })();

  return (
    <div style={{ padding: '10px 12px 12px', display: 'flex', flexDirection: 'column', gap: '8px', width: '260px' }}>
      <UISlider label="Spread" value={conn.vFactor} min={0} max={1} step={0.01}
        onChange={v => update('vFactor', v)} fmt={v => v.toFixed(2)}
        hint="How far the bridge tangents rotate around each circle. 0 = tangents meet at the closest point (skinny bridge), 1 = tangents spread to the circle's sides (wide bridge)." />
      <UISlider label="Thickness" value={conn.lineThickRatio} min={0} max={3} step={0.01}
        onChange={v => update('lineThickRatio', v)} fmt={v => v.toFixed(2)}
        hint="Multiplier on effective spread as circles move further apart. Higher = the bridge stays thick at a distance instead of narrowing." />
      <UISlider label="Neighbor Weight" value={conn.proximityWeight ?? 0.7} min={0} max={1} step={0.01}
        onChange={v => update('proximityWeight', v)} fmt={v => v.toFixed(2)}
        hint="How strongly bridge spread tracks how close two neighbouring circles are. 0 = constant spread regardless of distance; 1 = bridge fully collapses as circles separate. 0.7 is the historic baseline." />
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

      {/* Break controls — always visible. Previously behind a collapsible
          "Break" header, but inside the toolbar dropdown where vertical
          space is cheap, always-on reads cleaner than a header + chevron. */}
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

      {/* Reset — full-width ghost button, separated by a hairline so it
          reads as a meta-action distinct from the slider stack above. */}
      <div style={{ height: '1px', background: 'var(--border)', marginTop: '6px' }} />
      <button
        onClick={resetToDefault}
        disabled={isAtDefaults}
        style={{
          height: '26px',
          padding: '0 10px',
          fontSize: 'var(--fs-sm)',
          color: isAtDefaults ? 'var(--text-dim)' : 'var(--text)',
          background: 'transparent',
          border: '1px solid var(--border)',
          borderRadius: '4px',
          cursor: isAtDefaults ? 'default' : 'pointer',
          opacity: isAtDefaults ? 0.5 : 1,
          textTransform: 'uppercase',
          letterSpacing: '0.5px',
          transition: 'background 0.12s, border-color 0.12s',
        }}
        onMouseEnter={(e) => {
          if (isAtDefaults) return;
          (e.currentTarget as HTMLElement).style.background = 'var(--fg-a-06)';
        }}
        onMouseLeave={(e) => {
          (e.currentTarget as HTMLElement).style.background = 'transparent';
        }}
      >
        Reset to default
      </button>
    </div>
  );
}
