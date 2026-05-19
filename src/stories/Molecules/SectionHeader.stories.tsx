import type { Meta, StoryObj } from '@storybook/preact-vite';
import { useState } from 'preact/hooks';
import { UISectionHeader, UISlider } from '../../components/UI';

const meta: Meta<typeof UISectionHeader> = {
  title: 'Design System/Molecules/SectionHeader',
  component: UISectionHeader,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Uppercase eyebrow label that sticks to the top of a scrolling panel. Optional collapse chevron and trailing badge.',
      },
    },
  },
  args: { title: 'Layer' },
};
export default meta;

type Story = StoryObj<typeof UISectionHeader>;

const Frame = ({ children }: { children: any }) => (
  <div
    style={{
      width: 280,
      background: 'var(--bg-panel)',
      border: '1px solid var(--border)',
      borderRadius: 6,
      overflow: 'hidden',
    }}
  >
    {children}
  </div>
);

/** Interactive playground. */
export const Default: Story = {
  render: (args) => (
    <Frame>
      <UISectionHeader {...args} />
      <div style={{ padding: 12, color: 'var(--text-dim)', fontFamily: "'DM Mono', monospace" }}>panel content…</div>
    </Frame>
  ),
};

/** Plain, with badge, and collapsible — the three configurations the
 *  app actually uses. */
export const Variants: Story = {
  parameters: { controls: { disable: true } },
  render: () => (
    <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
      <Frame>
        <UISectionHeader title="Plain" />
        <div style={{ padding: 12, color: 'var(--text-dim)', fontFamily: "'DM Mono', monospace" }}>panel content…</div>
      </Frame>
      <Frame>
        <UISectionHeader title="With badge" badge={<span style={{ color: 'var(--text-dim)', fontSize: 10 }}>4 pairs</span>} />
        <div style={{ padding: 12, color: 'var(--text-dim)', fontFamily: "'DM Mono', monospace" }}>panel content…</div>
      </Frame>
      <CollapsibleExample />
    </div>
  ),
};

function CollapsibleExample() {
  const [open, setOpen] = useState(true);
  const [v, setV] = useState(0.6);
  return (
    <Frame>
      <UISectionHeader
        title="Collapsible"
        collapsible
        collapsed={!open}
        onToggle={() => setOpen((o) => !o)}
        badge={<span style={{ color: 'var(--text-dim)', fontSize: 10 }}>4 pairs</span>}
      />
      {open && (
        <div style={{ padding: 12 }}>
          <UISlider label="Strength" min={0} max={1} step={0.01} value={v} defaultValue={0.5} onChange={setV} fmt={(x) => x.toFixed(2)} />
        </div>
      )}
    </Frame>
  );
}
