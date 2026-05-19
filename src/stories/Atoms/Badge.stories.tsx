import type { Meta, StoryObj } from '@storybook/preact-vite';
import { Badge, type BadgeVariant, type BadgeSize } from '../../components/UIAtoms';

const meta: Meta<typeof Badge> = {
  title: 'Design System/Atoms/Badge',
  component: Badge,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Compact status pill — counts, tags, eyebrow labels in section headers. Five variants tied to functional colour tokens; two sizes (sm 14px, md 18px). Not actionable — for buttons use `UIButton`.',
      },
    },
  },
  argTypes: {
    variant: { control: { type: 'inline-radio' }, options: ['default', 'accent', 'danger', 'edited', 'muted'] },
    size: { control: { type: 'inline-radio' }, options: ['sm', 'md'] },
    children: { control: 'text' },
  },
  args: { variant: 'default', size: 'md', children: 'Live' },
};
export default meta;

type Story = StoryObj<typeof Badge>;

const variants: BadgeVariant[] = ['default', 'accent', 'danger', 'edited', 'muted'];
const sizes: BadgeSize[] = ['sm', 'md'];

const Row = ({ label, children }: { label: string; children: any }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-8)' }}>
    <span style={{ width: 80, fontFamily: "'DM Mono', monospace", fontSize: 'var(--fs-sm)', color: 'var(--text-dim)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{label}</span>
    <div style={{ display: 'flex', gap: 'var(--sp-3)', alignItems: 'center', flexWrap: 'wrap' }}>{children}</div>
  </div>
);

export const Default: Story = {};

export const Variants: Story = {
  parameters: { controls: { disable: true } },
  render: () => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-6)' }}>
      {sizes.map((s) => (
        <Row key={s} label={s}>
          {variants.map((v) => <Badge key={v} variant={v} size={s}>{v}</Badge>)}
        </Row>
      ))}
    </div>
  ),
};

export const InContext: Story = {
  parameters: { controls: { disable: true } },
  render: () => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)', maxWidth: 320 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 'var(--sp-3) var(--sp-4)', background: 'var(--bg-panel)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)' }}>
        <span style={{ fontFamily: "'DM Mono', monospace", color: 'var(--text-bright)' }}>Bridges</span>
        <Badge variant="muted" size="sm">4</Badge>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 'var(--sp-3) var(--sp-4)', background: 'var(--bg-panel)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)' }}>
        <span style={{ fontFamily: "'DM Mono', monospace", color: 'var(--text-bright)' }}>Stiffness</span>
        <Badge variant="edited" size="sm">edited</Badge>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 'var(--sp-3) var(--sp-4)', background: 'var(--bg-panel)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)' }}>
        <span style={{ fontFamily: "'DM Mono', monospace", color: 'var(--text-bright)' }}>Render queue</span>
        <Badge variant="accent" size="sm">active</Badge>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 'var(--sp-3) var(--sp-4)', background: 'var(--bg-panel)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)' }}>
        <span style={{ fontFamily: "'DM Mono', monospace", color: 'var(--text-bright)' }}>Export</span>
        <Badge variant="danger" size="sm">failed</Badge>
      </div>
    </div>
  ),
};
