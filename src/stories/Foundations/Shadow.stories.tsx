import type { Meta, StoryObj } from '@storybook/preact-vite';

const shadows = [
  { token: '--shadow-panel', use: 'Modals, sidebar drawers' },
  { token: '--shadow-popover', use: 'Tooltips, dropdown menus, easing popover' },
];

function Shadows() {
  return (
    <div class="sb-section" style={{ maxWidth: 920 }}>
      <span class="sb-eyebrow">Foundations · Shadow</span>
      <h2 class="sb-title">Two elevations. Both narrative.</h2>
      <p class="sb-text">
        Shadows flip alpha + blur per theme — dark mode reads with a deeper drop,
        light mode trims it back so panels don&apos;t look <em>&quot;dropped from a mile up&quot;</em>.
      </p>

      <div class="sb-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 24 }}>
        {shadows.map((s) => (
          <div key={s.token} style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: 40, background: 'var(--bg)' }}>
            <div
              style={{
                height: 120,
                background: 'var(--bg-panel)',
                borderRadius: 8,
                border: '1px solid var(--border)',
                boxShadow: `var(${s.token})`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--text-bright)',
                fontFamily: "'DM Mono', monospace",
                fontSize: 'var(--fs-md)',
                textTransform: 'uppercase',
                letterSpacing: '0.5px',
              }}
            >
              {s.token}
            </div>
            <span class="sb-mono" style={{ color: 'var(--text-dim)' }}>{s.use}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

const meta: Meta = {
  title: 'Design System/Foundations/Shadow',
  parameters: { layout: 'fullscreen' },
  render: () => <Shadows />,
};
export default meta;

export const Elevation: StoryObj = {};
