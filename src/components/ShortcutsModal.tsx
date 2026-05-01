import { useEffect, useState } from 'preact/hooks';
import { resolvedTheme } from '../model/theme';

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
 *  badge with compact glyph. Inherits the modal's font (Arial). */
function Kbd({ children, dark }: { children: any; dark?: boolean }) {
  // Neutral grays — the project's --text/--text-dim tokens carry a warm
  // tint that doesn't match the rest of the chrome here. Hex values stay
  // theme-stable.
  //
  // Dark mode: stay in the gray family with a white glyph (a "key on a
  // mech keyboard" look). Inactive = mid-gray, active = brighter gray.
  // Light mode: the existing inversion still reads best — dark glyph on
  // a gray pill or dark pill on white.
  const isDark = resolvedTheme.value === 'dark';
  const bg = isDark
    ? (dark ? '#3a3a3a' : '#222224')
    : (dark ? '#1a1a1a' : '#8a8a8a');
  const fg = isDark ? '#ffffff' : '#ffffff';
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
      minWidth: 22, height: 20,
      padding: '0 6px',
      background: bg,
      color: fg,
      transition: 'background 0.6s ease, color 0.6s ease',
      borderRadius: 4,
      fontFamily: 'inherit',
      fontSize: 11,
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
            <span style={{ color: 'var(--text-dim)', fontSize: 11 }}>+</span>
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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      class="modal-backdrop"
      style={{
        position: 'fixed', inset: 0, zIndex: 100,
        background: 'rgba(0,0,0,0.6)',
        backdropFilter: 'blur(4px)',
        WebkitBackdropFilter: 'blur(4px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        class="modal-panel"
        style={{
          background: 'var(--bg-panel)',
          border: '0.5px solid var(--outline-panel)',
          borderRadius: '10px',
          boxShadow: 'var(--shadow-panel)',
          padding: '14px',
          width: '100%',
          maxWidth: '720px',
          maxHeight: 'calc(100vh - 48px)',
          display: 'flex', flexDirection: 'column', gap: '12px',
          // Arial — mirrors the Mac shortcut-card reference and reads
          // more compact than DM Mono for descriptive prose.
          fontFamily: 'Arial, system-ui, sans-serif',
        }}
      >
        {/* Match Export's header: serif title in-flow, no separator bar. */}
        <div style={{
          fontSize: 20,
          color: 'var(--text-bright)',
          fontFamily: "'Instrument Serif', serif",
          lineHeight: 1,
          marginBottom: 10,
        }}>
          Shortcuts
        </div>

        <div style={{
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
              // Buttons stay dark until SOMETHING is hovered, at which point
              // only the hovered card keeps the active color and the rest
              // fade to the inactive gray. The default "everything dark"
              // state reads as a confident reference card; on hover, focus
              // narrows to the section the user is reading.
              dark={hoverIdx === null || hoverIdx === i}
              onEnter={() => setHoverIdx(i)}
              onLeave={() => setHoverIdx(prev => prev === i ? null : prev)}
            />
          ))}
        </div>
      </div>
    </div>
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
        borderRadius: 8,
        padding: 16,
      }}
    >
      <div style={{
        fontSize: 10, color: 'var(--text-dim)',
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
      <span style={{ fontSize: 13, color: 'var(--text)' }}>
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
