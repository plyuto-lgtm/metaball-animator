import type { Preview } from '@storybook/preact-vite';
import { h } from 'preact';

import '../src/styles/global.css';
import '../src/styles/panels.css';
import '../src/styles/timeline.css';
import '../src/styles/onboarding.css';
import './sb.css';
import { ThemeSwitcher } from './ThemeSwitcher';

const preview: Preview = {
  parameters: {
    layout: 'centered',
    backgrounds: { disable: true },
    controls: { expanded: true },
    options: {
      storySort: {
        order: [
          'Foundations',
          ['Overview', 'Color', 'Typography', 'Spacing', 'Motion', 'Shadow', 'Icons'],
          'Primitives',
          ['Button', 'Input', 'Toggle', 'Slider', 'ColorPicker', 'SectionHeader', 'HintIcon'],
          'Panels',
          'Modals',
        ],
      },
    },
  },
  decorators: [
    // Per-story theme switcher — every story renders inside a `ThemeSwitcher`
    // shell with Dark / Light / Split tabs. Replaces the global toolbar
    // theme toggle so the control lives next to the thing it's affecting.
    (Story) => h(ThemeSwitcher, null, h(Story, null)),
  ],
};

export default preview;
