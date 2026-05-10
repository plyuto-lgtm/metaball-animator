import { effect, signal } from '@preact/signals';
import type { Project } from './types';
import { migrateCircleLayer, uid } from './types';
import { project } from './store';
import { clearHistory } from './history';

/** Per-browser library of saved projects. Lives entirely in localStorage —
 *  no server, no auth — so each browser profile gets its own private set.
 *  The library is capped at MAX_PROJECTS so the UI list stays scannable
 *  and we never silently bloat localStorage with abandoned drafts. */

export const MAX_PROJECTS = 10;

const KEY_INDEX = 'metaballer:projects:index';
const KEY_CURRENT = 'metaballer:projects:current';
const KEY_PROJECT = (id: string) => `metaballer:projects:p:${id}`;

export interface ProjectMeta {
  id: string;
  name: string;
  /** ms epoch — bumped on every autosave. Used to sort the list by
   *  most-recently-edited. */
  updatedAt: number;
  createdAt: number;
  /** Snapshot of project shape so the row can show "800×600 · 3.0s · 30fps"
   *  without needing to deserialize the full blob every time the sheet
   *  opens. Updated alongside name/updatedAt on every autosave. */
  width: number;
  height: number;
  /** Animation duration in frames. Convert to seconds with `frames / fps`. */
  duration: number;
  fps: number;
}

/** Reactive list of saved projects. Components read this to render the
 *  ProjectsSheet; mutators below keep it in sync with localStorage. */
export const projectsIndex = signal<ProjectMeta[]>([]);
export const currentProjectId = signal<string | null>(null);

function readIndex(): ProjectMeta[] {
  try {
    const raw = localStorage.getItem(KEY_INDEX);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeIndex(list: ProjectMeta[]): void {
  try { localStorage.setItem(KEY_INDEX, JSON.stringify(list)); } catch {}
  projectsIndex.value = list;
}

function readCurrentId(): string | null {
  try { return localStorage.getItem(KEY_CURRENT); } catch { return null; }
}

function writeCurrentId(id: string | null): void {
  try {
    if (id) localStorage.setItem(KEY_CURRENT, id);
    else localStorage.removeItem(KEY_CURRENT);
  } catch {}
  currentProjectId.value = id;
}

function readProject(id: string): Project | null {
  try {
    const raw = localStorage.getItem(KEY_PROJECT(id));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Project;
    // Run any per-layer migrations the schema has added since the blob
    // was last written, so older saves keep loading cleanly.
    return {
      ...parsed,
      groups: parsed.groups.map(g => ({
        ...g,
        circles: g.circles.map(migrateCircleLayer),
      })),
    };
  } catch {
    return null;
  }
}

function writeProject(id: string, p: Project): void {
  try { localStorage.setItem(KEY_PROJECT(id), JSON.stringify(p)); } catch {}
}

function removeProjectBlob(id: string): void {
  try { localStorage.removeItem(KEY_PROJECT(id)); } catch {}
}

function uniqueName(base: string, list: ProjectMeta[]): string {
  const taken = new Set(list.map(m => m.name));
  if (!taken.has(base)) return base;
  for (let i = 2; i < 1000; i++) {
    const candidate = `${base} ${i}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `${base} ${Date.now()}`;
}

function bumpUpdatedAt(id: string, p: Project): void {
  const list = readIndex();
  const i = list.findIndex(m => m.id === id);
  if (i < 0) return;
  const next = [...list];
  next[i] = {
    ...next[i],
    name: p.name || 'Untitled',
    updatedAt: Date.now(),
    width: p.viewport.width,
    height: p.viewport.height,
    duration: p.duration,
    fps: p.fps,
  };
  writeIndex(next);
}

/** Build a fresh ProjectMeta from a Project — pulled out so seeding,
 *  creation, and duplication all use the same shape. */
function metaFromProject(id: string, p: Project): ProjectMeta {
  const now = Date.now();
  return {
    id,
    name: p.name || 'Untitled',
    createdAt: now,
    updatedAt: now,
    width: p.viewport.width,
    height: p.viewport.height,
    duration: p.duration,
    fps: p.fps,
  };
}

/** Hydrate `project` and the projects index on app boot.
 *
 *  Migration: if the index is empty (first launch after this feature
 *  ships), persist whatever's in `project.value` as project #1 so users
 *  who already had work in memory don't lose it. */
export function hydrateProjects(): void {
  let list = readIndex();
  let currentId = readCurrentId();

  if (list.length === 0) {
    // First-ever launch: seed from the in-memory default.
    const id = uid();
    const seed = project.value;
    writeProject(id, seed);
    list = [metaFromProject(id, seed)];
    writeIndex(list);
    writeCurrentId(id);
    currentId = id;
  } else {
    // Backfill any rows missing the size/duration/fps fields added in a
    // later schema bump — open the blob once, derive the missing fields,
    // re-write the index. Avoids a stale "0×0 · 0s · 0fps" line on rows
    // that pre-date the new ProjectMeta shape.
    let needsBackfill = false;
    list = list.map(m => {
      if (typeof m.width === 'number' && typeof m.fps === 'number') return m;
      needsBackfill = true;
      const blob = readProject(m.id);
      if (!blob) return m;
      return {
        ...m,
        width: blob.viewport.width,
        height: blob.viewport.height,
        duration: blob.duration,
        fps: blob.fps,
      };
    });
    if (needsBackfill) writeIndex(list);
    else projectsIndex.value = list;

    // Recover from a stale current pointer (e.g. user manually cleared
    // a blob but the pointer still names it).
    if (!currentId || !list.some(m => m.id === currentId)) {
      currentId = list[0].id;
      writeCurrentId(currentId);
    } else {
      currentProjectId.value = currentId;
    }
    const loaded = readProject(currentId);
    if (loaded) project.value = loaded;
  }

  // Wire autosave: every project mutation persists to that project's
  // blob and bumps updatedAt. `effect` runs once synchronously, so we
  // skip that initial run (the value matches what we just loaded).
  let first = true;
  effect(() => {
    const p = project.value;
    if (first) { first = false; return; }
    const id = currentProjectId.value;
    if (!id) return;
    writeProject(id, p);
    bumpUpdatedAt(id, p);
  });
}

export function listProjects(): ProjectMeta[] {
  // Newest-edited first — matches how files apps order recents and
  // matches the user's mental model ("the one I just had open").
  return [...projectsIndex.value].sort((a, b) => b.updatedAt - a.updatedAt);
}

/** Switch to an existing project. Persists the current scene first so
 *  the outgoing project's last edits aren't lost, then loads the new
 *  blob and updates the current pointer. */
export function switchProject(id: string): void {
  if (currentProjectId.value === id) return;
  const list = readIndex();
  if (!list.some(m => m.id === id)) return;
  const blob = readProject(id);
  if (!blob) return;
  // Persist outgoing project synchronously — the autosave effect would
  // do this anyway on the next tick, but a tab close before that tick
  // would lose the most recent edit.
  const outId = currentProjectId.value;
  if (outId) writeProject(outId, project.value);
  writeCurrentId(id);
  clearHistory();
  project.value = blob;
}

export function createProject(name?: string): ProjectMeta | null {
  const list = readIndex();
  if (list.length >= MAX_PROJECTS) return null;
  const id = uid();
  const finalName = uniqueName((name && name.trim()) || 'Untitled', list);
  // Persist the outgoing project before swapping signals so its in-flight
  // edits don't end up in the new blob.
  const outId = currentProjectId.value;
  if (outId) writeProject(outId, project.value);
  const fresh: Project = createBlankProject(finalName);
  writeProject(id, fresh);
  const meta = metaFromProject(id, fresh);
  writeIndex([...list, meta]);
  writeCurrentId(id);
  clearHistory();
  project.value = fresh;
  return meta;
}

export function duplicateProject(id: string): ProjectMeta | null {
  const list = readIndex();
  if (list.length >= MAX_PROJECTS) return null;
  const src = readProject(id);
  if (!src) return null;
  const newId = uid();
  const srcMeta = list.find(m => m.id === id);
  const baseName = (srcMeta?.name ?? src.name ?? 'Untitled') + ' Copy';
  const finalName = uniqueName(baseName, list);
  const copy: Project = { ...src, name: finalName };
  // If duplicating the currently-open project, persist its in-memory
  // state first so the copy reflects the latest unsaved edits, not the
  // last autosave snapshot.
  if (currentProjectId.value === id) {
    writeProject(id, project.value);
    const fresh = readProject(id);
    if (fresh) Object.assign(copy, fresh, { name: finalName });
  }
  writeProject(newId, copy);
  const meta = metaFromProject(newId, copy);
  writeIndex([...list, meta]);
  return meta;
}

export function renameProject(id: string, name: string): void {
  const trimmed = name.trim();
  if (!trimmed) return;
  const list = readIndex();
  const i = list.findIndex(m => m.id === id);
  if (i < 0) return;
  if (list[i].name === trimmed) return;
  const next = [...list];
  next[i] = { ...next[i], name: trimmed, updatedAt: Date.now() };
  writeIndex(next);
  // Keep the project blob's embedded name in sync so exports and the
  // toolbar both reflect the rename without waiting for the next edit.
  if (currentProjectId.value === id) {
    project.value = { ...project.value, name: trimmed };
  } else {
    const blob = readProject(id);
    if (blob) writeProject(id, { ...blob, name: trimmed });
  }
}

export function deleteProject(id: string): void {
  const list = readIndex();
  if (!list.some(m => m.id === id)) return;
  const next = list.filter(m => m.id !== id);
  removeProjectBlob(id);

  // Last project deletion is allowed but always replaced with a fresh
  // blank — the editor is a single-project app at the surface, so an
  // empty state would mean "nothing to render," which is worse than
  // showing a clean canvas. The new project becomes current.
  if (next.length === 0) {
    const newId = uid();
    const fresh = createBlankProject('Untitled');
    writeProject(newId, fresh);
    writeIndex([metaFromProject(newId, fresh)]);
    writeCurrentId(newId);
    clearHistory();
    project.value = fresh;
    return;
  }

  writeIndex(next);

  if (currentProjectId.value === id) {
    // Pick the most recently edited remaining project as the new current.
    const sorted = [...next].sort((a, b) => b.updatedAt - a.updatedAt);
    const fallback = sorted[0];
    const blob = readProject(fallback.id);
    writeCurrentId(fallback.id);
    clearHistory();
    if (blob) project.value = blob;
  }
}

function createBlankProject(name: string): Project {
  return {
    name,
    fps: 30,
    duration: 90,
    groups: [],
    viewport: { width: 800, height: 600 },
  };
}

/** Hard reset: wipe every saved project AND the onboarding flag, then
 *  reload the page so the app comes up exactly like a brand-new visitor.
 *  After reload, `hydrateProjects` sees an empty index and seeds from
 *  `createDefaultProject()` (the bundled Metaballer starter scene), and
 *  the onboarding effect re-fires the tutorial. Destructive — the
 *  caller must confirm with the user before invoking.
 *
 *  Touches only metaballer:* keys; theme and other unrelated keys are
 *  left alone. */
export function clearAllProjects(): void {
  const list = readIndex();
  for (const m of list) removeProjectBlob(m.id);
  try { localStorage.removeItem(KEY_INDEX); } catch {}
  try { localStorage.removeItem(KEY_CURRENT); } catch {}
  // Reset the onboarding gate so the tutorial replays. Key matches the
  // one in components/Onboarding.tsx — kept literal here to avoid an
  // import cycle from the model layer back into a component.
  try { localStorage.removeItem('metaballer:onboarded'); } catch {}
  // Full reload — drops in-memory state, re-runs hydrateProjects with
  // a clean slate, and re-fires the onboarding mount effect. Simpler
  // and more reliable than rebuilding the editor's signal graph by
  // hand; nothing here we'd want to preserve across the wipe.
  window.location.reload();
}
