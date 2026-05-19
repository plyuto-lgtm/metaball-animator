import type { Meta, StoryObj } from '@storybook/preact-vite';
import { HintIcon } from '../../components/UI';

const meta: Meta<typeof HintIcon> = {
  title: 'Primitives/HintIcon',
  component: HintIcon,
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'A 10×10 info dot that reveals a custom tooltip on hover. Trails labels that need disambiguation without bloating the row.',
      },
    },
  },
};
export default meta;

type Story = StoryObj<typeof HintIcon>;

export const Basic: Story = {
  render: () => (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: 16 }}>
      <span style={{ color: 'var(--text-dim)', fontSize: 'var(--fs-sm)', textTransform: 'uppercase', letterSpacing: '0.5px', fontFamily: "'DM Mono', monospace" }}>
        Break dist.
      </span>
      <HintIcon text="Distance (in px) at which the metaball connection breaks." />
    </div>
  ),
};
