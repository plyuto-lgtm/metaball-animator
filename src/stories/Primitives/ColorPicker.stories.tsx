import type { Meta, StoryObj } from '@storybook/preact-vite';
import { useState } from 'preact/hooks';
import { UIColorPicker } from '../../components/UI';

const meta: Meta<typeof UIColorPicker> = {
  title: 'Primitives/ColorPicker',
  component: UIColorPicker,
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'A 24 × 24 swatch that opens a popover over the canvas. Built on react-colorful; theme-aware via the panel background tokens. Click the chip to open.',
      },
    },
  },
};
export default meta;

type Story = StoryObj<typeof UIColorPicker>;

export const Basic: Story = {
  render: () => {
    const [c, setC] = useState('#FFCFA6');
    return (
      <div style={{ padding: 24, display: 'flex', alignItems: 'center', gap: 16 }}>
        <UIColorPicker color={c} onChange={setC} />
        <span style={{ fontFamily: "'DM Mono', monospace", color: 'var(--text-bright)' }}>{c}</span>
      </div>
    );
  },
};
