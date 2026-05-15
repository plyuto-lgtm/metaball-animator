import { useEffect, useRef, useState } from 'preact/hooks';
import { Xmark, Plus, Copy, EditPencil, Trash, MoreVert, Refresh } from 'iconoir-react';
import {
  projectsIndex, currentProjectId, MAX_PROJECTS,
  listProjects, switchProject, createProject, duplicateProject,
  renameProject, deleteProject, clearAllProjects,
  type ProjectMeta,
} from '../model/projects';
import { UIButton, UIModal } from './UI';

interface Props {
  onClose: () => void;
}

/** Side sheet anchored to the left edge of the viewport. Lists every
 *  project saved in this browser, plus row-level actions (rename,
 *  duplicate, delete) and a "New" button capped at MAX_PROJECTS.
 *
 *  Entry/exit motion follows Emil's drawer playbook: the panel slides
 *  in from its anchor edge using the iOS drawer curve, the backdrop
 *  cross-fades. Keeps the user spatially oriented — they see WHERE the
 *  sheet came from, so closing it has an obvious target. No backdrop
 *  blur (per intentional choice): a strong blur on the live editor
 *  steals attention from the sheet's own content. */
type Tab = 'mine' | 'showcases';

export function ProjectsSheet({ onClose }: Props) {
  // Subscribe to the index signal so the list re-renders whenever a
  // CRUD action mutates it.
  const _ = projectsIndex.value;
  const list = listProjects();
  const currentId = currentProjectId.value;
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  // Two-step confirm for "Clear all" — destructive, irreversible, hits
  // every saved project. Inline confirm (no modal) keeps the action
  // close to its trigger so the user understands the scope.
  const [pendingClearAll, setPendingClearAll] = useState(false);
  // Top-level navigation. "mine" shows the user's own saved projects;
  // "showcases" is reserved for curated demo scenes (placeholder for now).
  const [tab, setTab] = useState<Tab>('mine');

  // Close on Escape unless an inline editor is open — Esc inside an
  // input should cancel that edit instead of dismissing the sheet.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !renamingId && !pendingDelete) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, renamingId, pendingDelete]);

  const atCap = list.length >= MAX_PROJECTS;

  const onNew = () => {
    if (atCap) return;
    createProject();
    onClose();
  };

  return (
    <div
      class="projects-backdrop"
      onClick={onClose}
      style={{ position: 'fixed', inset: 0, zIndex: 1000 }}
    >
      <div
        class="projects-sheet"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Local-storage notice + close button — the close pin moves
            here, above the tabs, so dismissing the sheet is the very
            first control reachable. The storage caveat reads alongside
            it as a quiet preamble. */}
        <div class="projects-sheet-notice">
          <span style={{
            fontFamily: 'Inter, system-ui, sans-serif',
            fontSize: 'var(--fs-md)',
            lineHeight: 1.45,
            color: 'var(--text-dim)',
            flex: 1,
            textWrap: 'pretty',
          }}>
            Saved to this browser only. Projects don't sync between devices —
            export to keep a copy elsewhere.
          </span>
          <button
            onClick={onClose}
            aria-label="Close"
            class="ui-btn"
            style={{
              width: 32, height: 32,
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              alignSelf: 'flex-start',
              flexShrink: 0,
              border: 'none', borderRadius: 4,
              color: 'var(--text)', cursor: 'pointer',
            }}
          >
            <Xmark width={16} height={16} />
          </button>
        </div>

        {/* Header — tabs on the left (My projects / Showcases). The
            close button moved up to `.projects-sheet-notice` so this
            row is now navigation-only. */}
        <div class="projects-sheet-header">
          <div class="projects-sheet-tabs" role="tablist">
            <TabButton
              active={tab === 'mine'}
              onClick={() => setTab('mine')}
              count={list.length}
            >My projects</TabButton>
            <TabButton
              active={tab === 'showcases'}
              onClick={() => setTab('showcases')}
            >Showcases</TabButton>
          </div>
        </div>

        {tab === 'showcases' ? (
          <ShowcasesPanel />
        ) : (
        <>
        {/* New project row — counter sits OUTSIDE the button on the right
            of the row so the button itself stays a clean call-to-action.
            Hoisting the counter out also makes it independently clickable
            (touch target stays accurate even at the cap). */}
        <div class="projects-sheet-newrow">
          <UIButton
            onClick={onNew}
            disabled={atCap}
            title={atCap ? `Limit of ${MAX_PROJECTS} projects reached` : 'Create a new empty project'}
            style={{ flex: 1, justifyContent: 'flex-start' }}
          >
            <Plus width={14} height={14} />
            <span>New project</span>
          </UIButton>
          <span style={{
            fontFamily: "'DM Mono', monospace",
            fontSize: 'var(--fs-xs)', color: 'var(--text-dim)',
            fontVariantNumeric: 'tabular-nums',
            flexShrink: 0,
          }}>{list.length}/{MAX_PROJECTS}</span>
        </div>

        {/* List — rows separated by a 1px gap so each project reads as
            its own card, not a blurry stack. The hover/current bg makes
            the gap visible without needing dividers. */}
        <div style={{
          flex: 1, overflowY: 'auto', padding: '4px 8px',
          minHeight: 0, display: 'flex', flexDirection: 'column', gap: '1px',
        }}>
          {list.map(meta => (
            <ProjectRow
              key={meta.id}
              meta={meta}
              isCurrent={meta.id === currentId}
              isRenaming={renamingId === meta.id}
              isPendingDelete={pendingDelete === meta.id}
              atCap={atCap}
              onSelect={() => { switchProject(meta.id); onClose(); }}
              onStartRename={() => setRenamingId(meta.id)}
              onCommitRename={(name) => { renameProject(meta.id, name); setRenamingId(null); }}
              onCancelRename={() => setRenamingId(null)}
              onDuplicate={() => { duplicateProject(meta.id); }}
              onAskDelete={() => setPendingDelete(meta.id)}
              onConfirmDelete={() => { deleteProject(meta.id); setPendingDelete(null); }}
              onCancelDelete={() => setPendingDelete(null)}
            />
          ))}
        </div>
        </>
        )}

        {/* Footer — only the destructive reset action lives here now;
            the explanatory copy moved up to `.projects-sheet-notice`
            above the tabs so the user reads the storage caveat first. */}
        <div class="projects-sheet-footer">
          <UIButton
            size="sm"
            variant="danger"
            onClick={() => setPendingClearAll(true)}
            title="Wipe all projects and replay the tutorial"
            noTooltip
            style={{ border: 'none', gap: 8 }}
          >
            <Refresh width={14} height={14} />
            Clear data
          </UIButton>
        </div>
      </div>
      {pendingClearAll && (
        <ClearAllConfirm
          onCancel={() => setPendingClearAll(false)}
          onConfirm={() => { clearAllProjects(); setPendingClearAll(false); }}
        />
      )}
    </div>
  );
}

/** Destructive-confirm modal for the "Clear data" footer action.
 *  Wraps `UIModal` with a fixed copy block + two-action footer. Lives
 *  above the sheet via a higher `zIndex` so the backdrop dims both the
 *  editor *and* the sheet behind it — makes the irreversibility unmissable. */
function ClearAllConfirm({ onCancel, onConfirm }: {
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <UIModal onClose={onCancel} width={380} padding={20} zIndex={1100}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{
          fontFamily: "'Instrument Serif', serif",
          fontSize: 24,
          color: 'var(--text-bright)',
          lineHeight: 1.2,
          textWrap: 'balance',
        }}>
          Clear all projects?
        </div>
        <div style={{
          // Mirrors `.onb-card-body` (see onboarding.css) so destructive
          // confirms share the tutorial card's reading rhythm.
          fontFamily: 'Arial, system-ui, sans-serif',
          fontSize: '13px',
          color: 'var(--text)',
          lineHeight: 1.55,
          textWrap: 'pretty',
        }}>
          This will permanently delete every project saved in this browser
          and replay the welcome tour. Exports you've already downloaded
          are unaffected. This action cannot be undone.
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
          <UIButton size="md" variant="ghost" onClick={onCancel}>Cancel</UIButton>
          <UIButton size="md" variant="danger" onClick={onConfirm}>Clear data</UIButton>
        </div>
      </div>
    </UIModal>
  );
}

interface RowProps {
  meta: ProjectMeta;
  isCurrent: boolean;
  isRenaming: boolean;
  isPendingDelete: boolean;
  atCap: boolean;
  onSelect: () => void;
  onStartRename: () => void;
  onCommitRename: (name: string) => void;
  onCancelRename: () => void;
  onDuplicate: () => void;
  onAskDelete: () => void;
  onConfirmDelete: () => void;
  onCancelDelete: () => void;
}

function ProjectRow(props: RowProps) {
  const {
    meta, isCurrent, isRenaming, isPendingDelete, atCap,
    onSelect, onStartRename, onCommitRename, onCancelRename,
    onDuplicate, onAskDelete, onConfirmDelete, onCancelDelete,
  } = props;
  const [hover, setHover] = useState(false);
  // Keep the row "showing actions" while the more-menu is open, even
  // if the cursor moves off the row to land on a menu item.
  const [menuOpen, setMenuOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Focus + select-all the rename input on entry so the user can just
  // start typing to replace the existing name.
  useEffect(() => {
    if (isRenaming) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [isRenaming]);

  const bg = isCurrent
    ? 'var(--accent-dim)'
    : hover
      ? 'var(--fg-a-04)'
      : 'transparent';
  const color = isCurrent ? 'var(--accent)' : 'var(--text)';

  if (isPendingDelete) {
    return (
      <div
        style={{
          display: 'flex', alignItems: 'center', gap: 8,
          padding: '8px 10px',
          borderRadius: 6,
          background: 'var(--danger-dim)',
          color: 'var(--danger)',
          fontSize: 'var(--fs-md)',
        }}
      >
        <span style={{ flex: 1 }}>Delete "{meta.name}"?</span>
        <UIButton size="sm" variant="danger" onClick={onConfirmDelete}>Delete</UIButton>
        <UIButton size="sm" variant="ghost" onClick={onCancelDelete}>Cancel</UIButton>
      </div>
    );
  }

  return (
    <div
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        display: 'flex', alignItems: 'center', gap: 6,
        // Asymmetric horizontal padding: 8px on the left to align text
        // with the rest of the panel, 16px on the right so the more-vert
        // button sits on a balanced visual margin from the row's edge.
        padding: '6px 16px 6px 8px',
        borderRadius: 6,
        background: bg,
        cursor: isRenaming ? 'default' : 'pointer',
        transition: 'background var(--dur-fast) var(--ease-out)',
      }}
      onClick={() => { if (!isRenaming) onSelect(); }}
    >
      {isRenaming ? (
        <input
          ref={inputRef}
          type="text"
          defaultValue={meta.name}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              onCommitRename((e.currentTarget as HTMLInputElement).value);
            } else if (e.key === 'Escape') {
              e.stopPropagation();
              onCancelRename();
            }
          }}
          onBlur={(e) => onCommitRename((e.currentTarget as HTMLInputElement).value)}
          style={{
            flex: 1,
            width: 'auto',
            height: 26,
            border: '1px solid var(--accent)',
            color: 'var(--text-bright)',
            fontFamily: "'Instrument Serif', serif",
            fontSize: 16,
          }}
        />
      ) : (
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span style={{
            fontFamily: "'Instrument Serif', serif",
            fontSize: 18,
            letterSpacing: '0.03em',
            color,
            lineHeight: 1.2,
            marginBottom: 4,
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
          }}>
            {meta.name}
          </span>
          <span style={{
            fontFamily: "'DM Mono', monospace",
            fontSize: 'var(--fs-sm)',
            fontWeight: 500,
            color: isCurrent ? 'var(--accent)' : 'var(--text-dim)',
            opacity: isCurrent ? 0.8 : 1,
            textTransform: 'uppercase', letterSpacing: '0.5px',
            fontVariantNumeric: 'tabular-nums',
          }}>
            {isCurrent ? 'Current · ' : ''}{relativeTime(meta.updatedAt)}
          </span>
          {/* Third meta line — quick-glance project shape. Same dim mono
              treatment as the timestamp line; sits below it so the visual
              hierarchy reads name → recency → shape from top to bottom. */}
          <span style={{
            fontFamily: "'DM Mono', monospace",
            fontSize: 'var(--fs-sm)',
            color: isCurrent ? 'var(--accent)' : 'var(--text-dim)',
            opacity: isCurrent ? 0.7 : 0.85,
            fontVariantNumeric: 'tabular-nums',
          }}>
            {projectShape(meta)}
          </span>
        </div>
      )}

      {/* Row actions — single "more" button that opens a dropdown.
          Visible on hover or when this is the current project. Hidden
          during inline rename to keep the editor clean. */}
      {!isRenaming && (hover || isCurrent || menuOpen) && (
        <RowMoreMenu
          atCap={atCap}
          onRename={onStartRename}
          onDuplicate={onDuplicate}
          onDelete={onAskDelete}
          onOpenChange={setMenuOpen}
        />
      )}
    </div>
  );
}

/** Row-level overflow menu. Single MoreHoriz trigger + a small absolutely-
 *  positioned panel of three actions. Closes on outside click, Escape, or
 *  any item activation. Tells the parent row when it's open via
 *  `onOpenChange` so the row can keep itself "in hover state" while the
 *  menu is up — otherwise moving the cursor down to pick a menu item
 *  would unmount the trigger mid-click. */
function RowMoreMenu({
  atCap, onRename, onDuplicate, onDelete, onOpenChange,
}: {
  atCap: boolean;
  onRename: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onOpenChange: (open: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => { onOpenChange(open); }, [open, onOpenChange]);

  // Outside-click + Escape close. Mirrors the toolbar dropdown pattern
  // so the menu feels consistent with the rest of the app's popovers.
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  const fire = (action: () => void) => () => { setOpen(false); action(); };

  return (
    <div
      class="dropdown"
      ref={ref}
      onClick={(e) => e.stopPropagation()}
      style={{ display: 'inline-flex' }}
    >
      <button
        onClick={() => setOpen(o => !o)}
        aria-label="More actions"
        title="More actions"
        aria-haspopup="menu"
        aria-expanded={open}
        class="ui-btn"
        style={{
          width: 32, height: 32,
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          border: 'none', borderRadius: 4,
          color: 'var(--text)', cursor: 'pointer',
        }}
      >
        <MoreVert width={16} height={16} />
      </button>
      {open && (
        <div
          class="dropdown-menu"
          role="menu"
          style={{ left: 'auto', right: 0, top: '100%', marginTop: 4, minWidth: 140 }}
        >
          <button class="dropdown-item" role="menuitem" onClick={fire(onRename)}>
            <EditPencil width={14} height={14} />
            <span>Rename</span>
          </button>
          <button
            class="dropdown-item"
            role="menuitem"
            disabled={atCap}
            onClick={fire(onDuplicate)}
            title={atCap ? `Limit of ${MAX_PROJECTS} projects reached` : undefined}
            style={atCap ? { opacity: 0.4, cursor: 'default' } : undefined}
          >
            <Copy width={14} height={14} />
            <span>Duplicate</span>
          </button>
          <div class="dropdown-sep" />
          <button
            class="dropdown-item"
            role="menuitem"
            onClick={fire(onDelete)}
            style={{ color: 'var(--danger)' }}
          >
            <Trash width={14} height={14} />
            <span>Delete</span>
          </button>
        </div>
      )}
    </div>
  );
}

/** Header tab. Bottom-bordered active state (Linear/GitHub style) so the
 *  selected tab anchors to the content surface below it. The optional
 *  `count` shows a tabular-nums chip after the label — handy for the
 *  "My projects (3)" semantic without a separate badge. */
function TabButton({ children, active, onClick, count }: {
  children: preact.ComponentChildren;
  active: boolean;
  onClick: () => void;
  count?: number;
}) {
  return (
    <button
      onClick={onClick}
      role="tab"
      aria-selected={active}
      class="projects-sheet-tab"
      data-active={active ? 'true' : undefined}
    >
      <span>{children}</span>
      {typeof count === 'number' && (
        <span class="projects-sheet-tab-count">{count}</span>
      )}
    </button>
  );
}

/** Curated demo scenes the user can clone into their own library.
 *  Empty for now — placeholder explaining what's coming so the tab
 *  doesn't read as broken. */
function ShowcasesPanel() {
  return (
    <div style={{
      flex: 1, minHeight: 0,
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      gap: 6, padding: '24px 32px',
      textAlign: 'center', color: 'var(--text-dim)',
    }}>
      <span style={{
        fontFamily: "'Instrument Serif', serif",
        fontSize: 22, color: 'var(--text)',
        lineHeight: 1.2,
      }}>Showcases coming soon</span>
      <span style={{
        fontFamily: 'Inter, system-ui, sans-serif',
        fontSize: 'var(--fs-md)', lineHeight: 1.5,
      }}>
        A library of starter scenes you can clone into your projects —
        in the works.
      </span>
    </div>
  );
}

/** Compact "5m ago", "2h ago", "yesterday", "3d ago", or full date for
 *  anything older than a week — keeps the row metadata scannable
 *  without dominating the row. */
function relativeTime(ms: number): string {
  const diff = Date.now() - ms;
  const sec = Math.round(diff / 1000);
  if (sec < 5) return 'just now';
  if (sec < 60) return `${sec}s ago`;
  const min = Math.round(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.round(hr / 24);
  if (day === 1) return 'yesterday';
  if (day < 7) return `${day}d ago`;
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** "800×600 · 3.0s · 30fps" — three glanceable specs joined by a
 *  thin-space middot. Older blobs that pre-date the metadata bump may
 *  return zeros until the next autosave; render the line conservatively
 *  in that case so we never show "0×0". */
function projectShape(meta: ProjectMeta): string {
  const w = meta.width || 0;
  const h = meta.height || 0;
  const fps = meta.fps || 0;
  const dur = meta.duration || 0;
  if (!w && !fps) return '';
  const seconds = fps > 0 ? (dur / fps) : 0;
  const secStr = seconds >= 10
    ? `${Math.round(seconds)}s`
    : `${seconds.toFixed(1)}s`;
  return `${w}×${h} · ${secStr} · ${fps}fps`;
}
