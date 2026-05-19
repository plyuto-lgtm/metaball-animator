import type { Meta, StoryObj } from '@storybook/preact-vite';

function Overview() {
  return (
    <div class="sb-section" style={{ maxWidth: 760 }}>
      <span class="sb-eyebrow">Metaballer · Design System</span>
      <h1 class="sb-title">A monospace instrument panel for shaping motion.</h1>
      <p class="sb-text">
        The interface borrows from DAWs and motion editors more than from web SaaS.
        Dense, monospaced, dark by default — every control reads as a tool, not a
        decoration. Color is reserved: a single orange accent carries selection and
        intent; everything else lives in greys.
      </p>
      <p class="sb-text">
        These pages document the tokens, primitives and composed panels that power
        the app. Every story here imports the live CSS from <code class="sb-mono">src/styles</code> —
        what you see is what ships.
      </p>

      <div class="sb-card" style={{ marginTop: 8 }}>
        <span class="sb-eyebrow" style={{ display: 'block', marginBottom: 6 }}>Stack</span>
        <span class="sb-mono">Preact · @preact/signals · Vite 8 · Iconoir · DM Mono / Instrument Serif</span>
      </div>

      <div class="sb-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
        <Section title="Foundations" body="Tokens — color, type, spacing, motion, shadow, icons." />
        <Section title="Primitives" body="UIButton, UIInput, UIToggle, UISlider, UIColorPicker, UISectionHeader, HintIcon." />
        <Section title="Panels" body="Composed app surfaces — Toolbar, PlaybackControls, LayerList." />
        <Section title="Modals" body="Settings, Shortcuts." />
      </div>

      <div class="sb-card">
        <span class="sb-eyebrow" style={{ display: 'block', marginBottom: 6 }}>Theming</span>
        <span class="sb-mono" style={{ color: 'var(--text)' }}>
          Switch theme from the toolbar — every story re-renders against
          <code class="sb-mono"> data-theme="light" </code> and
          <code class="sb-mono"> "dark" </code>. Tokens flip via CSS variables; no
          component branches on theme.
        </span>
      </div>
    </div>
  );
}

function Section({ title, body }: { title: string; body: string }) {
  return (
    <div class="sb-card">
      <span class="sb-eyebrow" style={{ display: 'block', marginBottom: 6 }}>{title}</span>
      <span class="sb-mono" style={{ color: 'var(--text)' }}>{body}</span>
    </div>
  );
}

const meta: Meta = {
  title: 'Design System/Foundations/Overview',
  parameters: { layout: 'fullscreen' },
  render: () => <Overview />,
};
export default meta;

export const Welcome: StoryObj = {};
