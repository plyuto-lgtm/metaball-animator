import type { Meta, StoryObj } from '@storybook/preact-vite';
import { useState } from 'preact/hooks';
import { UISlider } from '../../components/UI';

const meta: Meta<typeof UISlider> = {
  title: 'Primitives/Slider',
  component: UISlider,
  parameters: {
    layout: 'padded',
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

const Wrapper = ({ children }: { children: any }) => (
  <div style={{ width: 320, padding: 14, background: 'var(--bg-panel)', border: '1px solid var(--border)', borderRadius: 6 }}>
    {children}
  </div>
);

export const Basic: Story = {
  render: () => {
    const [v, setV] = useState(0.65);
    return (
      <Wrapper>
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
      </Wrapper>
    );
  },
};

export const WithHint: Story = {
  render: () => {
    const [v, setV] = useState(80);
    return (
      <Wrapper>
        <UISlider
          label="Radius"
          min={4}
          max={300}
          step={1}
          value={v}
          defaultValue={56}
          hint="Outer radius of the metaball. Smaller values give crisper edges; larger values blend further."
          onChange={setV}
          fmt={(x) => `${Math.round(x)}px`}
        />
      </Wrapper>
    );
  },
};

export const EditedState: Story = {
  parameters: { docs: { description: { story: 'When the value differs from `defaultValue`, the readout tints `--edited`. Drag the slider to flip it back.' } } },
  render: () => {
    const [v, setV] = useState(120);
    return (
      <Wrapper>
        <UISlider
          label="Break distance"
          min={0}
          max={400}
          step={1}
          value={v}
          defaultValue={100}
          onChange={setV}
          fmt={(x) => `${Math.round(x)}`}
        />
      </Wrapper>
    );
  },
};

export const Stack: Story = {
  render: () => {
    const [r, setR] = useState(56);
    const [str, setStr] = useState(0.8);
    const [bd, setBd] = useState(180);
    return (
      <Wrapper>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <UISlider label="Radius" min={4} max={300} step={1} value={r} defaultValue={56} onChange={setR} fmt={(x) => `${Math.round(x)}px`} />
          <UISlider label="Strength" min={0} max={1} step={0.01} value={str} defaultValue={0.5} onChange={setStr} fmt={(x) => x.toFixed(2)} />
          <UISlider label="Break dist." min={0} max={400} step={1} value={bd} defaultValue={120} onChange={setBd} fmt={(x) => `${Math.round(x)}`} />
        </div>
      </Wrapper>
    );
  },
};
