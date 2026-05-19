import type { Meta, StoryObj } from '@storybook/preact-vite';
import { useState } from 'preact/hooks';
import { UIInput } from '../../components/UI';

const meta: Meta<typeof UIInput> = {
  title: 'Primitives/Input',
  component: UIInput,
  parameters: {
    docs: {
      description: {
        component:
          '`UIInput` supports number and text. Number mode honours shift+arrow for accelerated nudges (`shiftStep`, default 10), clamps to `min/max`, and rounds to 2 decimals on display.',
      },
    },
  },
};
export default meta;

type Story = StoryObj<typeof UIInput>;

export const Number: Story = {
  render: () => {
    const [v, setV] = useState(120);
    return <UIInput label="Frame" value={v} onChange={setV} min={0} max={300} />;
  },
};

export const Text: Story = {
  render: () => {
    const [v, setV] = useState('Untitled');
    return <UIInput label="Name" value={v} type="text" onChange={setV} />;
  },
};

export const Inline: Story = {
  parameters: { docs: { description: { story: 'Compact inline mode — label and field sit on a single row. Used inside dense rows like the keyframe editor.' } } },
  render: () => {
    const [x, setX] = useState(400);
    const [y, setY] = useState(300);
    return (
      <div style={{ display: 'flex', gap: 16, padding: 14, background: 'var(--bg-panel)', border: '1px solid var(--border)', borderRadius: 6 }}>
        <UIInput label="X" value={x} onChange={setX} inline />
        <UIInput label="Y" value={y} onChange={setY} inline />
      </div>
    );
  },
};

export const Stack: Story = {
  render: () => {
    const [w, setW] = useState(800);
    const [h, setH] = useState(600);
    return (
      <div style={{ display: 'flex', gap: 12, padding: 14, background: 'var(--bg-panel)', border: '1px solid var(--border)', borderRadius: 6 }}>
        <UIInput label="Width" value={w} onChange={setW} min={1} />
        <UIInput label="Height" value={h} onChange={setH} min={1} />
      </div>
    );
  },
};
