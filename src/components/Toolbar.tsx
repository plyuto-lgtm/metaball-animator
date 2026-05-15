import { useState, useEffect, useRef } from 'preact/hooks';
import type { RefObject, ComponentChildren } from 'preact';
import {
  project, showDebug, snapToSlots, slotSize, clipToCanvas, cameraZoom, zoomCommand,
  nudgeStep, nudgeStepShift, setProjectName,
} from '../model/store';
import { undo, redo, canUndo, canRedo } from '../model/history';
import { Undo, Redo, Bug, Download, NavArrowRight, ViewGrid, FrameAltEmpty } from 'iconoir-react';
import { UIButton, UIToggle, UISegmented } from './UI';
import { ConnectionDropdownContent } from './ConnectionParams';
import { themeChoice, setTheme, type ThemeChoice } from '../model/theme';
import { ShortcutsModal } from './ShortcutsModal';
import { startOnboarding } from './Onboarding';
import { ProjectsSheet } from './ProjectsSheet';

interface Props {
  onExport: () => void;
}

export function Toolbar({ onExport }: Props) {
  const sep = <div style={{ width: '1px', height: '16px', background: 'var(--border)' }} />;
  const [showProjects, setShowProjects] = useState(false);
  // Inline-rename mode for the toolbar's project-name span. Triggered by
  // a direct double-click on the name OR by the File menu's "Rename…"
  // item. Inline edit is preferred over `window.prompt` (some browsers
  // suppress prompts dispatched from popover-close handlers) and over a
  // dedicated rename modal (overkill for a 1-field operation).
  const [renaming, setRenaming] = useState(false);
  // Controlled value during edit. Decouples the input from
  // `project.value.name` so re-renders mid-edit (triggered by side
  // effects like the width-grow `setState`) don't reset/concatenate the
  // text. A Preact-with-`defaultValue` quirk turned typing "Test" into
  // "TestTest" before this refactor — controlled input is the fix.
  const [renameValue, setRenameValue] = useState('');
  const renameInputRef = useRef<HTMLInputElement>(null);
  const projectNameRef = useRef<HTMLSpanElement>(null);
  const measureRef = useRef<HTMLSpanElement>(null);
  // Width the input is clamped to. Starts at the displayed title's
  // current rendered width so the swap feels in-place, then grows on
  // every keystroke up to `RENAME_MAX_WIDTH`.
  const [renameWidth, setRenameWidth] = useState<number>(0);
  const RENAME_MIN_WIDTH = 60;
  const RENAME_MAX_WIDTH = 320;
  // 12px of slop = 6px left + 6px right padding inside the input.
  const RENAME_PAD = 12;

  /** Resize the input to fit its current value, capped at the max width.
   *  Measured via a hidden span that mirrors the input's font metrics so
   *  the grow rate matches the actual rendered glyphs. */
  const fitRenameWidth = (value: string) => {
    const m = measureRef.current;
    if (!m) return;
    m.textContent = value || project.value.name; // never collapse to 0
    const w = m.offsetWidth + RENAME_PAD;
    setRenameWidth((prev) => Math.max(prev, Math.min(RENAME_MAX_WIDTH, w)));
  };

  const enterRename = () => {
    const startW = projectNameRef.current?.offsetWidth ?? RENAME_MIN_WIDTH;
    setRenameWidth(Math.max(RENAME_MIN_WIDTH, Math.min(RENAME_MAX_WIDTH, startW)));
    setRenameValue(project.value.name);
    setRenaming(true);
  };

  useEffect(() => {
    if (!renaming) return;
    // Defer focus by one frame so the input is mounted before we touch it.
    const id = requestAnimationFrame(() => {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    });
    return () => cancelAnimationFrame(id);
  }, [renaming]);

  const commitRename = () => {
    const trimmed = renameValue.trim();
    if (trimmed && trimmed !== project.value.name) setProjectName(trimmed);
    setRenaming(false);
  };

  return (
    <>
      <div class="toolbar" data-tour="toolbar">
        {/* ── Projects switcher (opens a side sheet of saved projects) ──
            Ghost variant so the icon sits flush with the brand wordmark
            without a competing chrome border. */}
        <UIButton
          icon
          variant="ghost"
          active={showProjects}
          onClick={() => setShowProjects(true)}
          title="Projects"
        >
          <ViewGrid width={16} height={16} />
        </UIButton>

        {/* ── Identity + menus ──
            The project name is capped at 160px and middle-truncated so a
            long "My Animations Copy Copy" still reveals both ends. CSS
            text-overflow only end-truncates, so we do it in JS.
            Double-click swaps to an inline editor — same affordance the
            File menu's Rename… item triggers. */}
        {renaming ? (
          <input
            key="rename-input"
            ref={renameInputRef}
            type="text"
            value={renameValue}
            onInput={(e) => {
              const next = (e.currentTarget as HTMLInputElement).value;
              setRenameValue(next);
              fitRenameWidth(next);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitRename();
              else if (e.key === 'Escape') { e.stopPropagation(); setRenaming(false); }
            }}
            onBlur={commitRename}
            style={{
              width: `${renameWidth}px`,
              flexShrink: 0,
              minWidth: 0,
              height: 24,
              padding: '0 6px',
              fontFamily: "'Instrument Serif', serif",
              fontSize: 20,
              color: 'var(--text-bright)',
              background: 'var(--fg-a-04)',
              border: '1px solid var(--accent)',
              borderRadius: 4,
              transition: 'width var(--dur-fast) var(--ease-out)',
            }}
          />
        ) : (
          <span
            key="project-name-span"
            ref={projectNameRef}
            class="project-name"
            title={project.value.name}
            onDblClick={enterRename}
            style={{ maxWidth: '160px', display: 'inline-block', overflow: 'hidden', whiteSpace: 'nowrap', cursor: 'text' }}
          >
            {middleTruncate(project.value.name, 18)}
          </span>
        )}
        {/* Hidden measurement span — mirrors the input's font metrics so
            `offsetWidth` returns the rendered text width as the user
            types. Lives off-screen so layout never reflows around it. */}
        <span
          ref={measureRef}
          aria-hidden="true"
          style={{
            position: 'absolute',
            visibility: 'hidden',
            pointerEvents: 'none',
            whiteSpace: 'pre',
            fontFamily: "'Instrument Serif', serif",
            fontSize: 20,
            left: 0,
            top: 0,
          }}
        />
        <div style={{ display: 'flex', alignItems: 'center', gap: '2px', marginLeft: '6px' }}>
          <AboutMenu />
          <FileMenu onExportModal={onExport} onStartRename={enterRename} />
          <SettingsMenu />
        </div>

        <div class="spacer" />

        {/* ── Dev toggles — snap-to-pixel is now an unconditional on
            (default in `model/store.ts`); no UI toggle.
            "Snap to slots" snaps circle positions to a 20px grid so
            arrangements feel evenly spaced without manual nudging. */}
        <UIButton icon active={snapToSlots.value} onClick={() => { snapToSlots.value = !snapToSlots.value; }} title="Snap to slots">
          <FrameAltEmpty width={16} height={16} />
        </UIButton>
        <UIButton icon active={showDebug.value} onClick={() => { showDebug.value = !showDebug.value; }} title="Debug">
          <Bug width={16} height={16} />
        </UIButton>

        {sep}

        {/* ── View ── */}
        <ZoomDropdown />

        {sep}

        {/* ── History ── */}
        <UIButton icon onClick={undo} disabled={!canUndo()} title="Undo (Cmd+Z)">
          <Undo width={16} height={16} />
        </UIButton>
        <UIButton icon onClick={redo} disabled={!canRedo()} title="Redo (Cmd+Shift+Z)">
          <Redo width={16} height={16} />
        </UIButton>

        {sep}

        {/* ── Primary action: Export ── */}
        <UIButton variant="primary" onClick={onExport} title="Export" noTooltip><Download width={16} height={16} /> Export</UIButton>
      </div>
      {showProjects && <ProjectsSheet onClose={() => setShowProjects(false)} />}
    </>
  );
}

/** Middle-ellipsis a string when it exceeds `max` characters. CSS's
 *  `text-overflow: ellipsis` can only chop the END — useful for paths and
 *  IDs where the suffix often disambiguates duplicates ("Foo Copy",
 *  "Foo Copy Copy"). Splits the budget evenly, with a single ellipsis
 *  glyph between the two halves. */
function middleTruncate(s: string, max: number): string {
  if (s.length <= max) return s;
  const keep = max - 1; // reserve one slot for the ellipsis
  const head = Math.ceil(keep / 2);
  const tail = Math.floor(keep / 2);
  return `${s.slice(0, head)}…${s.slice(-tail)}`;
}

// ─── Dropdown shell hook ────────────────────────────────────────────
// All three menu buttons (About/File/Settings) share the same open-state
// + outside-click-close pattern; hoist it so each component is just its
// content, not boilerplate.
function useDropdown(): {
  open: boolean;
  setOpen: (v: boolean) => void;
  ref: RefObject<HTMLDivElement>;
} {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  return { open, setOpen, ref };
}

// ─── App metadata ───────────────────────────────────────────────────
// Version comes from package.json; "Updated" comes from HEAD's commit
// date. Both are injected at build time — see `vite.config.ts`'s
// `define` block. Trailing `.0` patch is dropped so a 1.0.0 release
// reads as "1.0" in the UI without lying about semver in the source of
// truth.
const APP_VERSION = __APP_VERSION__.replace(/\.0$/, '');
const APP_UPDATED = __APP_UPDATED__;

// ─── About Menu ─────────────────────────────────────────────────────

function AboutMenu() {
  const { open, setOpen, ref } = useDropdown();
  const [showShortcuts, setShowShortcuts] = useState(false);
  return (
    <div class="dropdown" ref={ref}>
      <UIButton size="sm" variant="ghost" active={open} onClick={() => setOpen(!open)}>
        About
      </UIButton>
      {open && (
        <div class="dropdown-menu" style={{ left: 0, right: 'auto', minWidth: '240px', top: '100%', marginTop: '4px', padding: '12px' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ fontFamily: "'Instrument Serif', serif", fontSize: '22px', color: 'var(--blob)', lineHeight: 1 }}>
              Metaballer
            </div>
            <InfoRow label="Version" value={APP_VERSION} />
            <InfoRow label="Updated" value={APP_UPDATED} />
            <InfoRow label="Created by" value={
              <>
                <InlineLink href="https://plyuto.design">Oleksandr Pliuto</InlineLink>
                {' & Claude Code'}
              </>
            } />
            {/* Hairline separator + Shortcuts row — styled as an inline link
                so it sits inside the About card without the heavier dropdown
                hover-row treatment. */}
          </div>
          <div class="dropdown-sep" style={{ margin: '8px -12px 0' }} />
          <div style={{ margin: '0 -12px -12px', padding: '4px' }}>
            <button
              class="dropdown-item"
              onClick={() => { setOpen(false); setShowShortcuts(true); }}
            >
              Shortcuts
            </button>
            <button
              class="dropdown-item"
              onClick={() => { setOpen(false); startOnboarding(); }}
            >
              Tutorial
            </button>
          </div>
        </div>
      )}
      {showShortcuts && <ShortcutsModal onClose={() => setShowShortcuts(false)} />}
    </div>
  );
}

/** Two-line label/value row in the About dropdown. `value` accepts
 *  arbitrary children so callers can mix inline links into the line
 *  (e.g. linking just the author's name in "Created by"). */
function InfoRow({ label, value }: {
  label: string;
  value: ComponentChildren;
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
      <span style={{
        fontSize: 'var(--fs-xs)', color: 'var(--text-dim)',
        textTransform: 'uppercase', letterSpacing: '0.8px',
      }}>{label}</span>
      <span style={{ fontSize: 'var(--fs-md)', color: 'var(--text)' }}>{value}</span>
    </div>
  );
}

/** Bright inline anchor used inside `InfoRow` values. Hover reveals an
 *  underline so the link affordance is discoverable without painting a
 *  permanent rule under every link. */
function InlineLink({ href, children }: { href: string; children: ComponentChildren }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      style={{
        color: 'var(--text-bright)',
        textDecoration: 'none',
        cursor: 'pointer',
      }}
      onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.textDecoration = 'underline'; }}
      onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.textDecoration = 'none'; }}
    >
      {children}
    </a>
  );
}

// ─── File Menu ──────────────────────────────────────────────────────

function FileMenu({ onStartRename }: { onExportModal: () => void; onStartRename: () => void }) {
  const { open, setOpen, ref } = useDropdown();
  const vp = project.value.viewport;

  const doRename = () => {
    // Hand off to the toolbar's inline editor — no `window.prompt`
    // (suppressed when triggered from a popover-close handler in some
    // browsers) and no rename modal.
    setOpen(false);
    onStartRename();
  };

  const updateW = (v: number) => {
    if (v > 0) project.value = { ...project.value, viewport: { ...vp, width: v } };
  };
  const updateH = (v: number) => {
    if (v > 0) project.value = { ...project.value, viewport: { ...vp, height: v } };
  };

  return (
    <div class="dropdown" ref={ref}>
      <UIButton size="sm" variant="ghost" active={open} onClick={() => setOpen(!open)}>
        File
      </UIButton>
      {open && (
        <div class="dropdown-menu" style={{ left: 0, right: 'auto', minWidth: '188px', top: '100%', marginTop: '4px' }}>
          <button class="dropdown-item" onClick={doRename}>Rename…</button>

          {/* Size: inline W/H inputs so the menu doesn't need a nested
              popover. The CanvasSizeDropdown's preset list lived here
              before we collapsed that control into this menu. */}
          <div class="dropdown-sep" />
          <div style={{ padding: '6px 12px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div style={{
              fontSize: 'var(--fs-xs)', color: 'var(--text-dim)',
              textTransform: 'uppercase', letterSpacing: '0.8px',
              flexShrink: 0,
            }}>Size</div>
            <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
              <input
                type="number" value={vp.width} min={100} max={7680}
                style={{ width: '48px' }}
                onChange={e => updateW(parseInt((e.target as HTMLInputElement).value, 10))}
              />
              <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-dim)' }}>×</span>
              <input
                type="number" value={vp.height} min={100} max={4320}
                style={{ width: '48px' }}
                onChange={e => updateH(parseInt((e.target as HTMLInputElement).value, 10))}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Settings Menu ──────────────────────────────────────────────────

function SettingsMenu() {
  const { open, setOpen, ref } = useDropdown();
  // Which section's submenu is currently hovered open. Hover-driven rather
  // than click-driven — matches how native desktop menus expose nested
  // settings. A short close-delay (see `scheduleLeave`) keeps the submenu
  // open while the cursor crosses the 4px gap between parent row and
  // submenu panel, and lets the pointer travel Geometry→Nudge without
  // flicker.
  const [hovered, setHovered] = useState<null | 'geometry' | 'nudge'>(null);
  const leaveTimer = useRef<number | null>(null);

  const cancelLeave = () => {
    if (leaveTimer.current != null) {
      clearTimeout(leaveTimer.current);
      leaveTimer.current = null;
    }
  };
  const enterItem = (id: 'geometry' | 'nudge') => {
    cancelLeave();
    setHovered(id);
  };
  const scheduleLeave = () => {
    cancelLeave();
    leaveTimer.current = window.setTimeout(() => {
      setHovered(null);
      leaveTimer.current = null;
    }, 150);
  };

  // Close any pending timer when the dropdown itself closes — otherwise a
  // stale timer could fire after re-open and surprise-close a submenu.
  useEffect(() => {
    if (!open) cancelLeave();
    return cancelLeave;
  }, [open]);

  return (
    <div class="dropdown" ref={ref}>
      <UIButton size="sm" variant="ghost" active={open} onClick={() => { setOpen(!open); setHovered(null); }}>
        Settings
      </UIButton>
      {open && (
        <div class="dropdown-menu" style={{ left: 0, right: 'auto', top: '100%', marginTop: '4px', minWidth: '188px' }}>
          {/* Second-level submenus — open on hover to the right of the
              parent row. Menu widths are driven by the panel contents
              (Geometry has its own intrinsic width). */}
          <SubmenuItem
            label="Geometry"
            hovered={hovered === 'geometry'}
            onEnter={() => enterItem('geometry')}
            onLeave={scheduleLeave}
          >
            <div style={{ minWidth: '260px' }}>
              <ConnectionDropdownContent />
            </div>
          </SubmenuItem>

          <SubmenuItem
            label="Nudge"
            hovered={hovered === 'nudge'}
            onEnter={() => enterItem('nudge')}
            onLeave={scheduleLeave}
          >
            <NudgeControls />
          </SubmenuItem>

          {/* Inline single-row Slot size control. One number — no need
              for a submenu; an inline row keeps the value reachable in
              one hover, and reads as a sibling of the toolbar's "Snap
              to slots" toggle that consumes this value. */}
          <div style={{ padding: '6px 12px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ flex: 1, fontSize: 'var(--fs-md)', color: 'var(--text)' }}>Slot</span>
            <input
              type="number"
              value={slotSize.value}
              min={1}
              max={400}
              style={{ width: '44px' }}
              onChange={(e) => {
                const v = parseInt((e.target as HTMLInputElement).value, 10);
                if (!isNaN(v)) slotSize.value = Math.max(1, Math.min(400, v));
              }}
            />
            <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-dim)' }}>px</span>
          </div>

          <div class="dropdown-sep" />

          {/* Quick-flip toggle — sits directly above the theme tabs so the
              two "visible-at-a-glance" controls group together at the
              bottom of the menu. The row is a `div` with role="button"
              (not a `<button>`) because UIToggle itself renders a button
              and the nested-button pattern fails a11y rules and warns
              in the console. UIToggle's onClick already
              `stopPropagation`s, so toggle clicks land on the toggle
              alone; row clicks (or Enter/Space) flip the value via the
              row handler. */}
          <div
            role="button"
            tabIndex={0}
            class={`dropdown-item ${clipToCanvas.value ? 'active' : ''}`}
            onClick={() => { clipToCanvas.value = !clipToCanvas.value; }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                clipToCanvas.value = !clipToCanvas.value;
              }
            }}
          >
            <span style={{ flex: 1 }}>Clip to canvas</span>
            <UIToggle
              checked={clipToCanvas.value}
              onChange={(v) => { clipToCanvas.value = v; }}
            />
          </div>

          <div class="dropdown-sep" />

          {/* Theme picker — horizontal segmented tab pinned to the
              bottom of the Settings menu. Demoted from a full submenu
              since it's only ever a three-way choice; a segment tab
              reveals all options at a glance with one click. */}
          <ThemeSegment />
        </div>
      )}
    </div>
  );
}

/** A parent row with a right-side submenu that opens on hover.
 *
 *  The outer wrapper owns the hover state via onMouseEnter/onMouseLeave
 *  so the cursor can travel freely between the parent row and the floating
 *  submenu panel without flicker. The submenu positions at `left: 100%`
 *  of the wrapper — tucked snug against the parent dropdown's right edge
 *  with a small marginLeft so the border seams read as distinct panels.
 */
function SubmenuItem({ label, hovered, onEnter, onLeave, children }: {
  label: string;
  hovered: boolean;
  onEnter: () => void;
  onLeave: () => void;
  children: ComponentChildren;
}) {
  return (
    <div
      style={{ position: 'relative' }}
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
    >
      <button class={`dropdown-item ${hovered ? 'active' : ''}`}>
        <span style={{ flex: 1 }}>{label}</span>
        <NavArrowRight width={14} height={14} color="var(--text-dim)" />
      </button>
      {hovered && (
        <div
          class="dropdown-menu"
          style={{
            // Sit to the right of the parent, aligned to this row's top
            // edge. The -4px top nudge compensates for the parent menu's
            // own 4px padding so the submenu's first row lines up with
            // this item visually.
            left: '100%',
            right: 'auto',
            top: '-4px',
            marginLeft: '4px',
            // Override the glass variant with a solid panel background.
            // A nested `backdrop-filter` inside a parent that already has
            // one can't sample the page behind it (it samples the already-
            // blurred parent layer), so the submenu reads as just
            // see-through. Dropping to the opaque `--bg-panel` keeps the
            // submenu legible against busy canvas content.
            background: 'var(--bg-panel)',
            backdropFilter: 'none',
            WebkitBackdropFilter: 'none',
          }}
        >
          {children}
        </div>
      )}
    </div>
  );
}

/** Three-way segmented tab for theme choice. Lives at the bottom of the
 *  Settings dropdown — all options are visible at once (unlike a submenu),
 *  which suits a three-way choice that's cheap to expose inline. */
function ThemeSegment() {
  const choice = themeChoice.value;
  const options: { id: ThemeChoice; label: string }[] = [
    { id: 'light', label: 'Light' },
    { id: 'dark',  label: 'Dark'  },
    { id: 'auto',  label: 'Auto'  },
  ];
  return (
    <div style={{ padding: '6px 8px 8px' }}>
      <UISegmented
        options={options}
        value={choice}
        onChange={(v) => setTheme(v)}
        height={22}
        fontSize="var(--fs-md)"
      />
    </div>
  );
}

function NudgeControls() {
  const update = (which: 'step' | 'shift', raw: number) => {
    const v = Math.max(1, Math.min(999, Math.round(raw)));
    if (which === 'step') nudgeStep.value = v;
    else nudgeStepShift.value = v;
  };

  return (
    <div style={{ padding: '10px 12px', width: '150px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <NudgeRow
        label="Small"
        value={nudgeStep.value}
        onChange={v => update('step', v)}
      />
      <NudgeRow
        label="Big"
        value={nudgeStepShift.value}
        onChange={v => update('shift', v)}
      />
    </div>
  );
}

function NudgeRow({ label, value, onChange }: {
  label: string; value: number; onChange: (v: number) => void;
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
      <span style={{ flex: 1, fontSize: 'var(--fs-md)', color: 'var(--text)' }}>{label}</span>
      <input
        type="number"
        value={value}
        min={1}
        max={999}
        style={{ width: '44px' }}
        onChange={e => onChange(parseInt((e.target as HTMLInputElement).value, 10))}
      />
      <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-dim)' }}>px</span>
    </div>
  );
}

// ─── Zoom Dropdown ───

const ZOOM_PRESETS = [
  { label: 'Fit', value: -1 },
  { label: '50%', value: 0.5 },
  { label: '75%', value: 0.75 },
  { label: '100%', value: 1 },
  { label: '200%', value: 2 },
];

function ZoomDropdown() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const zoom = cameraZoom.value;

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const setZoom = (value: number) => {
    zoomCommand.value = { zoom: value, centerOnCanvas: true };
    setOpen(false);
  };

  return (
    <div class="dropdown" ref={ref}>
      <UIButton active={open} onClick={() => setOpen(!open)} style={{ fontVariantNumeric: 'tabular-nums', minWidth: '52px' }}>
        {Math.round(zoom * 100)}%
      </UIButton>
      {open && (
        <div class="dropdown-menu" style={{ top: '100%', marginTop: '4px' }}>
          {ZOOM_PRESETS.map(p => (
            <button
              key={p.label}
              class={`dropdown-item ${p.value > 0 && Math.abs(zoom - p.value) < 0.01 ? 'active' : ''}`}
              onClick={() => setZoom(p.value)}
            >
              {p.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

