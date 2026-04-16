import { useRef, useState } from 'preact/hooks';
import { NavArrowDown } from 'iconoir-react';

// ─── UIButton ───

const btnSizes = {
  sm: { height: 24, padding: '0 6px', iconSize: 12 },
  md: { height: 28, padding: '0 10px', iconSize: 16 },
  lg: { height: 32, padding: '0 14px', iconSize: 16 },
} as const;

const btnVariants = {
  default: {
    color: 'var(--text)',
    border: '1px solid var(--border)',
    background: 'transparent',
    hoverBg: 'rgba(255,255,255,0.06)',
  },
  primary: {
    color: 'var(--accent)',
    border: '1px solid var(--accent)',
    background: 'var(--accent-dim)',
    hoverBg: 'rgba(255,107,53,0.25)',
  },
  danger: {
    color: 'var(--danger)',
    border: '1px solid var(--danger-border)',
    background: 'transparent',
    hoverBg: 'var(--danger-dim)',
  },
  ghost: {
    color: 'var(--text)',
    border: '1px solid transparent',
    background: 'transparent',
    hoverBg: 'rgba(255,255,255,0.06)',
  },
} as const;

export type ButtonSize = keyof typeof btnSizes;
export type ButtonVariant = keyof typeof btnVariants;

export function UIButton({ children, onClick, size = 'md', variant = 'default', icon, active, disabled, title, style }: {
  children?: preact.ComponentChildren;
  onClick?: (e: MouseEvent) => void;
  size?: ButtonSize;
  variant?: ButtonVariant;
  icon?: boolean; // square icon-only mode
  active?: boolean; // toggle active state (uses primary colors)
  disabled?: boolean;
  title?: string;
  style?: Record<string, any>;
}) {
  const s = btnSizes[size];
  const activeStyle = {
    color: 'var(--accent)',
    border: '1px solid transparent',
    background: 'var(--accent-dim)',
    hoverBg: 'rgba(255,107,53,0.25)',
  };
  const v = active ? activeStyle : btnVariants[variant];

  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={title}
      class="ui-btn"
      style={{
        height: `${s.height}px`,
        padding: icon ? '0' : s.padding,
        width: icon ? `${s.height}px` : undefined,
        color: v.color,
        border: v.border,
        background: v.background,
        borderRadius: '3px',
        fontSize: 'var(--fs-md)',
        fontFamily: "'DM Mono', monospace",
        textTransform: 'uppercase',
        letterSpacing: '0.5px',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '4px',
        cursor: disabled ? 'default' : 'pointer',
        opacity: disabled ? 0.35 : 1,
        transition: 'background 0.15s, border-color 0.15s',
        ...style,
      }}
      onMouseEnter={(e) => {
        if (!disabled) (e.currentTarget as HTMLElement).style.background = v.hoverBg;
      }}
      onMouseLeave={(e) => {
        (e.currentTarget as HTMLElement).style.background = v.background;
      }}
    >
      {children}
    </button>
  );
}

/** Get the standard icon size for a button size */
export function btnIconSize(size: ButtonSize = 'md'): number {
  return btnSizes[size].iconSize;
}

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
    <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', flex: 1 }}>
      {label && (
        <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-dim)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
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
        style={{ width: '100%', ...style }}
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
      <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-dim)', flexShrink: 0, textTransform: 'uppercase', letterSpacing: '0.3px' }}>
        {label}
      </span>
      <input
        type="range"
        min={min} max={max} step={step}
        value={value}
        style={{ flex: 1, minWidth: 0 }}
        onInput={(e) => onChange(parseFloat((e.target as HTMLInputElement).value))}
      />
      <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--text)', width: '32px', textAlign: 'right', fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>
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
          width: '76px',
          fontSize: 'var(--fs-sm)',
          letterSpacing: '0.5px',
          textTransform: 'uppercase',
        }}
        onFocus={() => setHexInput(color.toUpperCase())}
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
      <span style={{ fontSize: 'var(--fs-md)', color: 'var(--text)', textTransform: 'uppercase', letterSpacing: '0.8px', fontWeight: 500 }}>
        {title}
      </span>
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
        {badge}
        {collapsible && (
          <span style={{ color: 'var(--text-dim)', transform: collapsed ? 'rotate(-90deg)' : 'rotate(0)', transition: 'transform 0.15s', display: 'flex' }}>
            <NavArrowDown width={16} height={16} />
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
  fontSize: 'var(--fs-sm)',
  color: 'var(--text-dim)',
  textTransform: 'uppercase' as const,
  letterSpacing: '0.8px',
  marginBottom: '5px',
};
