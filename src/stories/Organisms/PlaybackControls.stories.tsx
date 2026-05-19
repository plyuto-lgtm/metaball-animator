import type { Meta, StoryObj } from '@storybook/preact-vite';
import { PlaybackControls } from '../../components/PlaybackControls';

const meta: Meta<typeof PlaybackControls> = {
  title: 'Design System/Organisms/PlaybackControls',
  component: PlaybackControls,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Transport bar above the timeline. Play / pause / step / loop / add-keyframe / flip-easing / bridges-visible, with the frame readout and FPS dropdown. Buttons disable themselves based on whether anything is selected (try clicking play and watching the loop wrap).',
      },
    },
  },
};
export default meta;

type Story = StoryObj<typeof PlaybackControls>;

export const Default: Story = {
  render: () => (
    <div style={{ background: 'var(--bg)', minHeight: 80 }}>
      <PlaybackControls />
    </div>
  ),
};
