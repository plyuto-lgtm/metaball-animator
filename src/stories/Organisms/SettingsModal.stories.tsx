import type { Meta, StoryObj } from '@storybook/preact-vite';
import { SettingsModal } from '../../components/SettingsModal';

const meta: Meta<typeof SettingsModal> = {
  title: 'Design System/Organisms/SettingsModal',
  component: SettingsModal,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Centered modal with appearance controls (Light / Auto / Dark). Backdrop is a plain dim — never blurred. Picking a theme writes through to `themeChoice` and the entire Storybook reflows.',
      },
    },
  },
};
export default meta;

type Story = StoryObj<typeof SettingsModal>;

export const Default: Story = {
  render: () => (
    <div style={{ position: 'relative', minHeight: 600, background: 'var(--bg)' }}>
      <SettingsModal onClose={() => {}} />
    </div>
  ),
};
