import { themeChoice, setTheme, type ThemeChoice } from '../model/theme';
import { UIModal, UISectionTitle } from './UI';

interface Props {
  onClose: () => void;
}

export function SettingsModal({ onClose }: Props) {
  return (
    <UIModal
      onClose={onClose}
      title="Settings"
      width={620}
      showCloseButton
      bodyPadding={20}
      zIndex={1000}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
        <AppearanceSection />
      </div>
    </UIModal>
  );
}

function AppearanceSection() {
  return (
    <div>
      <UISectionTitle title="Appearance" />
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
