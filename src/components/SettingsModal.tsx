import { useEffect } from 'preact/hooks';
import { Xmark } from 'iconoir-react';
import { themeChoice, setTheme, type ThemeChoice } from '../model/theme';

interface Props {
  onClose: () => void;
}

export function SettingsModal({ onClose }: Props) {
  // Close on Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0,
        background: 'rgba(0,0,0,0.45)',
        backdropFilter: 'blur(4px)',
        WebkitBackdropFilter: 'blur(4px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        zIndex: 1000,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 620, maxWidth: 'calc(100vw - 48px)',
          maxHeight: 'calc(100vh - 48px)',
          background: 'var(--bg-panel)',
          border: '1px solid var(--border)',
          borderRadius: 10,
          boxShadow: 'var(--shadow-panel)',
          overflow: 'hidden',
          display: 'flex', flexDirection: 'column',
        }}
      >
        {/* Header */}
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '16px 20px',
          borderBottom: '1px solid var(--border)',
        }}>
          <span style={{
            fontSize: 'var(--fs-lg)', color: 'var(--text-bright)',
            textTransform: 'uppercase', letterSpacing: '0.8px',
          }}>
            Settings
          </span>
          <button
            onClick={onClose}
            title="Close"
            style={{
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              width: 28, height: 28, borderRadius: 4,
              color: 'var(--text-dim)', background: 'transparent', border: 'none',
              cursor: 'pointer',
            }}
            onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.background = 'var(--fg-a-06)'; }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.background = 'transparent'; }}
          >
            <Xmark width={18} height={18} />
          </button>
        </div>

        {/* Body */}
        <div style={{
          padding: '20px', overflowY: 'auto',
          display: 'flex', flexDirection: 'column', gap: 24,
        }}>
          <AppearanceSection />
        </div>
      </div>
    </div>
  );
}

function AppearanceSection() {
  return (
    <div>
      <SectionHeading title="Appearance" />
      <SubLabel label="Color mode" />
      <AppearanceGrid onSelect={() => {}} />
    </div>
  );
}

/** The 3-card Light / Auto / Dark picker — shared between the modal
 *  and the toolbar dropdown. Caller can pass `onSelect` to react to a
 *  click (e.g. close the dropdown). */
export function AppearanceGrid({ onSelect }: { onSelect?: () => void }) {
  const choice = themeChoice.value;
  const pick = (t: ThemeChoice) => () => { setTheme(t); onSelect?.(); };
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
      <ThemeCard variant="light"  label="Light" selected={choice === 'light'} onSelect={pick('light')} />
      <ThemeCard variant="auto"   label="Auto"  selected={choice === 'auto'}  onSelect={pick('auto')} />
      <ThemeCard variant="dark"   label="Dark"  selected={choice === 'dark'}  onSelect={pick('dark')} />
    </div>
  );
}

function SectionHeading({ title }: { title: string }) {
  return (
    <div style={{
      fontSize: 'var(--fs-lg)', color: 'var(--text-bright)',
      textTransform: 'uppercase', letterSpacing: '0.8px',
      marginBottom: 14,
    }}>{title}</div>
  );
}

function SubLabel({ label }: { label: string }) {
  return (
    <div style={{
      fontSize: 'var(--fs-sm)', color: 'var(--text-dim)',
      textTransform: 'uppercase', letterSpacing: '0.8px',
      marginBottom: 10,
    }}>{label}</div>
  );
}

/** One of the three selectable cards in the Appearance picker.
 *  Renders a miniature preview with a toolbar and a few rows so the
 *  theme change is intuitive, then a label underneath. */
function ThemeCard({ variant, label, selected, onSelect }: {
  variant: 'light' | 'dark' | 'auto';
  label: string;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      onClick={onSelect}
      style={{
        display: 'flex', flexDirection: 'column', alignItems: 'stretch',
        gap: 8, padding: 0,
        background: 'transparent',
        border: 'none',
        cursor: 'pointer',
        textAlign: 'left',
      }}
    >
      <div style={{
        position: 'relative',
        width: '100%', aspectRatio: '16 / 10',
        borderRadius: 8,
        border: `2px solid ${selected ? 'var(--accent)' : 'var(--border)'}`,
        overflow: 'hidden',
        transition: 'border-color 0.15s',
      }}>
        <ThemePreview variant={variant} />
        {selected && (
          <div style={{
            position: 'absolute', top: 6, right: 6,
            width: 14, height: 14, borderRadius: '50%',
            background: 'var(--accent)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: '#fff', fontSize: 9, fontWeight: 700,
          }}>✓</div>
        )}
      </div>
      <span style={{
        fontSize: 'var(--fs-md)',
        color: selected ? 'var(--text-bright)' : 'var(--text)',
        textTransform: 'uppercase', letterSpacing: '0.5px',
      }}>{label}</span>
    </button>
  );
}

/** Fixed miniature of the chosen theme, independent of the current theme.
 *  Auto splits diagonally — half light, half dark. */
function ThemePreview({ variant }: { variant: 'light' | 'dark' | 'auto' }) {
  if (variant === 'auto') {
    // Both halves need `position: relative` so each nested preview's
    // `position: absolute` anchors to its half — otherwise one side ends up
    // clipped from a full-width preview while the other is contained, and
    // the two halves no longer look like the same illustration split down
    // the middle.
    const halfStyle = { width: '50%', overflow: 'hidden', position: 'relative' as const };
    return (
      <div style={{ position: 'absolute', inset: 0, display: 'flex' }}>
        <div style={halfStyle}>
          <ThemePreview variant="light" />
        </div>
        <div style={halfStyle}>
          <ThemePreview variant="dark" />
        </div>
      </div>
    );
  }

  const light = variant === 'light';
  // Preview backgrounds use slightly lifted tones — the goal is a friendly
  // miniature, not a faithful replica of the full app palette. Pitch-black
  // on dark reads as aggressive at this size.
  const bg       = light ? '#f6f5f2' : '#1e1e22';
  const panel    = light ? '#ffffff' : '#2a2a30';
  const border   = light ? 'rgba(0,0,0,0.10)' : 'rgba(255,255,255,0.10)';
  // Blob fill reads as "the thing being animated". Medium-warm tones on both
  // themes — avoid stark black on white (reads as text) and avoid bright
  // cream on dark (reads as glare). Aim for a comfortable mid-contrast.
  const blob     = light ? '#8c877f' : '#a8a399';
  const dim      = light ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.10)';
  const dimmer   = light ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.05)';
  const accent   = '#ff6b35';

  // Unique filter id per variant so multiple previews don't collide.
  const gooId = `goo-${variant}`;

  return (
    <div style={{ position: 'absolute', inset: 0, background: bg, padding: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
      {/* Fake toolbar */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 4,
        height: 14, padding: '0 4px',
        background: panel, borderRadius: 3,
        border: `1px solid ${border}`,
      }}>
        <div style={{ width: 20, height: 6, background: accent, borderRadius: 1 }} />
        <div style={{ flex: 1 }} />
        <div style={{ width: 10, height: 6, background: dim, borderRadius: 1 }} />
        <div style={{ width: 6, height: 6, background: dim, borderRadius: 1 }} />
      </div>

      {/* Body with two circles merged by a goo filter — a real metaball silhouette */}
      <div style={{
        flex: 1,
        border: `1px solid ${border}`, borderRadius: 3,
        background: panel,
        position: 'relative', overflow: 'hidden',
      }}>
        <svg
          viewBox="0 0 100 60"
          preserveAspectRatio="xMidYMid meet"
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
        >
          <defs>
            <filter id={gooId} x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur in="SourceGraphic" stdDeviation="1.6" result="b" />
              <feColorMatrix
                in="b"
                mode="matrix"
                values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 24 -10"
              />
            </filter>
          </defs>
          <g filter={`url(#${gooId})`} fill={blob}>
            <circle cx="42" cy="31" r="13" />
            <circle cx="64" cy="34" r="8" />
          </g>
        </svg>
      </div>

      {/* Fake timeline strip */}
      <div style={{
        height: 10, background: dimmer, borderRadius: 2,
        display: 'flex', alignItems: 'center', padding: '0 3px', gap: 3,
      }}>
        <div style={{ width: 4, height: 4, background: accent, borderRadius: '50%' }} />
        <div style={{ width: 4, height: 4, background: dim, borderRadius: '50%' }} />
        <div style={{ width: 4, height: 4, background: dim, borderRadius: '50%' }} />
        <div style={{ flex: 1 }} />
      </div>
    </div>
  );
}

// Unused for now, but keeps the type from being "pruned" by bundlers that tree-shake heavily
export type { ThemeChoice };
