import type { Meta, StoryObj } from '@storybook/preact-vite';
import { Spinner } from '../../components/UIAtoms';

const meta: Meta<typeof Spinner> = {
  title: 'Design System/Atoms/Spinner',
  component: Spinner,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Indeterminate loader. Used for export progress, slow network calls, anything that can\'t report a percentage. Rendered as a CSS-only rotating arc so it stays cheap on the main thread.',
      },
    },
  },
  args: { size: 'md' },
};
export default meta;

type Story = StoryObj<typeof Spinner>;

export const Default: Story = {};

export const Sizes: Story = {
  parameters: { controls: { disable: true } },
  render: () => (
    <div style={{ display: 'flex', gap: 'var(--sp-8)', alignItems: 'center' }}>
      <Spinner size="sm" />
      <Spinner size="md" />
      <Spinner size="lg" />
    </div>
  ),
};

export const WithLabel: Story = {
  parameters: { controls: { disable: true } },
  render: () => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-4)' }}>
      <Spinner label="Rendering frame 42 of 90…" />
      <Spinner size="sm" label="Saving…" />
    </div>
  ),
};

export const InContext: Story = {
  parameters: { controls: { disable: true } },
  render: () => (
    <div style={{ padding: 'var(--sp-6)', background: 'var(--bg-panel)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', minWidth: 320 }}>
      <span style={{ fontFamily: "'DM Mono', monospace", color: 'var(--text-bright)' }}>Lottie export</span>
      <Spinner size="sm" />
    </div>
  ),
};
