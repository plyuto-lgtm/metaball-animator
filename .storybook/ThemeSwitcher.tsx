import { useState } from 'preact/hooks';

/** Per-story theme view.
 *
 *  Wraps the story in a single `data-theme`-scoped surface with a small
 *  floating segmented toggle pinned to the bottom-right corner. The
 *  toggle is itself dark-themed so it stays legible against either
 *  palette without re-tinting.
 */
export function ThemeSwitcher({ children }: { children: any }) {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  return (
    <div
      data-theme={theme}
      style={{
        position: 'relative',
        minHeight: '100vh',
        background: 'var(--bg)',
        color: 'var(--text)',
        padding: '80px',
        boxSizing: 'border-box',
      }}
    >
      {children}
      <FloatingToggle theme={theme} onChange={setTheme} />
    </div>
  );
}

function FloatingToggle({
  theme,
  onChange,
}: {
  theme: 'dark' | 'light';
  onChange: (t: 'dark' | 'light') => void;
}) {
  const opts: { id: 'dark' | 'light'; label: string }[] = [
    { id: 'dark', label: 'Dark' },
    { id: 'light', label: 'Light' },
  ];

  return (
    <div
      data-theme="dark"
      role="tablist"
      aria-label="Theme"
      style={{
        position: 'fixed',
        bottom: 20,
        right: 20,
        display: 'inline-flex',
        gap: 2,
        padding: 3,
        background: 'var(--bg-panel-glass)',
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
        border: '0.5px solid var(--outline-panel)',
        borderRadius: 6,
        boxShadow: 'var(--shadow-popover)',
        fontFamily: "'DM Mono', monospace",
        zIndex: 10000,
      }}
    >
      {opts.map((o) => {
        const active = theme === o.id;
        return (
          <button
            key={o.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o.id)}
            style={{
              border: 'none',
              background: active ? 'var(--accent-dim)' : 'transparent',
              color: active ? 'var(--accent)' : 'var(--text)',
              padding: '5px 12px',
              borderRadius: 4,
              fontFamily: 'inherit',
              fontSize: 'var(--fs-sm)',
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
