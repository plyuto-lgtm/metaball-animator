import type { ComponentChildren } from 'preact';

// ────────────────────────────────────────────────────────────────────────
// UIAtoms — extension primitives that didn't make it into the first cut
// of UI.tsx. Kept in a separate file so the original primitives surface
// stays scannable. Same aesthetic: DM Mono, uppercase eyebrows, token-
// driven everything, no theme branching in component code.
// ────────────────────────────────────────────────────────────────────────

// ─── Badge ───────────────────────────────────────────────────────────────

export type BadgeVariant = 'default' | 'accent' | 'danger' | 'edited' | 'muted';
export type BadgeSize = 'sm' | 'md';

const badgeColors: Record<BadgeVariant, { bg: string; fg: string; border: string }> = {
  default: { bg: 'var(--fg-a-06)', fg: 'var(--text-bright)', border: 'var(--border)' },
  accent:  { bg: 'var(--accent-dim)', fg: 'var(--accent)', border: 'transparent' },
  danger:  { bg: 'var(--danger-dim)', fg: 'var(--danger)', border: 'var(--danger-border)' },
  edited:  { bg: 'transparent', fg: 'var(--edited)', border: 'transparent' },
  muted:   { bg: 'transparent', fg: 'var(--text-dim)', border: 'transparent' },
};

const badgeSizes: Record<BadgeSize, { h: string; pad: string; fs: string }> = {
  sm: { h: '14px', pad: '0 4px', fs: '9px' },
  md: { h: '18px', pad: '0 6px', fs: '10px' },
};

/** Compact status pill — counts, tags, labels in section headers. Avoid
 *  for actionable affordances (use UIButton instead). */
export function Badge({
  children,
  variant = 'default',
  size = 'md',
}: {
  children: ComponentChildren;
  variant?: BadgeVariant;
  size?: BadgeSize;
}) {
  const c = badgeColors[variant];
  const s = badgeSizes[size];
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        height: s.h,
        padding: s.pad,
        background: c.bg,
        color: c.fg,
        border: `1px solid ${c.border}`,
        borderRadius: 'var(--radius-xs)',
        fontFamily: "'DM Mono', monospace",
        fontSize: s.fs,
        textTransform: 'uppercase',
        letterSpacing: '0.5px',
        whiteSpace: 'nowrap',
      }}
    >
      {children}
    </span>
  );
}

// ─── Kbd ────────────────────────────────────────────────────────────────

/** Single keyboard key. Use inside `<Combo>` for multi-key shortcuts.
 *  The `dark` flag forces light-on-dark colouring even when the host
 *  surface has its own theme — needed for the shortcuts modal which
 *  swaps panel colour on hover. */
export function Kbd({
  children,
  dark,
  size = 'md',
}: {
  children: ComponentChildren;
  dark?: boolean;
  size?: 'sm' | 'md';
}) {
  const dims = size === 'sm'
    ? { h: 18, pad: '0 5px', fs: 10 }
    : { h: 22, pad: '0 7px', fs: 11 };
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        height: dims.h,
        minWidth: dims.h,
        padding: dims.pad,
        background: dark ? 'var(--fg-a-08)' : 'var(--fg-a-04)',
        color: dark ? 'var(--text-bright)' : 'var(--text)',
        border: `1px solid ${dark ? 'var(--fg-a-15)' : 'var(--border-strong)'}`,
        borderRadius: 'var(--radius-md)',
        boxShadow: 'inset 0 -1px 0 var(--fg-a-08)',
        fontFamily: "'DM Mono', monospace",
        fontSize: dims.fs,
        lineHeight: 1,
        textTransform: 'uppercase',
        letterSpacing: '0.3px',
      }}
    >
      {children}
    </span>
  );
}

// ─── Combo ──────────────────────────────────────────────────────────────

/** A keyboard combo like `⌘ + K`. Keys are joined by a separator that
 *  doesn't compete with the keys themselves. */
export function Combo({ keys, separator = '+', dark }: { keys: ComponentChildren[]; separator?: string; dark?: boolean }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--sp-2)' }}>
      {keys.map((k, i) => (
        <>
          {i > 0 && (
            <span
              style={{
                fontFamily: "'DM Mono', monospace",
                fontSize: 10,
                color: 'var(--text-dim)',
              }}
            >
              {separator}
            </span>
          )}
          <Kbd dark={dark}>{k}</Kbd>
        </>
      ))}
    </span>
  );
}

// ─── Divider ────────────────────────────────────────────────────────────

/** Hairline separator. Horizontal stretches to its container; vertical
 *  takes the height of its row. Use `--border-strong` on layouts where
 *  the regular `--border` blends too softly into the surface. */
export function Divider({
  orientation = 'horizontal',
  strong,
}: {
  orientation?: 'horizontal' | 'vertical';
  strong?: boolean;
}) {
  const color = strong ? 'var(--border-strong)' : 'var(--border)';
  return orientation === 'horizontal' ? (
    <hr
      style={{
        border: 0,
        borderTop: `1px solid ${color}`,
        margin: 0,
        width: '100%',
      }}
    />
  ) : (
    <span
      role="separator"
      aria-orientation="vertical"
      style={{
        display: 'inline-block',
        width: 1,
        alignSelf: 'stretch',
        background: color,
      }}
    />
  );
}

// ─── Spinner ────────────────────────────────────────────────────────────

const spinnerKeyframes = `
@keyframes ui-spinner-rotate { to { transform: rotate(360deg); } }
`;

export type SpinnerSize = 'sm' | 'md' | 'lg';
const spinnerDims: Record<SpinnerSize, number> = { sm: 12, md: 16, lg: 24 };

/** Indeterminate loader — for export progress, slow network calls, etc.
 *  Rendered as a CSS-only rotating arc so it stays cheap on the main
 *  thread. */
export function Spinner({ size = 'md', label }: { size?: SpinnerSize; label?: string }) {
  const px = spinnerDims[size];
  return (
    <span
      role="status"
      aria-label={label ?? 'Loading'}
      style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--sp-3)' }}
    >
      <style>{spinnerKeyframes}</style>
      <span
        style={{
          width: px,
          height: px,
          borderRadius: '50%',
          border: `1.5px solid var(--fg-a-15)`,
          borderTopColor: 'var(--accent)',
          animation: 'ui-spinner-rotate 720ms linear infinite',
          flexShrink: 0,
        }}
      />
      {label && (
        <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 'var(--fs-sm)', color: 'var(--text-dim)' }}>
          {label}
        </span>
      )}
    </span>
  );
}

// ─── Code ───────────────────────────────────────────────────────────────

/** Inline monospaced span for token names, paths, prop names. Sits in
 *  prose body text. For multi-line code use `<pre>` directly with the
 *  same colour tokens. */
export function Code({ children }: { children: ComponentChildren }) {
  return (
    <code
      style={{
        fontFamily: "'DM Mono', monospace",
        fontSize: '0.92em',
        padding: '0 4px',
        background: 'var(--fg-a-04)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--radius-xs)',
        color: 'var(--text-bright)',
      }}
    >
      {children}
    </code>
  );
}

// ─── SegmentedControl ──────────────────────────────────────────────────

export type SegmentedSize = 'sm' | 'md';
const segDims: Record<SegmentedSize, { h: number; pad: string; fs: string }> = {
  sm: { h: 22, pad: '0 8px', fs: 'var(--fs-sm)' },
  md: { h: 26, pad: '0 12px', fs: 'var(--fs-md)' },
};

/** Generic segmented control for 2–5 mutually-exclusive choices. When
 *  you have more than 5, reach for a dropdown instead — the row gets
 *  unscannable. The theme picker in SettingsModal and the floating
 *  toggle on every Storybook story are both this primitive. */
export function SegmentedControl<T extends string>({
  value,
  onChange,
  options,
  size = 'md',
  ariaLabel,
}: {
  value: T;
  onChange: (next: T) => void;
  options: { id: T; label: ComponentChildren }[];
  size?: SegmentedSize;
  ariaLabel?: string;
}) {
  const d = segDims[size];
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      style={{
        display: 'inline-flex',
        gap: 2,
        padding: 3,
        background: 'var(--bg-panel)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--radius-lg)',
        fontFamily: "'DM Mono', monospace",
      }}
    >
      {options.map((o) => {
        const active = value === o.id;
        return (
          <button
            key={o.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o.id)}
            style={{
              height: d.h,
              padding: d.pad,
              border: 'none',
              background: active ? 'var(--accent-dim)' : 'transparent',
              color: active ? 'var(--accent)' : 'var(--text)',
              borderRadius: 'var(--radius-md)',
              fontFamily: 'inherit',
              fontSize: d.fs,
              textTransform: 'uppercase',
              letterSpacing: '0.5px',
              cursor: 'pointer',
              transition:
                'background var(--dur-press) var(--ease-out), color var(--dur-press) var(--ease-out)',
            }}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
