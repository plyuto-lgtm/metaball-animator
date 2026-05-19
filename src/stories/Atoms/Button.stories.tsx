import type { Meta, StoryObj } from '@storybook/preact-vite';
import { UIButton, btnIconSize, type ButtonSize, type ButtonVariant } from '../../components/UI';
import { Play, Pause, Plus, Trash, Download } from 'iconoir-react';

const meta: Meta<typeof UIButton> = {
  title: 'Design System/Atoms/Button',
  component: UIButton,
  tags: ['autodocs'],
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
  args: { size: 'md', variant: 'default', children: 'Action' },
};
export default meta;

type Story = StoryObj<typeof UIButton>;

const variants: ButtonVariant[] = ['default', 'primary', 'ghost'];
const sizes: ButtonSize[] = ['sm', 'md', 'lg'];

const Row = ({ label, children }: { label: string; children: any }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
    <span
      style={{
        width: 80,
        fontFamily: "'DM Mono', monospace",
        fontSize: 'var(--fs-sm)',
        color: 'var(--text-dim)',
        textTransform: 'uppercase',
        letterSpacing: '0.5px',
      }}
    >
      {label}
    </span>
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>{children}</div>
  </div>
);

/** Interactive playground — every arg flows through Controls. */
export const Default: Story = {};

/** Full variant × active matrix. Disables controls so the args panel
 *  doesn't lie about what's rendered. */
export const Variants: Story = {
  parameters: {
    controls: { disable: true },
    docs: { description: { story: 'Every variant in default and active states. Active uses the brand-accent tinted background regardless of variant.' } },
  },
  render: () => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <Row label="default">
        {variants.map((v) => (
          <UIButton key={v} variant={v}>{v}</UIButton>
        ))}
      </Row>
      <Row label="active">
        {variants.map((v) => (
          <UIButton key={v} variant={v} active>{v}</UIButton>
        ))}
      </Row>
    </div>
  ),
};

/** All three sizes side by side. */
export const Sizes: Story = {
  parameters: { controls: { disable: true } },
  render: () => (
    <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
      {sizes.map((s) => (
        <UIButton key={s} size={s}>{s.toUpperCase()}</UIButton>
      ))}
    </div>
  ),
};

/** Default / active / disabled / icon-only — the states a single button
 *  can be in at runtime. */
export const States: Story = {
  parameters: { controls: { disable: true } },
  render: () => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <Row label="default"><UIButton>Action</UIButton></Row>
      <Row label="active"><UIButton active>Action</UIButton></Row>
      <Row label="disabled"><UIButton disabled>Action</UIButton></Row>
      <Row label="icon"><UIButton icon title="Play"><Play width={btnIconSize('md')} height={btnIconSize('md')} strokeWidth={1.5} /></UIButton></Row>
    </div>
  ),
};

/** How buttons read when grouped into a real toolbar — the transport
 *  strip from PlaybackControls is the canonical example. */
export const InContext: Story = {
  parameters: {
    controls: { disable: true },
    docs: { description: { story: 'A transport bar composed from `icon` + `title` buttons and a trailing primary. Demonstrates the rhythm the button system was tuned for.' } },
  },
  render: () => (
    <div
      style={{
        display: 'inline-flex',
        gap: 4,
        padding: 6,
        background: 'var(--bg-panel)',
        border: '1px solid var(--border)',
        borderRadius: 6,
      }}
    >
      <UIButton size="md" icon title="Play"><Play width={16} height={16} strokeWidth={1.5} /></UIButton>
      <UIButton size="md" icon title="Pause" active><Pause width={16} height={16} strokeWidth={1.5} /></UIButton>
      <UIButton size="md" icon title="Add keyframe"><Plus width={16} height={16} strokeWidth={1.5} /></UIButton>
      <UIButton size="md" icon title="Delete"><Trash width={16} height={16} strokeWidth={1.5} /></UIButton>
      <UIButton size="md" variant="primary"><Download width={14} height={14} strokeWidth={1.5} /> Export</UIButton>
    </div>
  ),
};
