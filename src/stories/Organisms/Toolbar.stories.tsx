import type { Meta, StoryObj } from '@storybook/preact-vite';
import { Toolbar } from '../../components/Toolbar';

const meta: Meta<typeof Toolbar> = {
  title: 'Design System/Organisms/Toolbar',
  component: Toolbar,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Top-level identity strip. Project name on the left, About / File / Settings menus, then zoom, undo/redo, snap-to-pixel + debug toggles, and the primary Export action on the right. Pulls live from the signal store — open the About menu, change zoom, undo a no-op to feel the disabled state.',
      },
    },
  },
};
export default meta;

type Story = StoryObj<typeof Toolbar>;

export const Default: Story = {
  render: () => (
    <div style={{ background: 'var(--bg)', minHeight: 200 }}>
      <Toolbar onExport={() => window.alert('Export modal would open here')} />
    </div>
  ),
};
