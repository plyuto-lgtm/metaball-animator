import { useEffect, useRef, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { NavArrowDown, Xmark } from 'iconoir-react';
import { HexColorPicker } from 'react-colorful';
import { resolvedTheme } from '../model/theme';

/** Returns style to position a dropdown-menu above or below its trigger based on available space.
 *  Checks against the nearest clipping ancestor (overflow:hidden parent) rather than the window. */
export function getDropdownPosition(triggerEl: HTMLElement | null | undefined, menuHeight = 160): Record<string, string> {
  if (!triggerEl) return { top: '100%', marginTop: '4px' };
  const rect = triggerEl.getBoundingClientRect();

  // Find the nearest clipping ancestor
  let clipBottom = window.innerHeight;
  let el: HTMLElement | null = triggerEl.parentElement;
  while (el) {
    const style = getComputedStyle(el);
    if (style.overflow === 'hidden' || style.overflowY === 'hidden') {
      const parentRect = el.getBoundingClientRect();
      clipBottom = Math.min(clipBottom, parentRect.bottom);
    }
    el = el.parentElement;
  }

  const spaceBelow = clipBottom - rect.bottom;
  if (spaceBelow < menuHeight + 8) {
    return { bottom: '100%', top: 'auto', marginBottom: '4px', marginTop: '0' };
  }
  return { top: '100%', bottom: 'auto', marginTop: '4px', marginBottom: '0' };
}

// ─── UIButton ───

const btnSizes = {
  sm: { height: 24, padding: '0 6px', iconSize: 12, radius: 'var(--radius-md)' },
  md: { height: 28, padding: '0 10px', iconSize: 16, radius: 'var(--radius-lg)' },
  lg: { height: 32, padding: '0 14px', iconSize: 16, radius: 'var(--radius-lg)' },
} as const;

const btnVariants = {
  default: {
    color: 'var(--text)',
    border: '1px solid var(--border)',
    background: 'transparent',
    hoverBg: 'var(--fg-a-06)',
  },
  primary: {
    color: 'var(--text-on-accent)',
    border: '1px solid var(--accent)',
    background: 'var(--accent)',
    hoverBg: 'var(--accent)',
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
    hoverBg: 'var(--fg-a-06)',
  },
} as const;

export type ButtonSize = keyof typeof btnSizes;
export type ButtonVariant = keyof typeof btnVariants;

export function UIButton({ children, onClick, size = 'md', variant = 'default', icon, active, disabled, title, noTooltip, style }: {
  children?: preact.ComponentChildren;
  onClick?: (e: MouseEvent) => void;
  size?: ButtonSize;
  variant?: ButtonVariant;
  icon?: boolean; // square icon-only mode
  active?: boolean; // toggle active state (uses primary colors)
  disabled?: boolean;
  title?: string;
  /** Suppress the custom hover tooltip. `title` still sets `aria-label` for
   *  screen readers — useful when the button's icon is self-explanatory in
   *  context (e.g. transport controls grouped into a playback bar). */
  noTooltip?: boolean;
  style?: Record<string, any>;
}) {
  const s = btnSizes[size];
  const activeStyle = {
    color: 'var(--accent)',
    border: '1px solid transparent',
    background: 'var(--accent-dim)',
    hoverBg: 'var(--accent-hover)',
  };
  const v = active ? activeStyle : btnVariants[variant];

  // Custom tooltip: shows on hover after a short delay, styled to match the
  // app's panel tokens so it reads as part of the UI rather than the
  // browser's default native bubble. aria-label preserves accessibility
  // without triggering the native `title` tooltip alongside our own.
  const [hover, setHover] = useState(false);

  return (
    <span style={{ position: 'relative', display: 'inline-flex' }}>
      <button
        onClick={onClick}
        disabled={disabled}
        aria-label={title}
        class="ui-btn"
        style={{
          height: `${s.height}px`,
          padding: icon ? '0' : s.padding,
          width: icon ? `${s.height}px` : undefined,
          color: v.color,
          border: v.border,
          background: v.background,
          borderRadius: s.radius,
          fontSize: 'var(--fs-md)',
          fontFamily: 'var(--font-mono)',
          textTransform: 'uppercase',
          letterSpacing: '0.5px',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '4px',
          cursor: disabled ? 'default' : 'pointer',
          opacity: disabled ? 0.35 : 1,
          // Transition lives on `.ui-btn` in global.css so it covers
          // background, border-color, and the :active press scale in
          // one place. Don't reintroduce inline transitions here.
          ...style,
        }}
        onMouseEnter={(e) => {
          if (!disabled) (e.currentTarget as HTMLElement).style.background = v.hoverBg;
          setHover(true);
        }}
        onMouseLeave={(e) => {
          (e.currentTarget as HTMLElement).style.background = v.background;
          setHover(false);
        }}
      >
        {children}
      </button>
      {title && hover && !disabled && !noTooltip && (
        <span
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            left: '50%',
            transform: 'translateX(-50%)',
            padding: '5px 8px',
            background: 'var(--bg-panel-glass)',
            backdropFilter: 'var(--blur-glass)',
            WebkitBackdropFilter: 'var(--blur-glass)',
            color: 'var(--text)',
            border: '0.5px solid var(--outline-panel)',
            borderRadius: 'var(--radius-md)',
            fontFamily: 'var(--font-sans)',
            fontSize: 'var(--fs-md)',
            fontWeight: 400,
            lineHeight: 1.3,
            textTransform: 'none',
            letterSpacing: 0,
            whiteSpace: 'nowrap',
            boxShadow: 'var(--shadow-popover)',
            pointerEvents: 'none',
            zIndex: 1000,
            animation: 'tooltip-enter 125ms cubic-bezier(0.23, 1, 0.32, 1) both',
          }}
        >{title}</span>
      )}
    </span>
  );
}

/** Get the standard icon size for a button size */
export function btnIconSize(size: ButtonSize = 'md'): number {
  return btnSizes[size].iconSize;
}

// ─── UIInput ───

/** Size ladder for inputs — mirrors button sizing minus 4px so an input
 *  next to a button reads as the same row. Consume via `size` prop. */
export type InputSize = 'sm' | 'md' | 'lg';
const inputHeights: Record<InputSize, string> = {
  sm: 'var(--input-sm)',
  md: 'var(--input-md)',
  lg: 'var(--input-lg)',
};
const inputPaddings: Record<InputSize, string> = {
  sm: '0 4px',
  md: '0 6px',
  lg: '0 8px',
};

export function UIInput({ label, value, onChange, type = 'number', min, max, step = 1, shiftStep = 10, size = 'md', style, placeholder, inline }: {
  label?: string;
  value: number | string;
  onChange: (v: any) => void;
  type?: 'number' | 'text';
  min?: number;
  max?: number;
  step?: number;
  shiftStep?: number;
  /** Field height ladder. `sm` for dropdown rows, `md` (default) for
   *  panels, `lg` for prominent modal fields. */
  size?: InputSize;
  style?: Record<string, any>;
  placeholder?: string;
  inline?: boolean;
}) {
  const rounded = type === 'number' ? Math.round(Number(value) * 100) / 100 : value;

  return (
    <div style={{ display: 'flex', flexDirection: inline ? 'row' : 'column', alignItems: inline ? 'center' : undefined, gap: inline ? 'var(--sp-3)' : 'var(--sp-2)', flex: 1 }}>
      {label && (
        <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-dim)', textTransform: 'uppercase', letterSpacing: '0.5px', flexShrink: 0 }}>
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
        style={{ width: '100%', height: inputHeights[size], padding: inputPaddings[size], ...style }}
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

// ─── UIToggle ───

/** Small on/off pill switch with a sliding knob. Designed to sit on the
 *  right side of a row (e.g. dropdown items) as a compact alternative to
 *  "On / Off" text. Width/height are fixed so every row it lands in reads
 *  the same — no jitter when the value flips. */
export type ToggleSize = 'sm' | 'md';
const toggleDims: Record<ToggleSize, { w: number; h: number; pad: number }> = {
  sm: { w: 20, h: 12, pad: 2 },
  md: { w: 26, h: 16, pad: 2 },
};

export function UIToggle({ checked, onChange, disabled, size = 'md' }: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  /** `sm` fits inside dense dropdown rows, `md` (default) sits next to
   *  body-sized labels. */
  size?: ToggleSize;
}) {
  const { w: W, h: H, pad: PAD } = toggleDims[size];
  const knob = H - PAD * 2;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={(e) => { e.stopPropagation(); onChange(!checked); }}
      style={{
        position: 'relative',
        width: `${W}px`, height: `${H}px`,
        flexShrink: 0,
        padding: 0,
        border: 'none',
        borderRadius: `${H / 2}px`,
        background: checked ? 'var(--accent)' : 'var(--fg-a-08)',
        cursor: disabled ? 'default' : 'pointer',
        opacity: disabled ? 0.4 : 1,
        transition: 'background var(--dur-base) var(--ease-out)',
        display: 'inline-block',
      }}
    >
      <span
        style={{
          position: 'absolute',
          top: `${PAD}px`,
          // Position the knob via `transform: translateX()` rather than
          // animating `left` — `transform` runs on the GPU compositor
          // (no layout pass), so the toggle stays smooth even while
          // the main thread is busy. Custom ease-out gives the flip a
          // bit of snap.
          left: `${PAD}px`,
          transform: checked ? `translateX(${W - PAD * 2 - knob}px)` : 'translateX(0)',
          width: `${knob}px`, height: `${knob}px`,
          borderRadius: '50%',
          background: 'var(--text-on-accent)',
          boxShadow: '0 1px 2px rgba(0,0,0,0.25)',
          transition: 'transform var(--dur-base) var(--ease-out)',
        }}
      />
    </button>
  );
}

// ─── UISlider ───

export function HintIcon({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      style={{ position: 'relative', display: 'inline-flex', flexShrink: 0 }}
    >
      <span
        style={{
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          width: 13, height: 13, borderRadius: '50%',
          border: '1px solid var(--text-dim)', color: 'var(--text-dim)',
          fontSize: 9, fontWeight: 600, cursor: 'help', userSelect: 'none',
          lineHeight: 1,
        }}
      >?</span>
      {open && (
        <span
          style={{
            position: 'absolute', top: 'calc(100% + 8px)', right: 0,
            width: 240, padding: '12px 14px',
            // Use theme tokens so the tooltip reads as part of the panel
            // stack on both themes instead of a stark dark bubble pasted
            // onto a white UI. Glass + backdrop-filter matches the rest
            // of the popover stack (dropdown menus, floating panel).
            background: 'var(--bg-panel-glass)',
            backdropFilter: 'var(--blur-glass)',
            WebkitBackdropFilter: 'var(--blur-glass)',
            color: 'var(--text)',
            border: '0.5px solid var(--outline-panel)', borderRadius: 'var(--radius-lg)',
            fontFamily: 'var(--font-sans)',
            fontSize: 'var(--fs-md)', fontWeight: 400, lineHeight: 1.5,
            textTransform: 'none', letterSpacing: 0,
            boxShadow: 'var(--shadow-popover)',
            pointerEvents: 'none', zIndex: 1000, whiteSpace: 'normal',
          }}
        >{text}</span>
      )}
    </span>
  );
}

export function UISlider({ label, value, min, max, step, onChange, fmt, hint, defaultValue, easing }: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  fmt: (v: number) => string;
  hint?: string;
  /** When set, the value text turns blue if `value` differs from this —
   *  a quick visual cue that the slider has been changed from its default. */
  defaultValue?: number;
  /** Optional easing-curve attached to this slider. Renders a graph icon
   *  between value and hint that toggles a popover BezierEditor. The icon
   *  goes blue when the curve differs from `defaultBezier`. */
  easing?: {
    bezier: number[];
    defaultBezier: number[];
    onChange: (bezier: number[]) => void;
    /** Lazily-rendered editor — keeps this component independent of
     *  BezierEditor's import path. */
    renderEditor: (bezier: number[], onChange: (b: number[]) => void) => JSX.Element;
  };
}) {
  const edited = defaultValue !== undefined && fmt(value) !== fmt(defaultValue);
  const [easingOpen, setEasingOpen] = useState(false);
  const easingEdited = easing
    ? easing.bezier.length !== easing.defaultBezier.length
      || easing.bezier.some((v, i) => v !== easing.defaultBezier[i])
    : false;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '4px 0', position: 'relative' }}>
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
      <input
        type="text"
        value={fmt(value)}
        style={{
          width: '38px', height: '20px', fontSize: 'var(--fs-sm)',
          fontVariantNumeric: 'tabular-nums', textAlign: 'right',
          padding: '0 4px', flexShrink: 0,
          color: edited ? 'var(--edited)' : undefined,
        }}
        onChange={(e) => {
          const v = parseFloat((e.target as HTMLInputElement).value);
          if (!isNaN(v)) onChange(Math.max(min, Math.min(max, v)));
        }}
      />
      {easing && (
        <span style={{ position: 'relative', display: 'inline-flex', flexShrink: 0 }}>
          <button
            onClick={() => setEasingOpen(o => !o)}
            title="Easing curve"
            className="easing-icon-btn"
            style={{
              width: 18, height: 18, padding: 0, display: 'inline-flex',
              alignItems: 'center', justifyContent: 'center',
              border: '1px solid var(--text-dim)', borderRadius: 'var(--radius-sm)',
              background: 'transparent',
              color: easingEdited ? 'var(--edited)' : 'var(--text-dim)',
              cursor: 'pointer', lineHeight: 1,
              transition: 'transform 120ms var(--ease-out), color 160ms ease',
            }}
          >
            <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
              <path d="M1 11 C 4 11, 4 1, 11 1" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" fill="none" />
            </svg>
          </button>
          {easingOpen && (
            <span
              className="easing-popover"
              style={{
                position: 'absolute', top: 'calc(100% + 8px)', right: 0,
                width: 220, padding: '10px',
                background: 'var(--bg-panel-glass)',
                backdropFilter: 'var(--blur-glass)', WebkitBackdropFilter: 'var(--blur-glass)',
                border: '0.5px solid var(--outline-panel)', borderRadius: 'var(--radius-lg)',
                boxShadow: 'var(--shadow-popover)', zIndex: 1000,
                transformOrigin: 'top right',
              }}
              onClick={(e) => e.stopPropagation()}
            >
              {easing.renderEditor(easing.bezier, easing.onChange)}
            </span>
          )}
        </span>
      )}
      {hint && <HintIcon text={hint} />}
    </div>
  );
}

// ─── UIColorPicker ───

export function UIColorPicker({ color, onChange }: {
  color: string;
  onChange: (color: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [hexInput, setHexInput] = useState(color.toUpperCase());
  const ref = useRef<HTMLDivElement>(null);

  // Close picker on outside click
  const closeHandler = useRef<((e: MouseEvent) => void) | null>(null);
  const openPicker = () => {
    if (open) { setOpen(false); return; }
    setOpen(true);
    // Defer to avoid immediate close
    setTimeout(() => {
      closeHandler.current = (e: MouseEvent) => {
        if (!ref.current?.contains(e.target as Node)) {
          setOpen(false);
          if (closeHandler.current) document.removeEventListener('mousedown', closeHandler.current);
        }
      };
      document.addEventListener('mousedown', closeHandler.current);
    }, 0);
  };

  const commitHex = (raw: string) => {
    let hex = raw.trim();
    if (!hex.startsWith('#')) hex = '#' + hex;
    if (/^#[0-9A-Fa-f]{6}$/.test(hex)) {
      onChange(hex.toLowerCase());
    }
    setHexInput(hex.toUpperCase());
  };

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <div style={{
        display: 'flex', alignItems: 'stretch',
        border: '1px solid var(--border)',
        borderRadius: 'var(--radius-sm)',
        overflow: 'hidden',
      }}>
        <div
          style={{
            width: '32px', flexShrink: 0,
            background: color, cursor: 'pointer',
            borderRight: '1px solid var(--border)',
          }}
          onClick={openPicker}
        />
        <input
          data-color-hex
          type="text"
          value={hexInput}
          maxLength={7}
          style={{
            flex: 1,
            border: 'none',
            borderRadius: '0',
            height: '24px',
            fontSize: 'var(--fs-md)',
            letterSpacing: '0.5px',
            textTransform: 'uppercase',
            padding: '0 8px',
            color: 'var(--text)',
            outline: 'none',
            fontFamily: 'var(--font-mono)',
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
      {open && (
        <div
          class="color-picker-popover"
          style={getDropdownPosition(ref.current, 190)}
        >
          <HexColorPicker color={color} onChange={(c) => { onChange(c); setHexInput(c.toUpperCase()); }} />
        </div>
      )}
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
          <span style={{ color: 'var(--text-dim)', transform: collapsed ? 'rotate(-90deg)' : 'rotate(0)', transition: 'transform var(--dur-fast) var(--ease-out)', display: 'flex' }}>
            <NavArrowDown width={16} height={16} />
          </span>
        )}
      </div>
    </div>
  );
}

// ─── UIModal ───

/** Centered modal shell. Owns the backdrop + panel chrome, the Esc-to-
 *  close handler, and the optional title/close-X header. Backdrop
 *  styling lives on `.modal-backdrop` in panels.css; the panel size is
 *  the only knob callers usually need.
 *
 *  `escClose` lets a caller suppress the Escape handler when an
 *  in-flight operation (e.g. a video render) makes closing unsafe. */
export function UIModal({
  onClose,
  title,
  width,
  maxWidth = 'calc(100vw - 48px)',
  maxHeight = 'calc(100vh - 48px)',
  padding,
  bodyPadding,
  showCloseButton = false,
  escClose = true,
  children,
  zIndex = 100,
}: {
  onClose: () => void;
  title?: string;
  width?: number | string;
  maxWidth?: number | string;
  maxHeight?: number | string;
  /** Padding applied to the panel itself. Use when the modal is a
   *  single padded card (Export, Shortcuts). Leave undefined for
   *  modals that paint their own header bar (Settings). */
  padding?: number | string;
  /** Padding applied only to the body wrapper — for modals that opt
   *  for a header-less serif title in the body flow. */
  bodyPadding?: number | string;
  /** Render a top-right Xmark close button. The serif `title` sits
   *  in-flow above the body when set; when this is `true` the title
   *  becomes a header bar with a divider below. */
  showCloseButton?: boolean;
  escClose?: boolean;
  children?: preact.ComponentChildren;
  zIndex?: number;
}) {
  useEffect(() => {
    if (!escClose) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, escClose]);

  const panelStyle: Record<string, any> = {
    width: width ?? '100%',
    maxWidth,
    maxHeight,
    display: 'flex',
    flexDirection: 'column',
    overflow: showCloseButton ? 'hidden' : 'visible',
  };
  if (padding !== undefined) panelStyle.padding = padding;

  return (
    <div
      class="modal-backdrop"
      style={{ zIndex }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        class="modal-panel"
        style={panelStyle}
        onClick={(e) => e.stopPropagation()}
      >
        {showCloseButton && title && (
          <div style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            padding: '16px 20px',
            borderBottom: '1px solid var(--border)',
            flexShrink: 0,
          }}>
            <span style={{
              fontSize: 'var(--fs-lg)', color: 'var(--text-bright)',
              textTransform: 'uppercase', letterSpacing: '0.8px',
            }}>{title}</span>
            <UIButton variant="ghost" icon size="md" onClick={onClose} title="Close" noTooltip>
              <Xmark width={18} height={18} />
            </UIButton>
          </div>
        )}
        {!showCloseButton && title && (
          <div style={{
            fontSize: 'var(--fs-display)',
            color: 'var(--text-bright)',
            fontFamily: 'var(--font-serif)',
            lineHeight: 1,
            marginBottom: '4px',
            flexShrink: 0,
            ...(padding === undefined ? { padding: '14px 14px 0' } : {}),
          }}>{title}</div>
        )}
        {/* Body wrapper: when `bodyPadding` is set, paint a real
            scroll container (used by Settings, which has its own
            header bar above the body); otherwise transparent
            `display: contents` so the children participate in the
            modal panel's flex column directly without an extra
            sub-column. */}
        <div style={bodyPadding !== undefined ? { padding: bodyPadding, overflowY: 'auto', display: 'flex', flexDirection: 'column', minHeight: 0 } : { display: 'contents' }}>
          {children}
        </div>
      </div>
    </div>
  );
}

// ─── UISegmented ───

/** Horizontal pill-tab selector. Active-pill visuals split per theme:
 *  in light mode the active option pops as a white pill with a subtle
 *  lift shadow; in dark mode `--bg-panel` blends with the surrounding
 *  modal/dropdown, so we switch to the accent-dim treatment for legible
 *  selection. Used by the export modal's Format/Scale/FPS rows and the
 *  toolbar's theme picker. */
export function UISegmented<T extends string>({
  options, value, onChange, height = 24, fontSize = 'var(--fs-sm)',
}: {
  options: { id: T; label: string; disabled?: boolean }[];
  value: T;
  onChange: (id: T) => void;
  height?: number;
  fontSize?: string;
}) {
  const isLight = resolvedTheme.value === 'light';
  const selBg = isLight ? 'var(--bg-panel)' : 'var(--accent-dim)';
  const selColor = isLight ? 'var(--text-bright)' : 'var(--accent)';
  const selShadow = isLight ? 'var(--shadow-pill)' : 'none';

  return (
    <div style={{
      display: 'flex',
      gap: 2,
      padding: 2,
      background: 'var(--fg-a-04)',
      borderRadius: 'var(--radius-lg)',
    }}>
      {options.map(opt => {
        const selected = value === opt.id;
        const disabled = !!opt.disabled;
        return (
          <button
            key={opt.id}
            class="ui-btn"
            disabled={disabled}
            onClick={() => { if (!disabled) onChange(opt.id); }}
            style={{
              flex: 1,
              height,
              border: 'none',
              borderRadius: 'var(--radius-md)',
              background: selected ? selBg : 'transparent',
              color: selected ? selColor : 'var(--text)',
              fontFamily: 'var(--font-mono)',
              fontSize,
              textTransform: 'uppercase',
              letterSpacing: '0.5px',
              cursor: disabled ? 'default' : 'pointer',
              opacity: disabled ? 0.35 : 1,
              boxShadow: selected ? selShadow : 'none',
            }}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

// ─── UIField ───

/** Label-and-control row used by modal forms (export, settings) and the
 *  inspector. The label sits in a fixed 30% leading column and the
 *  control fills the rest, so multiple Fields stack with their controls
 *  vertically aligned without per-row tweaking. Label is uppercase
 *  `--fs-xs` with the same letter-tracking as section labels elsewhere
 *  in the app, so the visual register reads as "form field" without
 *  any extra hint. */
export function UIField({ label, children, labelWidth = '30%' }: {
  label: string;
  children: preact.ComponentChildren;
  /** Override the leading label column — useful for narrower modals
   *  where 30% truncates a longer word. */
  labelWidth?: string;
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
      <div style={{
        flexBasis: labelWidth,
        flexShrink: 0,
        fontSize: 'var(--fs-xs)', color: 'var(--text-dim)',
        textTransform: 'uppercase', letterSpacing: '0.8px',
      }}>{label}</div>
      <div style={{ flex: 1, minWidth: 0 }}>{children}</div>
    </div>
  );
}

// ─── UISectionTitle ───

/** Section heading used inside modal bodies (Settings → Appearance). A
 *  stand-alone `--fs-lg` uppercase label with bottom margin — different
 *  from `UISectionHeader`, which is a sticky bordered bar for inspector
 *  sections. Use this when the heading lives in-flow above grouped
 *  controls and shouldn't paint its own surface. */
export function UISectionTitle({ title }: { title: string }) {
  return (
    <div style={{
      fontSize: 'var(--fs-lg)', color: 'var(--text-bright)',
      textTransform: 'uppercase', letterSpacing: '0.8px',
      marginBottom: 14,
    }}>{title}</div>
  );
}

// ─── UIPanel ───

/** Inspector card body — the inner padding/stack used by every floating
 *  panel in the right sidebar (group props, item props, segment editor,
 *  bridge editor, etc). The chrome (border, glass, shadow) is owned by
 *  the surrounding `.floating-panel` class; this primitive handles the
 *  inner padding + vertical rhythm so callers don't restate the same
 *  `panelStyle` object 11×. */
export function UIPanel({ children, style }: {
  children?: preact.ComponentChildren;
  style?: Record<string, any>;
}) {
  return (
    <div style={{
      padding: '12px',
      display: 'flex',
      flexDirection: 'column',
      gap: '12px',
      ...style,
    }}>{children}</div>
  );
}

// ─── UIPanelLabel ───

/** Sub-section label inside an inspector panel — uppercase `--fs-sm`
 *  with the same letter-tracking as `UIField` and `UISectionTitle` so
 *  the typographic register stays consistent. Sits flush above the
 *  control it labels with a 5px gap. */
export function UIPanelLabel({ children }: { children?: preact.ComponentChildren }) {
  return (
    <div style={{
      fontSize: 'var(--fs-sm)',
      color: 'var(--text-dim)',
      textTransform: 'uppercase',
      letterSpacing: '0.8px',
      marginBottom: '5px',
    }}>{children}</div>
  );
}

