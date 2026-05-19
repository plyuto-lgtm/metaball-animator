import type { Meta, StoryObj } from '@storybook/preact-vite';
import { useState } from 'preact/hooks';
import { UIInput } from '../../components/UI';

const meta: Meta<typeof UIInput> = {
  title: 'Design System/Atoms/Input',
  component: UIInput,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          '`UIInput` supports number and text. Number mode honours shift+arrow for accelerated nudges (`shiftStep`, default 10), clamps to `min/max`, and rounds to 2 decimals on display.',
      },
    },
  },
  args: { label: 'Label', value: 0, onChange: () => {} },
};
export default meta;

type Story = StoryObj<typeof UIInput>;

/** Interactive playground — type, scrub, shift+arrow. */
export const Default: Story = {
  render: () => {
    const [v, setV] = useState<number>(120);
    return <UIInput label="Frame" value={v} onChange={setV} min={0} max={300} />;
  },
};

/** All three sizes side by side — matches the button ladder minus 4px
 *  so an input next to a button reads as the same row. */
export const Sizes: Story = {
  parameters: { controls: { disable: true } },
  render: () => {
    const [a, setA] = useState<number>(20);
    const [b, setB] = useState<number>(24);
    const [c, setC] = useState<number>(28);
    return (
      <div style={{ display: 'flex', gap: 'var(--sp-8)', alignItems: 'flex-end' }}>
        <UIInput label="sm" size="sm" value={a} onChange={setA} />
        <UIInput label="md" size="md" value={b} onChange={setB} />
        <UIInput label="lg" size="lg" value={c} onChange={setC} />
      </div>
    );
  },
};

/** Number vs text — the two `type` modes side by side. */
export const Variants: Story = {
  parameters: { controls: { disable: true } },
  render: () => {
    const [n, setN] = useState<number>(56);
    const [s, setS] = useState<string>('Untitled');
    return (
      <div style={{ display: 'flex', gap: 16 }}>
        <UIInput label="Number" value={n} onChange={setN} />
        <UIInput label="Text" value={s} type="text" onChange={setS} />
      </div>
    );
  },
};

/** Stacked (default) vs inline layout — the two ways labels attach. */
export const Layouts: Story = {
  parameters: { controls: { disable: true } },
  render: () => {
    const [w, setW] = useState<number>(800);
    const [h, setH] = useState<number>(600);
    const [x, setX] = useState<number>(400);
    const [y, setY] = useState<number>(300);
    return (
      <div style={{ display: 'flex', gap: 24, alignItems: 'flex-start' }}>
        <div
          style={{
            display: 'flex',
            gap: 12,
            padding: 14,
            background: 'var(--bg-panel)',
            border: '1px solid var(--border)',
            borderRadius: 6,
          }}
        >
          <UIInput label="Width" value={w} onChange={setW} min={1} />
          <UIInput label="Height" value={h} onChange={setH} min={1} />
        </div>
        <div
          style={{
            display: 'flex',
            gap: 16,
            padding: 14,
            background: 'var(--bg-panel)',
            border: '1px solid var(--border)',
            borderRadius: 6,
          }}
        >
          <UIInput label="X" value={x} onChange={setX} inline />
          <UIInput label="Y" value={y} onChange={setY} inline />
        </div>
      </div>
    );
  },
};
