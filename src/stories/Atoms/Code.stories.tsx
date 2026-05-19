import type { Meta, StoryObj } from '@storybook/preact-vite';
import { Code } from '../../components/UIAtoms';

const meta: Meta<typeof Code> = {
  title: 'Design System/Atoms/Code',
  component: Code,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Inline monospaced span for token names, file paths, prop names — anything that should read as code in prose. For multi-line code use a plain `<pre>` with the same colour tokens.',
      },
    },
  },
  args: { children: '--accent' },
};
export default meta;

type Story = StoryObj<typeof Code>;

export const Default: Story = {};

export const InContext: Story = {
  parameters: { controls: { disable: true } },
  render: () => (
    <p
      style={{
        maxWidth: 480,
        color: 'var(--text)',
        fontSize: 'var(--fs-md)',
        fontFamily: "'DM Mono', monospace",
        lineHeight: 1.7,
      }}
    >
      The slider readout flips to <Code>--edited</Code> when the value
      diverges from <Code>defaultValue</Code>. Wire-up lives in{' '}
      <Code>src/components/UI.tsx</Code>.
    </p>
  ),
};
