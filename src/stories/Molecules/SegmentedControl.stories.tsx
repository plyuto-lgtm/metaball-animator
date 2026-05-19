import type { Meta, StoryObj } from '@storybook/preact-vite';
import { useState } from 'preact/hooks';
import { SegmentedControl } from '../../components/UIAtoms';

const meta: Meta<typeof SegmentedControl> = {
  title: 'Design System/Molecules/SegmentedControl',
  component: SegmentedControl,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Generic segmented control for 2–5 mutually-exclusive choices. Reach for a dropdown beyond 5 — the row gets unscannable. The theme picker in SettingsModal and the floating story toggle in Storybook are both this primitive.',
      },
    },
  },
};
export default meta;

type Story = StoryObj<typeof SegmentedControl>;

export const Default: Story = {
  render: () => {
    const [v, setV] = useState<'auto' | 'manual'>('auto');
    return (
      <SegmentedControl
        value={v}
        onChange={setV}
        ariaLabel="Mode"
        options={[
          { id: 'auto', label: 'Auto' },
          { id: 'manual', label: 'Manual' },
        ]}
      />
    );
  },
};

export const Sizes: Story = {
  parameters: { controls: { disable: true } },
  render: () => {
    const [a, setA] = useState<'on' | 'off'>('on');
    const [b, setB] = useState<'on' | 'off'>('on');
    const opts = [
      { id: 'on' as const, label: 'On' },
      { id: 'off' as const, label: 'Off' },
    ];
    return (
      <div style={{ display: 'flex', gap: 'var(--sp-8)', alignItems: 'center' }}>
        <SegmentedControl size="sm" value={a} onChange={setA} options={opts} />
        <SegmentedControl size="md" value={b} onChange={setB} options={opts} />
      </div>
    );
  },
};

export const Variants: Story = {
  parameters: { controls: { disable: true } },
  render: () => {
    const [theme, setTheme] = useState<'light' | 'auto' | 'dark'>('dark');
    const [fps, setFps] = useState<'24' | '30' | '60' | '120'>('30');
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-6)' }}>
        <SegmentedControl
          value={theme}
          onChange={setTheme}
          ariaLabel="Theme"
          options={[
            { id: 'light', label: 'Light' },
            { id: 'auto', label: 'Auto' },
            { id: 'dark', label: 'Dark' },
          ]}
        />
        <SegmentedControl
          value={fps}
          onChange={setFps}
          ariaLabel="FPS"
          options={[
            { id: '24', label: '24' },
            { id: '30', label: '30' },
            { id: '60', label: '60' },
            { id: '120', label: '120' },
          ]}
        />
      </div>
    );
  },
};
