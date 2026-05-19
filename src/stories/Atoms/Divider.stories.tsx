import type { Meta, StoryObj } from '@storybook/preact-vite';
import { Divider } from '../../components/UIAtoms';

const meta: Meta<typeof Divider> = {
  title: 'Design System/Atoms/Divider',
  component: Divider,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Hairline separator. Horizontal stretches to its container; vertical takes the height of its row. Add `strong` to switch from `--border` to `--border-strong` when the regular line blends too softly into the surface.',
      },
    },
  },
  args: { orientation: 'horizontal' },
};
export default meta;

type Story = StoryObj<typeof Divider>;

export const Default: Story = {
  render: (args) => (
    <div style={{ width: 280 }}>
      <Divider {...args} />
    </div>
  ),
};

export const Variants: Story = {
  parameters: { controls: { disable: true } },
  render: () => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-8)' }}>
      <div style={{ width: 280 }}>
        <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 'var(--fs-sm)', color: 'var(--text-dim)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>regular</span>
        <Divider />
      </div>
      <div style={{ width: 280 }}>
        <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 'var(--fs-sm)', color: 'var(--text-dim)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>strong</span>
        <Divider strong />
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-6)', height: 32 }}>
        <span style={{ fontFamily: "'DM Mono', monospace", color: 'var(--text-bright)' }}>left</span>
        <Divider orientation="vertical" />
        <span style={{ fontFamily: "'DM Mono', monospace", color: 'var(--text-bright)' }}>middle</span>
        <Divider orientation="vertical" strong />
        <span style={{ fontFamily: "'DM Mono', monospace", color: 'var(--text-bright)' }}>right</span>
      </div>
    </div>
  ),
};

export const InContext: Story = {
  parameters: { controls: { disable: true } },
  render: () => (
    <div style={{ width: 280, background: 'var(--bg-panel)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', padding: 'var(--sp-6)' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: "'DM Mono', monospace", color: 'var(--text-bright)' }}>
          <span>Radius</span><span>56px</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: "'DM Mono', monospace", color: 'var(--text-bright)' }}>
          <span>Strength</span><span>0.80</span>
        </div>
      </div>
      <div style={{ margin: 'var(--sp-6) 0' }}><Divider /></div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: "'DM Mono', monospace", color: 'var(--text-bright)' }}>
          <span>Break distance</span><span>180</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: "'DM Mono', monospace", color: 'var(--text-bright)' }}>
          <span>Mode</span><span>chain</span>
        </div>
      </div>
    </div>
  ),
};
