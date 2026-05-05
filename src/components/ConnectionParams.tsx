import { useEffect, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { NavArrowDown } from 'iconoir-react';
import { project } from '../model/store';
import { UISlider } from './UI';
import { BezierEditor } from './EasingPicker';
import { DEFAULT_CONNECTION } from '../model/types';
import type { ConnectionParams as ConnParams, EasingConfig } from '../model/types';

function CollapsibleGroup({ title, children, defaultOpen = true }: {
  title: string;
  children: ComponentChildren;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  // The grid `0fr → 1fr` collapse animation needs `overflow: hidden` on
  // the inner so content clips during the transition. But once fully open
  // we want `overflow: visible` so absolutely-positioned children (the
  // easing-curve popover) can escape the group's bounds. Toggle after the
  // 200ms transition completes.
  const [overflowOpen, setOverflowOpen] = useState(defaultOpen);
  useEffect(() => {
    if (!open) { setOverflowOpen(false); return; }
    const id = window.setTimeout(() => setOverflowOpen(true), 220);
    return () => window.clearTimeout(id);
  }, [open]);
  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      <button
        onClick={() => setOpen(o => !o)}
        className="settings-group-header"
        style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          width: '100%', height: '20px', padding: '0 2px',
          background: 'transparent', border: 'none', cursor: 'pointer',
          color: 'var(--text-bright)',
          fontSize: 'var(--fs-sm)', fontWeight: 500,
          textTransform: 'uppercase', letterSpacing: '0.5px',
        }}
      >
        <span>{title}</span>
        <NavArrowDown
          width={12} height={12}
          style={{ transform: open ? 'rotate(0deg)' : 'rotate(-90deg)', transition: 'transform 180ms var(--ease-out)' }}
        />
      </button>
      <div className="settings-collapse" data-open={open}>
        <div className="settings-collapse-inner" data-overflow-open={overflowOpen}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', paddingTop: '6px' }}>
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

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

  const updateEasing = (key: 'breakEasing' | 'mergeSibClampEasing') => (easing: EasingConfig) => {
    const p = project.value;
    project.value = {
      ...p,
      groups: p.groups.map(g => ({
        ...g,
        connection: { ...g.connection, [key]: easing },
      })),
    };
  };
  const updateBreakEasing = updateEasing('breakEasing');
  const updateSibClampEasing = updateEasing('mergeSibClampEasing');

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
      (c.proximityCurve ?? 1) !== d.proximityCurve ||
      (c.mergeScale ?? 1) !== d.mergeScale ||
      (c.mergeGap ?? 0) !== d.mergeGap ||
      (c.mergeSibClamp ?? 0.5) !== d.mergeSibClamp ||
      (c.holeFillThreshold ?? 0.85) !== d.holeFillThreshold ||
      c.breakZoneFactor !== d.breakZoneFactor ||
      c.breakReach !== d.breakReach
    ) return false;
    const eqBezier = (a: EasingConfig | undefined, b: EasingConfig | undefined) => {
      const ab = a?.bezier ?? [];
      const bb = b?.bezier ?? [];
      return ab.length === bb.length && ab.every((v, i) => v === bb[i]);
    };
    return eqBezier(c.breakEasing, d.breakEasing) && eqBezier(c.mergeSibClampEasing, d.mergeSibClampEasing);
  })();

  const divider = <div style={{ height: '1px', background: 'var(--border)', margin: '4px 0' }} />;

  return (
    <div style={{ padding: '10px 12px 12px', display: 'flex', flexDirection: 'column', gap: '6px', width: '260px' }}>
      <CollapsibleGroup title="Bridge Shape">
        <UISlider label="Spread" value={conn.vFactor} min={0} max={1} step={0.01}
          onChange={v => update('vFactor', v)} fmt={v => v.toFixed(2)} defaultValue={DEFAULT_CONNECTION.vFactor}
          hint="How far the bridge tangents rotate around each circle. 0 = tangents meet at the closest point (skinny bridge), 1 = tangents spread to the circle's sides (wide bridge)." />
        <UISlider label="Thickness" value={conn.lineThickRatio} min={0} max={3} step={0.01}
          onChange={v => update('lineThickRatio', v)} fmt={v => v.toFixed(2)} defaultValue={DEFAULT_CONNECTION.lineThickRatio}
          hint="Multiplier on effective spread as circles move further apart. Higher = the bridge stays thick at a distance instead of narrowing." />
        <UISlider label="Neighbor Weight" value={conn.proximityWeight ?? 0.7} min={0} max={1} step={0.01}
          onChange={v => update('proximityWeight', v)} fmt={v => v.toFixed(2)} defaultValue={DEFAULT_CONNECTION.proximityWeight}
          hint="How strongly bridge spread tracks how close two neighbouring circles are. 0 = constant spread regardless of distance; 1 = bridge fully collapses as circles separate. 0.7 is the historic baseline." />
        <UISlider label="Neighbor Curve" value={conn.proximityCurve ?? 1} min={0.25} max={4} step={0.05}
          onChange={v => update('proximityCurve', v)} fmt={v => v.toFixed(2)} defaultValue={DEFAULT_CONNECTION.proximityCurve}
          hint="Shapes how the bridge responds to neighbour distance. 1 = linear (default). >1 collapses bridges late and sharply (full width holds, then drops off). <1 keeps bridges near full width and only thins near max reach. Pairs with Neighbor Weight." />
      </CollapsibleGroup>

      {divider}

      <CollapsibleGroup title="Junctions">
        <UISlider label="Merge Scale" value={conn.mergeScale ?? 1} min={0} max={4} step={0.05}
          onChange={v => update('mergeScale', v)} fmt={v => v.toFixed(2)} defaultValue={DEFAULT_CONNECTION.mergeScale}
          hint="Exponent applied to handle length ratio when two neighbouring tangents merge. 1 = linear (physically consistent), >1 amplifies (handles shrink/stretch faster than the chord changes), 0 disables handle scaling." />
        <UISlider label="Merge Gap" value={conn.mergeGap ?? 0} min={0} max={1.5} step={0.01}
          onChange={v => update('mergeGap', v)} fmt={v => v.toFixed(2)} defaultValue={DEFAULT_CONNECTION.mergeGap}
          hint="Extra angular tolerance (radians) for triggering a tangent merge. 0 merges only when tangents geometrically overlap; higher values also merge when the uncovered arc is smaller than this, closing thin-bridge cracks." />
        <UISlider label="Sib Clamp" value={conn.mergeSibClamp ?? 0.5} min={0.1} max={1} step={0.01}
          onChange={v => update('mergeSibClamp', v)} fmt={v => v.toFixed(2)} defaultValue={DEFAULT_CONNECTION.mergeSibClamp}
          easing={{
            bezier: conn.mergeSibClampEasing?.bezier ?? DEFAULT_CONNECTION.mergeSibClampEasing.bezier ?? [0.4, 0, 0.6, 1],
            defaultBezier: DEFAULT_CONNECTION.mergeSibClampEasing.bezier ?? [0.4, 0, 0.6, 1],
            onChange: b => updateSibClampEasing({ type: 'custom', bezier: b }),
            renderEditor: (b, oc) => <BezierEditor bezier={b} onChange={oc} />,
          }}
          hint="During a merge, limits the near handle length to this fraction of the distance to its sibling tangent on the same circle, preventing a bridge from self-intersecting. 1 = no clamp, 0.5 = balanced default. Click the curve icon to shape how abruptly the clamp engages." />
        <UISlider label="Hole Fill" value={conn.holeFillThreshold ?? 0.85} min={0} max={3} step={0.05}
          onChange={v => update('holeFillThreshold', v)} fmt={v => v.toFixed(2)} defaultValue={DEFAULT_CONNECTION.holeFillThreshold}
          hint="Closes the enclosed triangular hole between three mutually-connected circles. Fills only when the triangle centroid lies within this fraction of each circle's radius outside its edge. 0 disables; higher allows larger holes." />
      </CollapsibleGroup>

      {divider}

      <CollapsibleGroup title="Break">
        <UISlider label="Zone" value={conn.breakZoneFactor} min={0.2} max={3} step={0.05}
          onChange={v => update('breakZoneFactor', v)} fmt={v => v.toFixed(2)} defaultValue={DEFAULT_CONNECTION.breakZoneFactor}
          easing={{
            bezier: conn.breakEasing.bezier ?? DEFAULT_CONNECTION.breakEasing.bezier ?? [0.05, 0.5, 0, 1],
            defaultBezier: DEFAULT_CONNECTION.breakEasing.bezier ?? [0.05, 0.5, 0, 1],
            onChange: b => updateBreakEasing({ type: 'custom', bezier: b }),
            renderEditor: (b, oc) => <BezierEditor bezier={b} onChange={oc} />,
          }}
          hint="Distance (as multiple of combined radii) beyond the bridge's max distance at which conical stubs fade out. Larger = stubs persist further as circles separate. Click the curve icon to shape the fade." />
        <UISlider label="Reach" value={conn.breakReach} min={0.1} max={1.5} step={0.05}
          onChange={v => update('breakReach', v)} fmt={v => v.toFixed(2)} defaultValue={DEFAULT_CONNECTION.breakReach}
          hint="How far the cone tips extend into the gap between circles. 1 reaches the midpoint; lower = shorter cones; higher = cones overshoot the midpoint." />
      </CollapsibleGroup>

      {/* Reset — full-width ghost button. Spacing alone separates it from
          the last group; no hairline divider so the bottom of the dropdown
          stays clean. */}
      <button
        onClick={resetToDefault}
        disabled={isAtDefaults}
        style={{
          height: '26px',
          marginTop: '8px',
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
