import type { Meta, StoryObj } from '@storybook/preact-vite';
import { LayerList } from '../../components/LayerList';

const meta: Meta<typeof LayerList> = {
  title: 'Design System/Organisms/LayerList',
  component: LayerList,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Left sidebar listing every group and its circles. Expand a layer to reveal its X/Y position channel, Size channel and Bridges sub-group. Drag groups to reorder, click rows to focus the canvas. Reads live from the signal store seeded with the default project (one hub-and-spoke group of 5 circles).',
      },
    },
  },
};
export default meta;

type Story = StoryObj<typeof LayerList>;

export const Default: Story = {
  render: () => (
    <div
      style={{
        width: 'var(--layer-sidebar-width)',
        height: 480,
        background: 'var(--bg-panel)',
        borderRight: '1px solid var(--border)',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <LayerList />
    </div>
  ),
};
