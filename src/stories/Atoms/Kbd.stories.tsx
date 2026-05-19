import type { Meta, StoryObj } from '@storybook/preact-vite';
import { Kbd, Combo } from '../../components/UIAtoms';

const meta: Meta<typeof Kbd> = {
  title: 'Design System/Atoms/Kbd',
  component: Kbd,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Single keyboard key, paired with `<Combo>` for multi-key shortcuts. The `dark` flag forces light-on-dark colouring even when the host surface has its own theme (needed for the shortcuts modal which swaps panel colour on hover).',
      },
    },
  },
  args: { children: '⌘' },
};
export default meta;

type Story = StoryObj<typeof Kbd>;

export const Default: Story = {};

export const Sizes: Story = {
  parameters: { controls: { disable: true } },
  render: () => (
    <div style={{ display: 'flex', gap: 'var(--sp-4)', alignItems: 'center' }}>
      <Kbd size="sm">⌘</Kbd>
      <Kbd size="md">⌘</Kbd>
    </div>
  ),
};

export const Combos: Story = {
  parameters: { controls: { disable: true } },
  render: () => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-6)' }}>
      <Combo keys={['⌘', 'K']} />
      <Combo keys={['⌘', '⇧', 'P']} />
      <Combo keys={['Space']} />
      <Combo keys={['←', '→']} separator="/" />
    </div>
  ),
};

export const InContext: Story = {
  parameters: { controls: { disable: true } },
  render: () => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)', minWidth: 320, padding: 'var(--sp-6)', background: 'var(--bg-panel)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)' }}>
      {[
        { label: 'Play / pause', keys: ['Space'] },
        { label: 'Step backward', keys: ['←'] },
        { label: 'Step forward', keys: ['→'] },
        { label: 'Add keyframe', keys: ['K'] },
        { label: 'Toggle bridges', keys: ['B'] },
        { label: 'Undo', keys: ['⌘', 'Z'] },
        { label: 'Redo', keys: ['⌘', '⇧', 'Z'] },
      ].map((r) => (
        <div
          key={r.label}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 'var(--sp-4)',
            padding: 'var(--sp-2) 0',
            color: 'var(--text)',
            fontFamily: "'DM Mono', monospace",
            fontSize: 'var(--fs-md)',
          }}
        >
          <span>{r.label}</span>
          <Combo keys={r.keys} />
        </div>
      ))}
    </div>
  ),
};
