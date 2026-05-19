import type { Meta, StoryObj } from '@storybook/preact-vite';
import { ShortcutsModal } from '../../components/ShortcutsModal';

const meta: Meta<typeof ShortcutsModal> = {
  title: 'Design System/Organisms/ShortcutsModal',
  component: ShortcutsModal,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Reference card for every keyboard binding. Built from styled `<kbd>` pills with the same border + radius rhythm as the rest of the UI, sectioned by concern.',
      },
    },
  },
};
export default meta;

type Story = StoryObj<typeof ShortcutsModal>;

export const Default: Story = {
  render: () => (
    <div style={{ position: 'relative', minHeight: 720, background: 'var(--bg)' }}>
      <ShortcutsModal onClose={() => {}} />
    </div>
  ),
};
