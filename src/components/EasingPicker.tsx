import { useRef, useEffect, useState } from 'preact/hooks';
import type { EasingConfig, EasingType } from '../model/types';
import { evaluateEasing } from '../engine/easing';
import { DEFAULT_SPRING } from '../engine/easing';
import { NavArrowDown } from 'iconoir-react';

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
  { label: 'Custom', type: 'custom', config: { type: 'custom', bezier: [0.42, 0, 0.58, 1] } },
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

  const currentLabel = PRESETS.find(p => p.type === value.type)?.label ?? 'Custom';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      {/* Preset dropdown */}
      <div ref={ref} style={{ position: 'relative' }}>
        <button
          onClick={() => setOpen(!open)}
          style={{
            width: '100%',
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            padding: '4px 8px',
            fontFamily: "'DM Mono', monospace",
            fontSize: 'var(--fs-md)',
            textTransform: 'uppercase',
            letterSpacing: '0.5px',
            color: 'var(--text)',
            background: 'rgba(255,255,255,0.04)',
            border: '1px solid var(--border)',
            borderRadius: '3px',
            cursor: 'pointer',
          }}
        >
          {currentLabel}
          <span style={{ color: 'var(--text-dim)', transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s', display: 'flex' }}>
            <NavArrowDown width={16} height={16} />
          </span>
        </button>
        {open && (
          <div style={{
            position: 'absolute', top: '100%', left: 0, right: 0,
            marginTop: '2px', zIndex: 20,
            background: 'var(--bg-panel)',
            border: '1px solid var(--border)',
            borderRadius: '4px',
            boxShadow: '0 4px 12px rgba(0,0,0,0.4)',
            overflow: 'hidden',
          }}>
            {PRESETS.map(p => (
              <button
                key={p.label}
                style={{
                  display: 'block', width: '100%', textAlign: 'left',
                  padding: '5px 10px',
                  fontSize: 'var(--fs-md)', textTransform: 'uppercase', letterSpacing: '0.5px',
                  color: value.type === p.type ? 'var(--accent)' : 'var(--text)',
                  background: value.type === p.type ? 'var(--accent-dim)' : 'transparent',
                  border: 'none', cursor: 'pointer',
                  fontFamily: "'DM Mono', monospace",
                }}
                onClick={() => {
                  if (p.type === 'custom') {
                    onChange({ type: 'custom', bezier: value.bezier ?? [0.42, 0, 0.58, 1] });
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
        <BezierEditor bezier={value.bezier ?? [0.42, 0, 0.58, 1]} onChange={b => onChange({ type: 'custom', bezier: b })} />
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
    ctx.strokeStyle = 'rgba(255,255,255,0.04)';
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
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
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
    ctx.strokeStyle = '#ff6b35';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Start and end dots
    const startY = pad + plotH - evaluateEasing(config, 0) * plotH;
    const endY = pad + plotH - evaluateEasing(config, 1) * plotH;
    for (const [x, y] of [[pad, startY], [pad + plotW, endY]]) {
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.3)';
      ctx.fill();
    }
  }, [config]);

  return (
    <canvas
      ref={canvasRef}
      style={{
        width: '100%', height: '96px',
        borderRadius: '4px',
        background: 'rgba(255,255,255,0.02)',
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
    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
      {fields.map(f => (
        <div key={f.key} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span style={{ fontSize: 'var(--fs-md)', color: 'var(--text-dim)', width: '32px', textTransform: 'uppercase' }}>
            {f.label}
          </span>
          <input
            type="range"
            min={f.min}
            max={f.max}
            step={f.step}
            value={spring[f.key]}
            style={{ flex: 1, minWidth: 0 }}
            onInput={(e) => {
              onChange({ ...spring, [f.key]: parseFloat((e.target as HTMLInputElement).value) });
            }}
          />
          <span style={{ fontSize: 'var(--fs-md)', color: 'var(--text)', width: '30px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
            {spring[f.key].toFixed(f.step < 1 ? 1 : 0)}
          </span>
        </div>
      ))}
    </div>
  );
}

function BezierEditor({ bezier, onChange }: {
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
    ctx.strokeStyle = 'rgba(255,255,255,0.04)';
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
    ctx.strokeStyle = 'rgba(78,205,196,0.3)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Curve
    ctx.beginPath();
    ctx.moveTo(p0.cx, p0.cy);
    ctx.bezierCurveTo(p1.cx, p1.cy, p2.cx, p2.cy, p3.cx, p3.cy);
    ctx.strokeStyle = '#ff6b35';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Control points
    for (const p of [p1, p2]) {
      ctx.beginPath();
      ctx.arc(p.cx, p.cy, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#4ecdc4';
      ctx.fill();
    }

    // End dots
    for (const p of [p0, p3]) {
      ctx.beginPath();
      ctx.arc(p.cx, p.cy, 3, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.3)';
      ctx.fill();
    }
  }, [bezier]);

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
    fontFamily: "'DM Mono', monospace",
    fontSize: 'var(--fs-md)',
    padding: '3px 4px',
    background: 'rgba(255,255,255,0.04)',
    border: '1px solid var(--border)',
    borderRadius: '3px',
    color: 'var(--text)',
    textAlign: 'center' as const,
    outline: 'none',
    boxSizing: 'border-box' as const,
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
      <canvas
        ref={canvasRef}
        style={{
          width: '100%', height: '96px',
          borderRadius: '4px',
          background: 'rgba(255,255,255,0.02)',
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
