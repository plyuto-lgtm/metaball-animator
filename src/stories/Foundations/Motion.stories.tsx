import type { Meta, StoryObj } from '@storybook/preact-vite';
import { useState } from 'preact/hooks';

const durations = [
  { token: '--dur-press', value: '120ms', use: 'Button press / hover background' },
  { token: '--dur-fast', value: '160ms', use: 'Tooltip, popover entry' },
  { token: '--dur-base', value: '200ms', use: 'Dropdown reveal, panel snap' },
];

const eases = [
  { token: '--ease-out', value: 'cubic-bezier(0.23, 1, 0.32, 1)', use: 'One-shot fast-start curve. Hover, popover entry, micro-feedback.' },
  { token: '--ease-in-out', value: 'cubic-bezier(0.77, 0, 0.175, 1)', use: 'Balanced curve for on-screen motion in both directions.' },
  { token: '--ease-drawer', value: 'cubic-bezier(0.32, 0.72, 0, 1)', use: 'iOS-style guided motion for drawers / sheets.' },
];

function PressDemo({ duration, ease, label }: { duration: string; ease: string; label: string }) {
  const [pressed, setPressed] = useState(false);
  return (
    <button
      class="ui-btn"
      onMouseDown={() => setPressed(true)}
      onMouseUp={() => setPressed(false)}
      onMouseLeave={() => setPressed(false)}
      style={{
        height: 32,
        padding: '0 16px',
        background: pressed ? 'var(--accent-dim)' : 'var(--fg-a-06)',
        border: '1px solid var(--border)',
        borderRadius: 4,
        color: 'var(--text-bright)',
        fontFamily: "'DM Mono', monospace",
        fontSize: 'var(--fs-md)',
        textTransform: 'uppercase',
        letterSpacing: '0.5px',
        cursor: 'pointer',
        transform: pressed ? 'scale(0.97)' : 'scale(1)',
        transition: `background ${duration} ${ease}, transform ${duration} ${ease}`,
      }}
    >
      {label}
    </button>
  );
}

function Motion() {
  return (
    <div class="sb-section" style={{ maxWidth: 920 }}>
      <span class="sb-eyebrow">Foundations · Motion</span>
      <h2 class="sb-title">Motion is a tool, not a flourish.</h2>
      <p class="sb-text">
        Custom cubic-béziers, not the stock <code class="sb-mono">ease</code>
        keywords — those feel weak on UI. Every transition stays under 300ms.
        Reduced-motion users get opacity-only fades.
      </p>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <span class="sb-eyebrow">Durations</span>
        <div class="sb-grid" style={{ gridTemplateColumns: '1fr' }}>
          {durations.map((d) => (
            <div key={d.token} class="sb-card" style={{ display: 'grid', gridTemplateColumns: '160px 80px 1fr', gap: 16, alignItems: 'center' }}>
              <span class="sb-mono" style={{ color: 'var(--text-dim)' }}>{d.token}</span>
              <span class="sb-mono">{d.value}</span>
              <span class="sb-mono" style={{ color: 'var(--text-dim)' }}>{d.use}</span>
            </div>
          ))}
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <span class="sb-eyebrow">Easings — press a button to feel the curve</span>
        <div class="sb-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))' }}>
          {eases.map((e) => (
            <div key={e.token} class="sb-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <span class="sb-mono" style={{ color: 'var(--text-bright)' }}>{e.token}</span>
              <span class="sb-mono" style={{ color: 'var(--text-dim)', fontSize: 10 }}>{e.value}</span>
              <span class="sb-mono" style={{ color: 'var(--text-dim)' }}>{e.use}</span>
              <PressDemo duration="220ms" ease={`var(${e.token})`} label="press" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

const meta: Meta = {
  title: 'Design System/Foundations/Motion',
  parameters: { layout: 'fullscreen' },
  render: () => <Motion />,
};
export default meta;

export const Curves: StoryObj = {};
