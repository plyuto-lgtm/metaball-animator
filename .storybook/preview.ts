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
    // Force fullscreen for every story — the ThemeSwitcher decorator paints
    // the page bg via data-theme and needs the full canvas to stretch into.
    // `centered` / `padded` would flex-center the story and the theme bg
    // would only fill the story's child box, not the page.
    layout: 'fullscreen',
    backgrounds: { disable: true },
    controls: { expanded: true },
    options: {
      // Hybrid Atomic order: Foundations → Atoms → Molecules → Organisms.
      // Within Atoms, controls before content; within Organisms,
      // chrome (Toolbar / PlaybackControls) before content (LayerList)
      // before modals. Unlisted entries sort alphabetically after.
      storySort: {
        order: [
          'Design System', [
            'Foundations', [
              'Overview', 'Color', 'Typography', 'Spacing', 'Motion', 'Shadow', 'Icons',
            ],
            'Atoms', [
              'Button', 'Input', 'Toggle', 'Slider', 'ColorPicker',
              'Badge', 'Kbd', 'Divider', 'Spinner', 'Code', 'HintIcon',
            ],
            'Molecules', [
              'SegmentedControl', 'SectionHeader',
            ],
            'Organisms', [
              'Toolbar', 'PlaybackControls', 'LayerList', 'SettingsModal', 'ShortcutsModal',
            ],
          ],
          '*',
        ],
        method: 'alphabetical',
      },
    },
  },
  decorators: [
    // Per-story theme shell — every story renders inside a `ThemeSwitcher`
    // with a floating Dark/Light toggle pinned bottom-right. Replaces the
    // global toolbar theme toggle so the control lives next to the thing
    // it's affecting.
    (Story) => h(ThemeSwitcher, null, h(Story, null)),
  ],
};

export default preview;
