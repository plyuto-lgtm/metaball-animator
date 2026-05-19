import type { Meta, StoryObj } from '@storybook/preact-vite';
import * as Iconoir from 'iconoir-react';

const used: { name: keyof typeof Iconoir; use: string }[] = [
  { name: 'Play', use: 'Transport — play' },
  { name: 'Pause', use: 'Transport — pause' },
  { name: 'SkipPrev', use: 'Step back' },
  { name: 'SkipNext', use: 'Step forward' },
  { name: 'Refresh', use: 'Loop toggle' },
  { name: 'Plus', use: 'Add keyframe / layer' },
  { name: 'Minus', use: 'Remove / collapse' },
  { name: 'Trash', use: 'Delete layer' },
  { name: 'Undo', use: 'History — undo' },
  { name: 'Redo', use: 'History — redo' },
  { name: 'Settings', use: 'Settings modal' },
  { name: 'Download', use: 'Export' },
  { name: 'EyeSolid', use: 'Bridges visible' },
  { name: 'EyeClosed', use: 'Bridges hidden' },
  { name: 'NavArrowDown', use: 'Disclosure / dropdown' },
  { name: 'NavArrowRight', use: 'Disclosure collapsed' },
  { name: 'DragHandGesture', use: 'Drag handle' },
  { name: 'Bridge3d', use: 'Bridge group' },
  { name: 'Circle', use: 'Layer (circle)' },
  { name: 'ColorPicker', use: 'Pick fill' },
];

function Icons() {
  return (
    <div class="sb-section" style={{ maxWidth: 920 }}>
      <span class="sb-eyebrow">Foundations · Icons</span>
      <h2 class="sb-title">Iconoir, 1.5 stroke. Nothing else.</h2>
      <p class="sb-text">
        One library, one stroke weight, sized to the host button — small
        controls get 14px, medium 16px, large 18px. Never mix icon families;
        the inconsistency reads instantly even at glance.
      </p>

      <div class="sb-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))' }}>
        {used.map(({ name, use }) => {
          const Icon = Iconoir[name] as any;
          if (!Icon) return null;
          return (
            <div key={name} class="sb-card" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ width: 28, height: 28, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-bright)' }}>
                <Icon width={16} height={16} strokeWidth={1.5} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <span class="sb-mono" style={{ color: 'var(--text-bright)' }}>{name}</span>
                <span class="sb-mono" style={{ color: 'var(--text-dim)', fontSize: 10 }}>{use}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const meta: Meta = {
  title: 'Design System/Foundations/Icons',
  parameters: { layout: 'fullscreen' },
  render: () => <Icons />,
};
export default meta;

export const Library: StoryObj = {};
