import { useRef, useState } from 'preact/hooks';

// ─── Shared Styles ───

const inputBase = {
  fontFamily: "'DM Mono', monospace",
  fontSize: '10px',
  background: 'rgba(255,255,255,0.04)',
  border: '1px solid var(--border)',
  borderRadius: '3px',
  color: 'var(--text)',
  padding: '4px 6px',
  outline: 'none',
  boxSizing: 'border-box' as const,
};

// ─── UIInput ───

export function UIInput({ label, value, onChange, type = 'number', min, max, step = 1, shiftStep = 10, style, placeholder }: {
  label?: string;
  value: number | string;
  onChange: (v: any) => void;
  type?: 'number' | 'text';
  min?: number;
  max?: number;
  step?: number;
  shiftStep?: number;
  style?: Record<string, any>;
  placeholder?: string;
}) {
  const rounded = type === 'number' ? Math.round(Number(value) * 100) / 100 : value;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', flex: 1 }}>
      {label && (
        <span style={{ fontSize: '9px', color: 'var(--text-dim)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
          {label}
        </span>
      )}
      <input
        type={type}
        value={rounded}
        min={min}
        max={max}
        step={step}
        placeholder={placeholder}
        style={{ ...inputBase, width: '100%', ...style }}
        onChange={(e) => {
          const raw = (e.target as HTMLInputElement).value;
          if (type === 'number') {
            const v = parseFloat(raw);
            if (!isNaN(v)) onChange(v);
          } else {
            onChange(raw);
          }
        }}
        onKeyDown={(e) => {
          if (type === 'number' && e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
            e.preventDefault();
            const dir = e.key === 'ArrowUp' ? 1 : -1;
            const num = Number(rounded);
            let newVal = Math.round(num / shiftStep) * shiftStep + dir * shiftStep;
            if (min !== undefined) newVal = Math.max(min, newVal);
            if (max !== undefined) newVal = Math.min(max, newVal);
            onChange(newVal);
          }
        }}
      />
    </div>
  );
}

// ─── UISlider ───

export function UISlider({ label, value, min, max, step, onChange, fmt }: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  fmt: (v: number) => string;
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '4px 0' }}>
      <span style={{ fontSize: '9px', color: 'var(--text-dim)', flexShrink: 0, textTransform: 'uppercase', letterSpacing: '0.3px' }}>
        {label}
      </span>
      <input
        type="range"
        min={min} max={max} step={step}
        value={value}
        style={{ flex: 1, minWidth: 0 }}
        onInput={(e) => onChange(parseFloat((e.target as HTMLInputElement).value))}
      />
      <span style={{ fontSize: '9px', color: 'var(--text)', width: '30px', textAlign: 'right', fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>
        {fmt(value)}
      </span>
    </div>
  );
}

// ─── UIColorPicker ───

export function UIColorPicker({ color, onChange }: {
  color: string;
  onChange: (color: string) => void;
}) {
  const nativeRef = useRef<HTMLInputElement>(null);
  const [hexInput, setHexInput] = useState(color.toUpperCase());

  // Sync external changes
  const displayed = color.toUpperCase();
  if (hexInput !== displayed && document.activeElement !== document.querySelector<HTMLInputElement>('[data-color-hex]')) {
    // Only sync when hex field is not focused
  }

  const commitHex = (raw: string) => {
    let hex = raw.trim();
    if (!hex.startsWith('#')) hex = '#' + hex;
    if (/^#[0-9A-Fa-f]{6}$/.test(hex)) {
      onChange(hex.toLowerCase());
    }
    setHexInput(hex.toUpperCase());
  };

  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: '8px',
      padding: '4px 6px',
      background: 'rgba(255,255,255,0.02)', borderRadius: '3px',
    }}>
      <div style={{ position: 'relative', flexShrink: 0 }}>
        <div
          style={{
            width: '24px', height: '18px', borderRadius: '3px',
            background: color, cursor: 'pointer',
            border: '1px solid rgba(255,255,255,0.12)',
          }}
          onClick={() => nativeRef.current?.click()}
        />
        <input
          ref={nativeRef}
          type="color"
          value={color}
          style={{ position: 'absolute', top: 0, left: 0, width: 0, height: 0, opacity: 0, pointerEvents: 'none' }}
          onInput={(e) => {
            const c = (e.target as HTMLInputElement).value;
            onChange(c);
            setHexInput(c.toUpperCase());
          }}
        />
      </div>
      <input
        data-color-hex
        type="text"
        value={hexInput}
        maxLength={7}
        style={{
          ...inputBase,
          width: '72px',
          fontSize: '9px',
          padding: '2px 4px',
          letterSpacing: '0.5px',
          textTransform: 'uppercase',
        }}
        onFocus={(e) => setHexInput(color.toUpperCase())}
        onInput={(e) => setHexInput((e.target as HTMLInputElement).value)}
        onChange={(e) => commitHex((e.target as HTMLInputElement).value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            commitHex((e.target as HTMLInputElement).value);
            (e.target as HTMLInputElement).blur();
          }
        }}
      />
    </div>
  );
}

// ─── UISectionHeader ───

export function UISectionHeader({ title, collapsible, collapsed, onToggle, badge, sticky = true }: {
  title: string;
  collapsible?: boolean;
  collapsed?: boolean;
  onToggle?: () => void;
  badge?: preact.ComponentChildren;
  sticky?: boolean;
}) {
  return (
    <div
      style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '8px 12px',
        cursor: collapsible ? 'pointer' : 'default',
        background: 'var(--bg-panel)',
        borderTop: '1px solid var(--border)',
        borderBottom: collapsed ? 'none' : '1px solid var(--border)',
        ...(sticky ? { position: 'sticky' as const, top: 0, zIndex: 2 } : {}),
      }}
      onClick={collapsible ? onToggle : undefined}
    >
      <span style={{ fontSize: '10px', color: 'var(--text)', textTransform: 'uppercase', letterSpacing: '0.8px', fontWeight: 500 }}>
        {title}
      </span>
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
        {badge}
        {collapsible && (
          <span style={{ fontSize: '10px', color: 'var(--text-dim)', transform: collapsed ? 'rotate(-90deg)' : 'rotate(0)', transition: 'transform 0.15s' }}>
            ▾
          </span>
        )}
      </div>
    </div>
  );
}

// ─── Shared Constants ───

export const panelStyle = {
  padding: '12px',
  display: 'flex',
  flexDirection: 'column' as const,
  gap: '12px',
};

export const sectionLabel = {
  fontSize: '9px',
  color: 'var(--text-dim)',
  textTransform: 'uppercase' as const,
  letterSpacing: '0.8px',
  marginBottom: '5px',
};
