import { project } from './store';
import type { Project } from './types';

const MAX_HISTORY = 50;
const undoStack: string[] = [];
const redoStack: string[] = [];

let isUndoRedoing = false;

/** Call before any mutation to save current state */
export function pushSnapshot(): void {
  if (isUndoRedoing) return;
  undoStack.push(JSON.stringify(project.value));
  if (undoStack.length > MAX_HISTORY) undoStack.shift();
  redoStack.length = 0;
}

export function undo(): void {
  if (undoStack.length === 0) return;
  isUndoRedoing = true;
  redoStack.push(JSON.stringify(project.value));
  const prev = undoStack.pop()!;
  project.value = JSON.parse(prev) as Project;
  isUndoRedoing = false;
}

export function redo(): void {
  if (redoStack.length === 0) return;
  isUndoRedoing = true;
  undoStack.push(JSON.stringify(project.value));
  const next = redoStack.pop()!;
  project.value = JSON.parse(next) as Project;
  isUndoRedoing = false;
}

export function canUndo(): boolean {
  return undoStack.length > 0;
}

export function canRedo(): boolean {
  return redoStack.length > 0;
}

/** Reset history. Call when swapping the project signal to a different
 *  project — undoing across project boundaries would silently rewind the
 *  outgoing project's edits onto the new one. */
export function clearHistory(): void {
  undoStack.length = 0;
  redoStack.length = 0;
}
