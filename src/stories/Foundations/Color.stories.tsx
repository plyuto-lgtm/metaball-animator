import type { Meta, StoryObj } from '@storybook/preact-vite';

type SwatchSpec = { name: string; token: string; note?: string };

const groups: { label: string; items: SwatchSpec[] }[] = [
  {
    label: 'Surfaces',
    items: [
      { name: 'bg', token: '--bg', note: 'page background' },
      { name: 'bg-panel', token: '--bg-panel', note: 'modal / sidebar fill' },
      { name: 'bg-panel-glass', token: '--bg-panel-glass', note: 'translucent popovers' },
      { name: 'bg-track', token: '--bg-track', note: 'inset wells, timeline track' },
    ],
  },
  {
    label: 'Lines',
    items: [
      { name: 'border', token: '--border' },
      { name: 'border-strong', token: '--border-strong' },
      { name: 'outline-panel', token: '--outline-panel', note: '0.5px hairline on floating surfaces' },
    ],
  },
  {
    label: 'Text',
    items: [
      { name: 'text-bright', token: '--text-bright' },
      { name: 'text', token: '--text' },
      { name: 'text-dim', token: '--text-dim' },
      { name: 'chevron-fg', token: '--chevron-fg' },
    ],
  },
  {
    label: 'Brand / Selection',
    items: [
      { name: 'accent', token: '--accent', note: 'orange — selection + intent' },
      { name: 'accent-hover', token: '--accent-hover' },
      { name: 'accent-dim', token: '--accent-dim' },
      { name: 'accent-faint', token: '--accent-faint', note: 'sibling tint of selection' },
    ],
  },
  {
    label: 'Functional',
    items: [
      { name: 'blob', token: '--blob', note: 'metaball ink / slider thumb' },
      { name: 'handle', token: '--handle', note: 'bezier handles' },
      { name: 'point', token: '--point', note: 'bezier endpoints' },
      { name: 'edited', token: '--edited', note: 'value differs from default' },
      { name: 'danger', token: '--danger' },
      { name: 'danger-border', token: '--danger-border' },
    ],
  },
  {
    label: 'Foreground-alpha overlays',
    items: [
      { name: 'fg-a-02', token: '--fg-a-02' },
      { name: 'fg-a-04', token: '--fg-a-04' },
      { name: 'fg-a-06', token: '--fg-a-06' },
      { name: 'fg-a-08', token: '--fg-a-08' },
      { name: 'fg-a-15', token: '--fg-a-15' },
      { name: 'fg-a-25', token: '--fg-a-25' },
      { name: 'fg-a-35', token: '--fg-a-35' },
      { name: 'fg-a-50', token: '--fg-a-50' },
    ],
  },
];

function Swatch({ name, token, note }: SwatchSpec) {
  return (
    <div class="sb-swatch">
      <div class="sb-swatch__chip" style={{ background: `var(${token})` }} />
      <div class="sb-swatch__meta">
        <span class="sb-swatch__name">{name}</span>
        <span class="sb-swatch__value">{token}</span>
        {note && <span class="sb-swatch__value" style={{ opacity: 0.75 }}>{note}</span>}
      </div>
    </div>
  );
}

function Palette() {
  return (
    <div class="sb-section">
      <span class="sb-eyebrow">Foundations · Color</span>
      <h2 class="sb-title">Tokens flip per theme.</h2>
      <p class="sb-text">
        Every surface, line and text colour is driven by a CSS variable.
        Both themes are rendered side-by-side via the global story shell —
        a regression in one palette is impossible to miss.
      </p>
      {groups.map((g) => (
        <div key={g.label} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span class="sb-eyebrow">{g.label}</span>
          <div class="sb-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))' }}>
            {g.items.map((s) => <Swatch key={s.token} {...s} />)}
          </div>
        </div>
      ))}
    </div>
  );
}

const meta: Meta = {
  title: 'Design System/Foundations/Color',
  parameters: { layout: 'fullscreen' },
  render: () => <Palette />,
};
export default meta;

export const Tokens: StoryObj = {};
