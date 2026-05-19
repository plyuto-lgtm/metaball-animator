import type { Meta, StoryObj } from '@storybook/preact-vite';
import { useState } from 'preact/hooks';
import { UIToggle } from '../../components/UI';

const meta: Meta<typeof UIToggle> = {
  title: 'Primitives/Toggle',
  component: UIToggle,
  parameters: {
    docs: {
      description: {
        component:
          'A 26 × 16 switch with a sliding 12px knob. Fixed dimensions so rows containing one don\'t reflow as the value flips.',
      },
    },
  },
};
export default meta;

type Story = StoryObj<typeof UIToggle>;

export const Interactive: Story = {
  render: () => {
    const [on, setOn] = useState(true);
    return <UIToggle checked={on} onChange={setOn} />;
  },
};

export const InRow: Story = {
  parameters: { docs: { description: { story: 'Reads as the trailing affordance in a dropdown row.' } } },
  render: () => {
    const [snap, setSnap] = useState(true);
    const [debug, setDebug] = useState(false);
    return (
      <div style={{ width: 240, background: 'var(--bg-panel)', border: '1px solid var(--border)', borderRadius: 6, overflow: 'hidden' }}>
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

export const Disabled: Story = {
  render: () => <UIToggle checked={true} disabled onChange={() => {}} />,
};
