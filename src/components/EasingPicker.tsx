import { useRef, useEffect, useState } from 'preact/hooks';
import type { EasingConfig, EasingType } from '../model/types';
import { evaluateEasing } from '../engine/easing';
import { DEFAULT_SPRING } from '../engine/easing';
import { NavArrowDown } from 'iconoir-react';
import { UIButton, UISlider, getDropdownPosition } from './UI';
import { resolvedTheme } from '../model/theme';

/** Foreground-alpha helper — flips polarity per theme so the grid, axes,
 *  and endpoint dots stay visible on both light and dark backgrounds. */
function fg(a: number): string {
  return resolvedTheme.value === 'light'
    ? `rgba(0,0,0,${a})`
    : `rgba(255,255,255,${a})`;
}

/** Bezier control-handle colours. Unified across every easing editor
 *  (settings dropdown + keyframe picker) to "black" in light mode (and
 *  the equivalent high-contrast near-white in dark) so handles read
 *  identically in every place they appear. */
function handleColor(): string {
  return resolvedTheme.value === 'light' ? '#141416' : '#e8e4de';
}
function handleColorA(a: number): string {
  return resolvedTheme.value === 'light'
    ? `rgba(20,20,22,${a})`
    : `rgba(232,228,222,${a})`;
}

/** Resolve `--accent` from CSS at draw time. Canvas 2D's `strokeStyle`
 *  doesn't accept `var(...)`, so we read the computed value off the
 *  document root. Cheap (one DOM read per redraw) and tracks any future
 *  `--accent` customization without recompiling the canvas code. */
function accentColor(): string {
  return getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#ff6b35';
}

interface Props {
  value: EasingConfig;
  onChange: (config: EasingConfig) => void;
}

const PRESETS: { label: string; type: EasingType; config: EasingConfig }[] = [
  { label: 'Linear', type: 'linear', config: { type: 'linear' } },
  { label: 'Ease In', type: 'ease-in', config: { type: 'ease-in' } },
  { label: 'Ease Out', type: 'ease-out', config: { type: 'ease-out' } },
  { label: 'Ease In-Out', type: 'ease-in-out', config: { type: 'ease-in-out' } },
  { label: 'Spring', type: 'spring', config: { type: 'spring', spring: { ...DEFAULT_SPRING } } },
  { label: 'Custom', type: 'custom', config: { type: 'custom', bezier: [0.6, 0, 0.4, 1] } },
];

export function EasingPicker({ value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Close dropdown on outside click
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  // Close on panel drag
  useEffect(() => {
    const close = () => setOpen(false);
    window.addEventListener('panel-drag-start', close);
    return () => window.removeEventListener('panel-drag-start', close);
  }, []);

  const currentLabel = PRESETS.find(p => p.type === value.type)?.label ?? 'Custom';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      {/* Preset dropdown */}
      <div class="dropdown" ref={ref} style={{ width: '100%' }}>
        <UIButton
          onClick={() => setOpen(!open)}
          style={{ width: '100%', justifyContent: 'space-between' }}
        >
          {currentLabel}
          <span style={{ color: 'var(--text-dim)', transform: open ? 'rotate(180deg)' : 'none', transition: 'transform var(--dur-fast) var(--ease-out)', display: 'flex' }}>
            <NavArrowDown width={16} height={16} />
          </span>
        </UIButton>
        {open && (
          <div class="dropdown-menu" style={{ left: 0, right: 0, minWidth: 0, ...getDropdownPosition(ref.current, 200) }}>
            {PRESETS.map(p => (
              <button
                key={p.label}
                class={`dropdown-item ${value.type === p.type ? 'active' : ''}`}
                onClick={() => {
                  if (p.type === 'custom') {
                    onChange({ type: 'custom', bezier: value.bezier ?? [0.6, 0, 0.4, 1] });
                  } else {
                    onChange(p.config);
                  }
                  setOpen(false);
                }}
              >
                {p.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Custom: show interactive bezier editor (which includes the curve) */}
      {value.type === 'custom' ? (
        <BezierEditor bezier={value.bezier ?? [0.6, 0, 0.4, 1]} onChange={b => onChange({ type: 'custom', bezier: b })} />
      ) : (
        <>
          <EasingPreview config={value} />
          {value.type === 'spring' && value.spring && (
            <SpringEditor spring={value.spring} onChange={s => onChange({ type: 'spring', spring: s })} />
          )}
        </>
      )}
    </div>
  );
}

function EasingPreview({ config }: { config: EasingConfig }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const w = rect.width, h = rect.height;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const pad = 10;
    const plotW = w - pad * 2;
    const plotH = h - pad * 2;

    ctx.clearRect(0, 0, w, h);

    // Grid lines
    ctx.strokeStyle = fg(0.06);
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const x = pad + (plotW * i / 4);
      ctx.beginPath(); ctx.moveTo(x, pad); ctx.lineTo(x, pad + plotH); ctx.stroke();
      const y = pad + (plotH * i / 4);
      ctx.beginPath(); ctx.moveTo(pad, y); ctx.lineTo(pad + plotW, y); ctx.stroke();
    }

    // Diagonal reference line (linear)
    ctx.beginPath();
    ctx.moveTo(pad, pad + plotH);
    ctx.lineTo(pad + plotW, pad);
    ctx.strokeStyle = fg(0.10);
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Easing curve
    ctx.beginPath();
    const steps = 100;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const v = evaluateEasing(config, t);
      const x = pad + t * plotW;
      const y = pad + plotH - v * plotH;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = accentColor();
    ctx.lineWidth = 2;
    ctx.stroke();

    // Start and end dots
    const startY = pad + plotH - evaluateEasing(config, 0) * plotH;
    const endY = pad + plotH - evaluateEasing(config, 1) * plotH;
    for (const [x, y] of [[pad, startY], [pad + plotW, endY]]) {
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fillStyle = fg(0.35);
      ctx.fill();
    }
  }, [config, resolvedTheme.value]);

  return (
    <canvas
      ref={canvasRef}
      style={{
        width: '100%', height: '96px',
        borderRadius: '4px',
        background: 'var(--fg-a-02)',
        border: '1px solid var(--border)',
        display: 'block',
        boxSizing: 'border-box',
      }}
    />
  );
}

function SpringEditor({ spring, onChange }: {
  spring: { stiffness: number; damping: number; mass: number; velocity: number };
  onChange: (s: typeof spring) => void;
}) {
  const fields: { key: keyof typeof spring; label: string; min: number; max: number; step: number }[] = [
    { key: 'stiffness', label: 'Stiff', min: 10, max: 500, step: 5 },
    { key: 'damping', label: 'Damp', min: 1, max: 50, step: 0.5 },
    { key: 'mass', label: 'Mass', min: 0.1, max: 5, step: 0.1 },
    { key: 'velocity', label: 'Vel', min: -20, max: 20, step: 0.5 },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0' }}>
      {fields.map(f => (
        <UISlider
          key={f.key}
          label={f.label}
          value={spring[f.key]}
          min={f.min}
          max={f.max}
          step={f.step}
          onChange={v => onChange({ ...spring, [f.key]: v })}
          fmt={v => v.toFixed(f.step < 1 ? 1 : 0)}
        />
      ))}
    </div>
  );
}

export function BezierEditor({ bezier, onChange }: {
  bezier: [number, number, number, number];
  onChange: (b: [number, number, number, number]) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [dragging, setDragging] = useState<0 | 1 | null>(null);

  const PAD = 10;

  const getSize = () => {
    const canvas = canvasRef.current;
    if (!canvas) return { w: 160, h: 100 };
    const rect = canvas.getBoundingClientRect();
    return { w: rect.width, h: rect.height };
  };

  const toCanvas = (x: number, y: number) => {
    const { w, h } = getSize();
    return {
      cx: PAD + x * (w - PAD * 2),
      cy: PAD + (1 - y) * (h - PAD * 2),
    };
  };

  const fromCanvas = (cx: number, cy: number) => {
    const { w, h } = getSize();
    return {
      x: Math.max(0, Math.min(1, (cx - PAD) / (w - PAD * 2))),
      y: Math.max(0, Math.min(1, 1 - (cy - PAD) / (h - PAD * 2))),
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

    // Grid
    ctx.strokeStyle = fg(0.06);
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const x = PAD + ((W - PAD * 2) * i / 4);
      ctx.beginPath(); ctx.moveTo(x, PAD); ctx.lineTo(x, PAD + H - PAD * 2); ctx.stroke();
      const y = PAD + ((H - PAD * 2) * i / 4);
      ctx.beginPath(); ctx.moveTo(PAD, y); ctx.lineTo(PAD + W - PAD * 2, y); ctx.stroke();
    }

    const p0 = toCanvas(0, 0);
    const p1 = toCanvas(bezier[0], bezier[1]);
    const p2 = toCanvas(bezier[2], bezier[3]);
    const p3 = toCanvas(1, 1);

    // Control lines
    ctx.beginPath();
    ctx.moveTo(p0.cx, p0.cy); ctx.lineTo(p1.cx, p1.cy);
    ctx.moveTo(p3.cx, p3.cy); ctx.lineTo(p2.cx, p2.cy);
    ctx.strokeStyle = handleColorA(resolvedTheme.value === 'light' ? 0.25 : 0.35);
    ctx.lineWidth = 1;
    ctx.stroke();

    // Curve
    ctx.beginPath();
    ctx.moveTo(p0.cx, p0.cy);
    ctx.bezierCurveTo(p1.cx, p1.cy, p2.cx, p2.cy, p3.cx, p3.cy);
    ctx.strokeStyle = accentColor();
    ctx.lineWidth = 2;
    ctx.stroke();

    // Control points
    for (const p of [p1, p2]) {
      ctx.beginPath();
      ctx.arc(p.cx, p.cy, 5, 0, Math.PI * 2);
      ctx.fillStyle = handleColor();
      ctx.fill();
    }

    // End dots
    for (const p of [p0, p3]) {
      ctx.beginPath();
      ctx.arc(p.cx, p.cy, 3, 0, Math.PI * 2);
      ctx.fillStyle = fg(0.35);
      ctx.fill();
    }
  }, [bezier, resolvedTheme.value]);

  const onPointerDown = (e: PointerEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const mx = e.clientX - rect.left, my = e.clientY - rect.top;
    const p1 = toCanvas(bezier[0], bezier[1]);
    const p2 = toCanvas(bezier[2], bezier[3]);
    if (Math.hypot(mx - p1.cx, my - p1.cy) < 14) setDragging(0);
    else if (Math.hypot(mx - p2.cx, my - p2.cy) < 14) setDragging(1);
    canvasRef.current!.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: PointerEvent) => {
    if (dragging === null) return;
    const rect = canvasRef.current!.getBoundingClientRect();
    const { x, y } = fromCanvas(e.clientX - rect.left, e.clientY - rect.top);
    const newBez: [number, number, number, number] = [...bezier];
    newBez[dragging * 2] = Math.round(x * 100) / 100;
    newBez[dragging * 2 + 1] = Math.round(y * 100) / 100;
    onChange(newBez);
  };

  const onPointerUp = () => setDragging(null);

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
    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
      <canvas
        ref={canvasRef}
        style={{
          width: '100%', height: '96px',
          borderRadius: '4px',
          background: 'var(--fg-a-02)',
          border: '1px solid var(--border)',
          cursor: 'pointer',
          display: 'block',
          boxSizing: 'border-box',
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
      />
      <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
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
