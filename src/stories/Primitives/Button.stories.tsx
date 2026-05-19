import type { Meta, StoryObj } from '@storybook/preact-vite';
import { UIButton, btnIconSize } from '../../components/UI';
import { Play, Pause, Plus, Trash, Download } from 'iconoir-react';

const meta: Meta<typeof UIButton> = {
  title: 'Primitives/Button',
  component: UIButton,
  parameters: {
    docs: {
      description: {
        component:
          'The shared `UIButton` primitive. Three sizes (`sm` 24 / `md` 28 / `lg` 32), three variants (`default` / `primary` / `ghost`), plus `active` and `icon` modes. The custom hover tooltip is built in — pass `title` for it, `noTooltip` to suppress.',
      },
    },
  },
  argTypes: {
    size: { control: { type: 'inline-radio' }, options: ['sm', 'md', 'lg'] },
    variant: { control: { type: 'inline-radio' }, options: ['default', 'primary', 'ghost'] },
    active: { control: 'boolean' },
    disabled: { control: 'boolean' },
    icon: { control: 'boolean' },
    title: { control: 'text' },
    noTooltip: { control: 'boolean' },
    children: { control: 'text' },
  },
};
export default meta;

type Story = StoryObj<typeof UIButton>;

export const Default: Story = {
  args: { size: 'md', variant: 'default', children: 'Action' },
};

export const Primary: Story = {
  args: { size: 'md', variant: 'primary', children: 'Export' },
};

export const Ghost: Story = {
  args: { size: 'md', variant: 'ghost', children: 'More' },
};

export const Active: Story = {
  args: { size: 'md', variant: 'default', active: true, children: 'On' },
};

export const Disabled: Story = {
  args: { size: 'md', variant: 'primary', disabled: true, children: 'Export' },
};

export const IconOnly: Story = {
  args: { size: 'md', icon: true, title: 'Play', children: <Play width={btnIconSize('md')} height={btnIconSize('md')} strokeWidth={1.5} /> },
};

export const Sizes: Story = {
  render: () => (
    <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
      <UIButton size="sm">Small</UIButton>
      <UIButton size="md">Medium</UIButton>
      <UIButton size="lg">Large</UIButton>
    </div>
  ),
};

export const TransportRow: Story = {
  parameters: { docs: { description: { story: 'How the buttons read when grouped into a transport bar — `icon` + `title` only, `noTooltip` for the obvious ones.' } } },
  render: () => (
    <div style={{ display: 'inline-flex', gap: 4, padding: 6, background: 'var(--bg-panel)', border: '1px solid var(--border)', borderRadius: 6 }}>
      <UIButton size="md" icon title="Play"><Play width={16} height={16} strokeWidth={1.5} /></UIButton>
      <UIButton size="md" icon title="Pause" active><Pause width={16} height={16} strokeWidth={1.5} /></UIButton>
      <UIButton size="md" icon title="Add keyframe"><Plus width={16} height={16} strokeWidth={1.5} /></UIButton>
      <UIButton size="md" icon title="Delete"><Trash width={16} height={16} strokeWidth={1.5} /></UIButton>
      <UIButton size="md" variant="primary"><Download width={14} height={14} strokeWidth={1.5} /> Export</UIButton>
    </div>
  ),
};
