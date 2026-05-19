import type { Meta, StoryObj } from '@storybook/preact-vite';

const layout = [
  { token: '--toolbar-height', value: '40px', use: 'Top toolbar fixed height' },
  { token: '--timeline-height', value: '260px', use: 'Bottom timeline default height (resizable)' },
  { token: '--layer-sidebar-width', value: '240px', use: 'Left layer sidebar fixed width' },
];

const buttons = [
  { token: '--btn-sm', value: '24px' },
  { token: '--btn-md', value: '28px' },
  { token: '--btn-lg', value: '32px' },
];

function Spacing() {
  return (
    <div class="sb-section" style={{ maxWidth: 920 }}>
      <span class="sb-eyebrow">Foundations · Spacing</span>
      <h2 class="sb-title">Density first. Rhythm in 4s.</h2>
      <p class="sb-text">
        Panel padding is 12px, internal stacks 12px, label gaps 6px, input gaps
        3px. Buttons follow a 24 / 28 / 32 ladder. Anything outside this rhythm
        is a smell — most likely a hardcoded value waiting to be tokenised.
      </p>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <span class="sb-eyebrow">Layout regions</span>
        <div class="sb-grid" style={{ gridTemplateColumns: '1fr' }}>
          {layout.map((l) => (
            <div key={l.token} class="sb-card" style={{ display: 'grid', gridTemplateColumns: '180px 80px 1fr', gap: 16, alignItems: 'center' }}>
              <span class="sb-mono" style={{ color: 'var(--text-dim)' }}>{l.token}</span>
              <span class="sb-mono">{l.value}</span>
              <span class="sb-mono" style={{ color: 'var(--text-dim)' }}>{l.use}</span>
            </div>
          ))}
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <span class="sb-eyebrow">Button sizes</span>
        <div class="sb-card" style={{ display: 'flex', gap: 24, alignItems: 'flex-end' }}>
          {buttons.map((b) => (
            <div key={b.token} style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'center' }}>
              <div
                style={{
                  width: b.value,
                  height: b.value,
                  background: 'var(--fg-a-06)',
                  border: '1px solid var(--border)',
                  borderRadius: 4,
                }}
              />
              <span class="sb-mono" style={{ color: 'var(--text-dim)' }}>{b.token}</span>
              <span class="sb-mono">{b.value}</span>
            </div>
          ))}
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <span class="sb-eyebrow">Stack rhythm</span>
        <div class="sb-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {[12, 8, 6, 4, 3].map((n) => (
            <div key={n} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span class="sb-mono" style={{ width: 40, color: 'var(--text-dim)' }}>{n}px</span>
              <div style={{ height: 8, width: n * 12, background: 'var(--accent)', borderRadius: 2 }} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

const meta: Meta = {
  title: 'Design System/Foundations/Spacing',
  parameters: { layout: 'fullscreen' },
  render: () => <Spacing />,
};
export default meta;

export const Tokens: StoryObj = {};
