import { useRef, useEffect, useState } from 'preact/hooks';
import type { EasingConfig, EasingType } from '../model/types';
import { evaluateEasing } from '../engine/easing';
import { DEFAULT_SPRING } from '../engine/easing';

interface Props {
  value: EasingConfig;
  onChange: (config: EasingConfig) => void;
}

const PRESETS: { label: string; config: EasingConfig }[] = [
  { label: 'Linear', config: { type: 'linear' } },
  { label: 'Ease In', config: { type: 'ease-in' } },
  { label: 'Ease Out', config: { type: 'ease-out' } },
  { label: 'Ease In-Out', config: { type: 'ease-in-out' } },
  { label: 'Spring', config: { type: 'spring', spring: { ...DEFAULT_SPRING } } },
];

export function EasingPicker({ value, onChange }: Props) {
  const [showCustom, setShowCustom] = useState(value.type === 'custom');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
        {PRESETS.map(p => (
          <button
            key={p.label}
            style={{
              padding: '3px 8px',
              border: `1px solid ${value.type === p.config.type ? 'var(--accent)' : 'var(--border)'}`,
              borderRadius: '3px',
              fontSize: '9px',
              textTransform: 'uppercase',
              letterSpacing: '0.5px',
              color: value.type === p.config.type ? 'var(--accent)' : 'var(--text-dim)',
              background: value.type === p.config.type ? 'var(--accent-dim)' : 'transparent',
            }}
            onClick={() => {
              onChange(p.config);
              setShowCustom(false);
            }}
          >
            {p.label}
          </button>
        ))}
        <button
          style={{
            padding: '3px 8px',
            border: `1px solid ${value.type === 'custom' ? 'var(--accent)' : 'var(--border)'}`,
            borderRadius: '3px',
            fontSize: '9px',
            textTransform: 'uppercase',
            letterSpacing: '0.5px',
            color: value.type === 'custom' ? 'var(--accent)' : 'var(--text-dim)',
            background: value.type === 'custom' ? 'var(--accent-dim)' : 'transparent',
          }}
          onClick={() => {
            const bez: [number, number, number, number] = value.bezier ?? [0.42, 0, 0.58, 1];
            onChange({ type: 'custom', bezier: bez });
            setShowCustom(true);
          }}
        >
          Custom
        </button>
      </div>

      <EasingPreview config={value} />

      {value.type === 'spring' && value.spring && (
        <SpringEditor spring={value.spring} onChange={s => onChange({ type: 'spring', spring: s })} />
      )}

      {showCustom && value.type === 'custom' && (
        <BezierEditor bezier={value.bezier ?? [0.42, 0, 0.58, 1]} onChange={b => onChange({ type: 'custom', bezier: b })} />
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
    const w = 160, h = 80;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const pad = 8;
    const plotW = w - pad * 2;
    const plotH = h - pad * 2;

    ctx.clearRect(0, 0, w, h);

    // Grid
    ctx.strokeStyle = 'rgba(255,255,255,0.04)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const x = pad + (plotW * i / 4);
      ctx.beginPath(); ctx.moveTo(x, pad); ctx.lineTo(x, pad + plotH); ctx.stroke();
      const y = pad + (plotH * i / 4);
      ctx.beginPath(); ctx.moveTo(pad, y); ctx.lineTo(pad + plotW, y); ctx.stroke();
    }

    // Curve
    ctx.beginPath();
    const steps = 80;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const v = evaluateEasing(config, t);
      const x = pad + t * plotW;
      const y = pad + plotH - v * plotH;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = 'var(--accent)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }, [config]);

  return (
    <canvas
      ref={canvasRef}
      style={{ borderRadius: '4px', background: 'rgba(255,255,255,0.02)', border: '1px solid var(--border)' }}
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
          <span style={{ fontSize: '9px', color: 'var(--text-dim)', width: '32px', textTransform: 'uppercase' }}>
            {f.label}
          </span>
          <input
            type="range"
            min={f.min}
            max={f.max}
            step={f.step}
            value={spring[f.key]}
            style={{ width: '80px' }}
            onInput={(e) => {
              onChange({ ...spring, [f.key]: parseFloat((e.target as HTMLInputElement).value) });
            }}
          />
          <span style={{ fontSize: '9px', color: 'var(--text)', width: '30px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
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

  const W = 140, H = 100, PAD = 12;

  const toCanvas = (x: number, y: number) => ({
    cx: PAD + x * (W - PAD * 2),
    cy: PAD + (1 - y) * (H - PAD * 2),
  });

  const fromCanvas = (cx: number, cy: number) => ({
    x: Math.max(0, Math.min(1, (cx - PAD) / (W - PAD * 2))),
    y: Math.max(0, Math.min(1, 1 - (cy - PAD) / (H - PAD * 2))),
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.clearRect(0, 0, W, H);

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
    ctx.strokeStyle = 'var(--accent)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Control points
    for (const p of [p1, p2]) {
      ctx.beginPath();
      ctx.arc(p.cx, p.cy, 5, 0, Math.PI * 2);
      ctx.fillStyle = 'var(--handle)';
      ctx.fill();
    }
  }, [bezier]);

  const onPointerDown = (e: PointerEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const p1 = toCanvas(bezier[0], bezier[1]);
    const p2 = toCanvas(bezier[2], bezier[3]);

    if (Math.hypot(mx - p1.cx, my - p1.cy) < 10) setDragging(0);
    else if (Math.hypot(mx - p2.cx, my - p2.cy) < 10) setDragging(1);

    canvasRef.current!.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: PointerEvent) => {
    if (dragging === null) return;
    const rect = canvasRef.current!.getBoundingClientRect();
    const { x, y } = fromCanvas(e.clientX - rect.left, e.clientY - rect.top);
    const newBez: [number, number, number, number] = [...bezier];
    newBez[dragging * 2] = x;
    newBez[dragging * 2 + 1] = y;
    onChange(newBez);
  };

  const onPointerUp = () => setDragging(null);

  return (
    <canvas
      ref={canvasRef}
      style={{ borderRadius: '4px', background: 'rgba(255,255,255,0.02)', border: '1px solid var(--border)', cursor: 'pointer' }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
    />
  );
}
