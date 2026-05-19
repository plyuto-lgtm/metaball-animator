import type { Meta, StoryObj } from '@storybook/preact-vite';
import { useState } from 'preact/hooks';
import { UISectionHeader, UISlider } from '../../components/UI';

const meta: Meta<typeof UISectionHeader> = {
  title: 'Primitives/SectionHeader',
  component: UISectionHeader,
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'Uppercase eyebrow label that sticks to the top of a scrolling panel. Optional collapse chevron and trailing badge.',
      },
    },
  },
};
export default meta;

type Story = StoryObj<typeof UISectionHeader>;

export const Plain: Story = {
  render: () => (
    <div style={{ width: 280, background: 'var(--bg-panel)', border: '1px solid var(--border)', borderRadius: 6, padding: 0, overflow: 'hidden' }}>
      <UISectionHeader title="Layer" />
      <div style={{ padding: 12, color: 'var(--text-dim)', fontFamily: "'DM Mono', monospace" }}>panel content…</div>
    </div>
  ),
};

export const Collapsible: Story = {
  render: () => {
    const [open, setOpen] = useState(true);
    const [v, setV] = useState(0.6);
    return (
      <div style={{ width: 280, background: 'var(--bg-panel)', border: '1px solid var(--border)', borderRadius: 6, padding: 0, overflow: 'hidden' }}>
        <UISectionHeader
          title="Connection"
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
      </div>
    );
  },
};
