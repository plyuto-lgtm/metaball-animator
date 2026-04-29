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
      class="modal-backdrop"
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
        class="modal-panel"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 620, maxWidth: 'calc(100vw - 48px)',
          maxHeight: 'calc(100vh - 48px)',
          background: 'var(--bg-panel)',
          border: '0.5px solid var(--outline-panel)',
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

/** Light / Auto / Dark picker — three stacked rows styled like regular
 *  dropdown items. Shared between the Settings modal and the toolbar
 *  dropdown; `onSelect` lets the caller close the dropdown after a pick. */
export function AppearanceGrid({ onSelect }: { onSelect?: () => void }) {
  const choice = themeChoice.value;
  const pick = (t: ThemeChoice) => () => { setTheme(t); onSelect?.(); };

  const options: { value: ThemeChoice; label: string }[] = [
    { value: 'light', label: 'Light' },
    { value: 'auto',  label: 'Auto'  },
    { value: 'dark',  label: 'Dark'  },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      {options.map(opt => {
        const selected = choice === opt.value;
        return (
          <button
            key={opt.value}
            class={`dropdown-item ${selected ? 'active' : ''}`}
            onClick={pick(opt.value)}
          >
            {opt.label}
          </button>
        );
      })}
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


// Unused for now, but keeps the type from being "pruned" by bundlers that tree-shake heavily
export type { ThemeChoice };
