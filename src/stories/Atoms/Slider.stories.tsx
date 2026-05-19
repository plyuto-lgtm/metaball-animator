import type { Meta, StoryObj } from '@storybook/preact-vite';
import { useState } from 'preact/hooks';
import { UISlider } from '../../components/UI';

const meta: Meta<typeof UISlider> = {
  title: 'Design System/Atoms/Slider',
  component: UISlider,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'The workhorse parameter control. Label sits inline with the readout; the readout flips to `--edited` blue when value diverges from `defaultValue`. Optional `easing` config attaches the bezier-curve editor icon on the right.',
      },
    },
  },
};
export default meta;

type Story = StoryObj<typeof UISlider>;

const Frame = ({ children }: { children: any }) => (
  <div
    style={{
      width: 320,
      padding: 14,
      background: 'var(--bg-panel)',
      border: '1px solid var(--border)',
      borderRadius: 6,
    }}
  >
    {children}
  </div>
);

/** Interactive playground — drag, observe the readout. */
export const Default: Story = {
  render: () => {
    const [v, setV] = useState(0.65);
    return (
      <Frame>
        <UISlider
          label="Threshold"
          min={0}
          max={1}
          step={0.01}
          value={v}
          defaultValue={0.5}
          onChange={setV}
          fmt={(x) => x.toFixed(2)}
        />
      </Frame>
    );
  },
};

/** At-default, edited (readout flips colour), and hinted variants. */
export const States: Story = {
  parameters: { controls: { disable: true } },
  render: () => {
    const [a, setA] = useState(56);
    const [b, setB] = useState(120);
    const [c, setC] = useState(0.5);
    return (
      <Frame>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <UISlider
            label="At default"
            min={0}
            max={300}
            step={1}
            value={a}
            defaultValue={56}
            onChange={setA}
            fmt={(x) => `${Math.round(x)}px`}
          />
          <UISlider
            label="Edited"
            min={0}
            max={300}
            step={1}
            value={b}
            defaultValue={100}
            onChange={setB}
            fmt={(x) => `${Math.round(x)}`}
          />
          <UISlider
            label="With hint"
            min={0}
            max={1}
            step={0.01}
            value={c}
            defaultValue={0.5}
            hint="Hint text reveals on hover of the info dot — used to disambiguate dense rows."
            onChange={setC}
            fmt={(x) => x.toFixed(2)}
          />
        </div>
      </Frame>
    );
  },
};

/** A real stack — how sliders read together in a settings panel. */
export const InContext: Story = {
  parameters: { controls: { disable: true } },
  render: () => {
    const [r, setR] = useState(56);
    const [str, setStr] = useState(0.8);
    const [bd, setBd] = useState(180);
    return (
      <Frame>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <UISlider label="Radius" min={4} max={300} step={1} value={r} defaultValue={56} onChange={setR} fmt={(x) => `${Math.round(x)}px`} />
          <UISlider label="Strength" min={0} max={1} step={0.01} value={str} defaultValue={0.5} onChange={setStr} fmt={(x) => x.toFixed(2)} />
          <UISlider label="Break dist." min={0} max={400} step={1} value={bd} defaultValue={120} onChange={setBd} fmt={(x) => `${Math.round(x)}`} />
        </div>
      </Frame>
    );
  },
};
