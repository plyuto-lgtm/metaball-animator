import type { Meta, StoryObj } from '@storybook/preact-vite';
import { useState } from 'preact/hooks';
import { UIToggle } from '../../components/UI';

const meta: Meta<typeof UIToggle> = {
  title: 'Design System/Atoms/Toggle',
  component: UIToggle,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'A 26 × 16 switch with a sliding 12px knob. Fixed dimensions so rows containing one don\'t reflow as the value flips.',
      },
    },
  },
  args: { checked: true, onChange: () => {} },
};
export default meta;

type Story = StoryObj<typeof UIToggle>;

/** Interactive playground. */
export const Default: Story = {
  render: () => {
    const [on, setOn] = useState(true);
    return <UIToggle checked={on} onChange={setOn} />;
  },
};

/** Two sizes — sm for dense dropdown rows, md for body-sized labels. */
export const Sizes: Story = {
  parameters: { controls: { disable: true } },
  render: () => (
    <div style={{ display: 'flex', gap: 'var(--sp-8)', alignItems: 'center' }}>
      <UIToggle size="sm" checked={true} onChange={() => {}} />
      <UIToggle size="md" checked={true} onChange={() => {}} />
    </div>
  ),
};

/** Off / on / disabled — every state side by side. */
export const States: Story = {
  parameters: { controls: { disable: true } },
  render: () => (
    <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
      <UIToggle checked={false} onChange={() => {}} />
      <UIToggle checked={true} onChange={() => {}} />
      <UIToggle checked={true} disabled onChange={() => {}} />
    </div>
  ),
};

/** Where the toggle actually lives — as the trailing affordance in a
 *  settings dropdown row. */
export const InContext: Story = {
  parameters: { controls: { disable: true } },
  render: () => {
    const [snap, setSnap] = useState(true);
    const [debug, setDebug] = useState(false);
    return (
      <div
        style={{
          width: 240,
          background: 'var(--bg-panel)',
          border: '1px solid var(--border)',
          borderRadius: 6,
          overflow: 'hidden',
        }}
      >
        {[
          { label: 'Snap to pixel', on: snap, set: setSnap },
          { label: 'Show debug overlay', on: debug, set: setDebug },
        ].map((r) => (
          <div
            key={r.label}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '8px 10px',
              borderBottom: '1px solid var(--border)',
              color: 'var(--text-bright)',
              fontSize: 'var(--fs-md)',
              fontFamily: "'DM Mono', monospace",
            }}
          >
            <span>{r.label}</span>
            <UIToggle checked={r.on} onChange={r.set} />
          </div>
        ))}
      </div>
    );
  },
};
