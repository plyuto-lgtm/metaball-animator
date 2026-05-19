import type { StorybookConfig } from '@storybook/preact-vite';

const config: StorybookConfig = {
  framework: '@storybook/preact-vite',
  stories: ['../src/stories/**/*.stories.@(ts|tsx)'],
  addons: ['@storybook/addon-themes'],
  viteFinal: async (cfg) => {
    cfg.define = {
      ...(cfg.define ?? {}),
      __APP_VERSION__: JSON.stringify('storybook'),
      __APP_UPDATED__: JSON.stringify('Storybook'),
    };
    return cfg;
  },
};

export default config;
