import { useState } from 'preact/hooks';
import { UIModal } from './UI';

interface Props {
  onClose: () => void;
}

/** Compact arrow glyph for arrow-key pills — Unicode → and rotation
 *  pseudo-arrows render unevenly across fonts; an inline SVG looks
 *  consistent and aligns optically inside a 20px Kbd. */
function Arrow({ dir }: { dir: 'left' | 'right' | 'up' | 'down' }) {
  const rot = { left: 180, right: 0, up: -90, down: 90 }[dir];
  return (
    <svg
      width="9" height="9" viewBox="0 0 10 10"
      fill="none" stroke="currentColor"
      stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"
      style={{ transform: `rotate(${rot}deg)`, display: 'block' }}
    >
      <path d="M1.6 5h6.8" />
      <path d="M5.4 2l3 3-3 3" />
    </svg>
  );
}

const ArrowL = <Arrow dir="left" />;
const ArrowR = <Arrow dir="right" />;
const ArrowU = <Arrow dir="up" />;
const ArrowD = <Arrow dir="down" />;

/** Key pill — mirrors the Mac OS shortcut-card aesthetic: filled rounded
 *  badge with compact glyph. Inherits the modal's font (Arial).
 *
 *  Active vs inactive shifts shade rather than hue — `--fg-a-25` reads
 *  as a soft press-target on either theme; `--fg-a-50` lifts the active
 *  card's keys to read as the focused row. Glyph stays at high opacity
 *  via `--text-bright` so the key cap reads cleanly on both shades. */
function Kbd({ children, dark }: { children: any; dark?: boolean }) {
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
      minWidth: 22, height: 20,
      padding: '0 6px',
      background: dark ? 'var(--fg-a-50)' : 'var(--fg-a-25)',
      color: 'var(--text-bright)',
      transition: 'background var(--dur-base) var(--ease-out)',
      borderRadius: 'var(--radius-md)',
      fontFamily: 'inherit',
      fontSize: 'var(--fs-md)',
      fontWeight: 600,
      letterSpacing: '0.3px',
      lineHeight: 1,
      whiteSpace: 'nowrap',
    }}>
      {children}
    </span>
  );
}

function Combo({ keys, dark }: { keys: any[]; dark?: boolean }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
      {keys.map((k, i) => (
        <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
          <Kbd dark={dark}>{k}</Kbd>
          {i < keys.length - 1 && (
            <span style={{ color: 'var(--text-dim)', fontSize: 'var(--fs-md)' }}>+</span>
          )}
        </span>
      ))}
    </span>
  );
}

interface Row {
  keys: any[] | string;
  label: string;
  action?: string;
}

interface Section {
  title: string;
  rows: Row[];
}

const SECTIONS: Section[] = [
  {
    title: 'Playback',
    rows: [
      { keys: 'Space', label: 'Play / pause' },
      { keys: [ArrowL, ArrowR], label: 'Step one frame' },
      { keys: ['⇧', ArrowL, ArrowR], label: 'Scrub by step' },
      { keys: 'Home', label: 'Go to start' },
      { keys: 'End', label: 'Go to end' },
    ],
  },
  {
    title: 'History',
    rows: [
      { keys: ['⌘', 'Z'], label: 'Undo' },
      { keys: ['⌘', '⇧', 'Z'], label: 'Redo' },
      { keys: ['⌘', 'E'], label: 'Export…' },
    ],
  },
  {
    title: 'Canvas',
    rows: [
      { keys: [ArrowL, ArrowU, ArrowD, ArrowR], label: 'Nudge selected layer' },
      { keys: ['⇧', ArrowL, ArrowU, ArrowD, ArrowR], label: 'Big nudge' },
      { keys: 'Drag', action: 'on circle', label: 'Move layer' },
      { keys: ['⇧', 'Drag'], label: 'Axis-lock move' },
    ],
  },
  {
    title: 'Timeline',
    rows: [
      { keys: 'Click', action: 'kf / segment', label: 'Select one' },
      { keys: ['⇧', 'Click'], label: 'Add to multi-select' },
      { keys: ['⇧', 'Drag'], action: 'on empty', label: 'Box-select (additive)' },
      { keys: 'Drag', action: 'kf / segment', label: 'Move' },
      { keys: ['⇧', 'Drag'], action: 'kf / segment', label: 'Snap drag (10/20/30 fr)' },
      { keys: ['⌘', 'Scroll'], label: 'Zoom timeline' },
    ],
  },
];

export function ShortcutsModal({ onClose }: Props) {
  // Section hover state — hovering one card lifts it (subtle gray fill)
  // and fades the rest to 20% so the eye lands on the focused group.
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  return (
    <UIModal onClose={onClose} title="Shortcuts" maxWidth={720} padding="14px">
      <div style={{
        // Arial — mirrors the Mac shortcut-card reference and reads
        // more compact than DM Mono for descriptive prose.
        fontFamily: 'Arial, var(--font-sans)',
        marginTop: 10,
        display: 'grid',
        gridTemplateColumns: 'repeat(2, 1fr)',
        gap: 8,
        alignContent: 'start',
        overflowY: 'auto',
      }}>
        {SECTIONS.map((section, i) => (
          <SectionCard
            key={section.title}
            section={section}
            // Default = all cards dim. Hovering one card lifts ITS keys
            // to the brighter shade, leaving the rest dim. Inverting the
            // earlier "all-dark-by-default, hover-fades-others" treatment
            // — the brighten-on-hover reads as a positive signal so the
            // hover affordance is discoverable, where before the hover
            // narrowing was invisible until you'd already discovered it.
            dark={hoverIdx === i}
            onEnter={() => setHoverIdx(i)}
            onLeave={() => setHoverIdx(prev => prev === i ? null : prev)}
          />
        ))}
      </div>
    </UIModal>
  );
}

function SectionCard({ section, dark, onEnter, onLeave }: {
  section: Section;
  dark: boolean;
  onEnter: () => void;
  onLeave: () => void;
}) {
  return (
    <div
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
      style={{
        border: '0.5px solid var(--outline-panel)',
        borderRadius: 'var(--radius-xl)',
        padding: 16,
      }}
    >
      <div style={{
        fontSize: 'var(--fs-sm)', color: 'var(--text-dim)',
        textTransform: 'uppercase', letterSpacing: '0.8px',
        marginBottom: 16,
      }}>
        {section.title}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {section.rows.map((r, i) => <RowItem key={i} row={r} dark={dark} />)}
      </div>
    </div>
  );
}

function RowItem({ row, dark }: { row: Row; dark?: boolean }) {
  const keys = Array.isArray(row.keys) ? row.keys : [row.keys];
  return (
    <div style={{
      display: 'grid',
      gridTemplateColumns: 'auto 1fr',
      alignItems: 'center',
      gap: 10,
    }}>
      <Combo keys={keys} dark={dark} />
      <span style={{ fontSize: 'var(--fs-lg)', color: 'var(--text)' }}>
        {row.action && (
          <span style={{ color: 'var(--text-dim)', fontStyle: 'italic', marginRight: 6 }}>
            {row.action}
          </span>
        )}
        {row.label}
      </span>
    </div>
  );
}
