import { useRef, useEffect, useState } from 'preact/hooks';
import { project } from '../model/store';
import { resolvedTheme } from '../model/theme';
import { UISlider, sectionLabel } from './UI';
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
              <BreakBezierEditor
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

function BreakBezierEditor({ bezier, onChange }: {
  bezier: [number, number, number, number];
  onChange: (b: [number, number, number, number]) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [dragging, setDragging] = useState<0 | 1 | null>(null);
  const [hoverHandle, setHoverHandle] = useState<0 | 1 | null>(null);
  // Read the theme inside render so the effect re-fires when it flips
  const light = resolvedTheme.value === 'light';

  const PAD = 8;

  const getSize = () => {
    const canvas = canvasRef.current;
    if (!canvas) return { w: 190, h: 110 };
    const rect = canvas.getBoundingClientRect();
    return { w: rect.width, h: rect.height };
  };

  const toCanvas = (x: number, y: number, w: number, h: number) => ({
    cx: PAD + x * (w - PAD * 2),
    cy: PAD + (1 - y) * (h - PAD * 2),
  });

  const fromDisplay = (dx: number, dy: number) => {
    const { w, h } = getSize();
    return {
      x: Math.max(0, Math.min(1, (dx - PAD) / (w - PAD * 2))),
      y: Math.max(0, Math.min(1, 1 - (dy - PAD) / (h - PAD * 2))),
    };
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const W = rect.width, H = rect.height;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    ctx.strokeStyle = light ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.04)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const x = PAD + ((W - PAD * 2) * i / 4);
      ctx.beginPath(); ctx.moveTo(x, PAD); ctx.lineTo(x, PAD + H - PAD * 2); ctx.stroke();
      const y = PAD + ((H - PAD * 2) * i / 4);
      ctx.beginPath(); ctx.moveTo(PAD, y); ctx.lineTo(PAD + W - PAD * 2, y); ctx.stroke();
    }

    const p0 = toCanvas(0, 0, W, H);
    const p1 = toCanvas(bezier[0], bezier[1], W, H);
    const p2 = toCanvas(bezier[2], bezier[3], W, H);
    const p3 = toCanvas(1, 1, W, H);

    // Handle-lead lines (teal): stronger when that handle is being interacted with
    const baseHandleStroke = light ? 'rgba(19,159,151,0.45)' : 'rgba(78,205,196,0.3)';
    const activeHandleStroke = light ? 'rgba(19,159,151,0.9)' : 'rgba(78,205,196,0.75)';
    const drawLead = (from: { cx: number; cy: number }, to: { cx: number; cy: number }, active: boolean) => {
      ctx.beginPath();
      ctx.moveTo(from.cx, from.cy);
      ctx.lineTo(to.cx, to.cy);
      ctx.strokeStyle = active ? activeHandleStroke : baseHandleStroke;
      ctx.lineWidth = active ? 1.5 : 1;
      ctx.stroke();
    };
    const active0 = dragging === 0 || hoverHandle === 0;
    const active1 = dragging === 1 || hoverHandle === 1;
    drawLead(p0, p1, active0);
    drawLead(p3, p2, active1);

    // The curve itself — always the accent orange
    ctx.beginPath();
    ctx.moveTo(p0.cx, p0.cy);
    ctx.bezierCurveTo(p1.cx, p1.cy, p2.cx, p2.cy, p3.cx, p3.cy);
    ctx.strokeStyle = '#ff6b35';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Endpoint pips (static anchors)
    for (const p of [p0, p3]) {
      ctx.beginPath();
      ctx.arc(p.cx, p.cy, 3, 0, Math.PI * 2);
      ctx.fillStyle = light ? 'rgba(0,0,0,0.35)' : 'rgba(255,255,255,0.45)';
      ctx.fill();
    }

    // Draggable handles: grow + ring on hover, glow when actively dragging
    const handleFill = light ? '#0e8077' : '#4ecdc4';
    const handleOutline = light ? 'rgba(255,255,255,0.9)' : 'rgba(0,0,0,0.35)';
    const handles: Array<{ p: { cx: number; cy: number }; active: boolean; dragging: boolean }> = [
      { p: p1, active: active0, dragging: dragging === 0 },
      { p: p2, active: active1, dragging: dragging === 1 },
    ];
    for (const { p, active, dragging: isDragging } of handles) {
      const r = isDragging ? 7 : active ? 6 : 5;

      if (active) {
        // Halo ring for hover / drag
        ctx.beginPath();
        ctx.arc(p.cx, p.cy, r + 4, 0, Math.PI * 2);
        ctx.fillStyle = light ? 'rgba(19,159,151,0.18)' : 'rgba(78,205,196,0.22)';
        ctx.fill();
      }

      ctx.beginPath();
      ctx.arc(p.cx, p.cy, r, 0, Math.PI * 2);
      ctx.fillStyle = handleFill;
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = handleOutline;
      ctx.stroke();
    }
  }, [bezier, dragging, hoverHandle, light]);

  /** Return the handle index (0 or 1) if the pointer is close enough to one, else null. */
  const hitTestHandle = (mx: number, my: number): 0 | 1 | null => {
    const { w, h } = getSize();
    const p1 = toCanvas(bezier[0], bezier[1], w, h);
    const p2 = toCanvas(bezier[2], bezier[3], w, h);
    const d1 = Math.hypot(mx - p1.cx, my - p1.cy);
    const d2 = Math.hypot(mx - p2.cx, my - p2.cy);
    // Pick whichever is in-range AND closer
    const THRESH = 14;
    if (d1 < THRESH && d1 <= d2) return 0;
    if (d2 < THRESH) return 1;
    return null;
  };

  const onPointerDown = (e: PointerEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const hit = hitTestHandle(e.clientX - rect.left, e.clientY - rect.top);
    if (hit === null) return;
    setDragging(hit);
    canvasRef.current!.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: PointerEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const mx = e.clientX - rect.left, my = e.clientY - rect.top;

    // While dragging, update handle position
    if (dragging !== null) {
      const { x, y } = fromDisplay(mx, my);
      const newBez: [number, number, number, number] = [...bezier];
      newBez[dragging * 2] = Math.round(x * 100) / 100;
      newBez[dragging * 2 + 1] = Math.round(y * 100) / 100;
      onChange(newBez);
      return;
    }

    // Otherwise, track hover for cursor + styling
    const hit = hitTestHandle(mx, my);
    if (hit !== hoverHandle) setHoverHandle(hit);
  };

  const onPointerUp = () => setDragging(null);
  const onPointerLeave = () => { if (dragging === null) setHoverHandle(null); };

  const cursor = dragging !== null ? 'grabbing' : hoverHandle !== null ? 'grab' : 'default';

  const updateVal = (idx: number, val: number) => {
    const clamped = Math.max(0, Math.min(1, isNaN(val) ? 0 : val));
    const newBez: [number, number, number, number] = [...bezier];
    newBez[idx] = Math.round(clamped * 100) / 100;
    onChange(newBez);
  };

  const inputStyle = {
    flex: 1,
    minWidth: 0,
    height: '20px',
    fontSize: 'var(--fs-sm)',
    padding: '0 4px',
    textAlign: 'center' as const,
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
      <canvas
        ref={canvasRef}
        style={{
          borderRadius: '3px',
          background: 'var(--fg-a-02)',
          border: `1px solid ${dragging !== null ? 'var(--accent)' : hoverHandle !== null ? 'var(--border-strong)' : 'var(--border)'}`,
          cursor,
          display: 'block',
          boxSizing: 'border-box',
          transition: 'border-color 0.12s',
          touchAction: 'none',
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={onPointerLeave}
      />
      <div style={{ display: 'flex', gap: '4px', alignItems: 'center', padding: '4px 0' }}>
        <input type="number" step={0.01} min={0} max={1} value={bezier[0]} style={inputStyle}
          onChange={e => updateVal(0, parseFloat((e.target as HTMLInputElement).value))} />
        <input type="number" step={0.01} min={0} max={1} value={bezier[1]} style={inputStyle}
          onChange={e => updateVal(1, parseFloat((e.target as HTMLInputElement).value))} />
        <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-dim)' }}>·</span>
        <input type="number" step={0.01} min={0} max={1} value={bezier[2]} style={inputStyle}
          onChange={e => updateVal(2, parseFloat((e.target as HTMLInputElement).value))} />
        <input type="number" step={0.01} min={0} max={1} value={bezier[3]} style={inputStyle}
          onChange={e => updateVal(3, parseFloat((e.target as HTMLInputElement).value))} />
      </div>
    </div>
  );
}
