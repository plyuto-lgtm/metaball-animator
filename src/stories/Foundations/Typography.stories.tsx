import type { Meta, StoryObj } from '@storybook/preact-vite';

const scale = [
  { name: 'xs', token: '--fs-xs', size: '9px', use: 'Frame display ticks, sub-labels' },
  { name: 'sm', token: '--fs-sm', size: '10px', use: 'Section eyebrows, input labels' },
  { name: 'md', token: '--fs-md', size: '11px', use: 'Body text, button labels' },
  { name: 'lg', token: '--fs-lg', size: '13px', use: 'Toolbar project name' },
  { name: 'xl', token: '--fs-xl', size: '16px', use: 'Modal titles' },
];

function Typography() {
  return (
    <div class="sb-section" style={{ maxWidth: 920 }}>
      <span class="sb-eyebrow">Foundations · Typography</span>
      <h2 class="sb-title">Two faces. One for working, one for naming.</h2>
      <p class="sb-text">
        <strong style={{ color: 'var(--text-bright)' }}>DM Mono</strong> carries
        every functional surface — its even rhythm keeps numeric values legible
        as they tick during scrub. <strong style={{ color: 'var(--text-bright)' }}>Instrument Serif</strong> is
        reserved for documentation headlines and identity moments; never inside
        the app chrome.
      </p>

      <div class="sb-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <span class="sb-eyebrow">Body — DM Mono 400</span>
        <div style={{ fontFamily: "'DM Mono', monospace", color: 'var(--text-bright)', fontSize: 14, lineHeight: 1.6 }}>
          The quick brown fox jumps over the lazy dog. 0123456789 — &lt;/&gt; =&gt;
        </div>
      </div>

      <div class="sb-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <span class="sb-eyebrow">Display — Instrument Serif</span>
        <div style={{ fontFamily: "'Instrument Serif', serif", color: 'var(--text-bright)', fontSize: 36, lineHeight: 1.05 }}>
          Bend the frame.
        </div>
        <div style={{ fontFamily: "'Instrument Serif', serif", color: 'var(--text)', fontSize: 22, lineHeight: 1.15, fontStyle: 'italic' }}>
          Hold the rhythm.
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <span class="sb-eyebrow">Scale</span>
        <div class="sb-grid" style={{ gridTemplateColumns: '1fr' }}>
          {scale.map((s) => (
            <div key={s.token} class="sb-card" style={{ display: 'grid', gridTemplateColumns: '80px 80px 1fr auto', gap: 16, alignItems: 'baseline' }}>
              <span class="sb-mono" style={{ color: 'var(--text-dim)' }}>{s.token}</span>
              <span class="sb-mono" style={{ color: 'var(--text-dim)' }}>{s.size}</span>
              <span style={{ fontFamily: "'DM Mono', monospace", fontSize: s.size, color: 'var(--text-bright)' }}>
                THE QUICK BROWN FOX 0123
              </span>
              <span class="sb-mono" style={{ color: 'var(--text-dim)' }}>{s.use}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

const meta: Meta = {
  title: 'Design System/Foundations/Typography',
  parameters: { layout: 'fullscreen' },
  render: () => <Typography />,
};
export default meta;

export const Scale: StoryObj = {};
