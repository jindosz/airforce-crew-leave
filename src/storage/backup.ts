import type { PlannerState } from '../domain/types';
import { clearIDB, loadStateFromIDB, saveStateToIDB } from './db';
import { clearMirror, readFromMirror, writeToMirror } from './mirror';
import { serializeBackupJson } from './schema';

const MAX_UNDO_SNAPSHOTS = 10;
const undoStack: PlannerState[] = [];

export async function loadLatestState(): Promise<PlannerState | null> {
  const [idbState, mirrorState] = await Promise.all([loadStateFromIDB(), Promise.resolve(readFromMirror())]);
  if (!idbState && !mirrorState) return null;
  if (idbState && !mirrorState) return idbState;
  if (!idbState && mirrorState) return mirrorState;
  return idbState!.revision >= mirrorState!.revision ? idbState : mirrorState;
}

export async function persistState(state: PlannerState): Promise<void> {
  writeToMirror(state);
  await saveStateToIDB(state);
}

export async function clearAllStoredState(): Promise<void> {
  clearMirror();
  await clearIDB();
  clearUndoSnapshots();
}

export function pushUndoSnapshot(snapshot: PlannerState): void {
  undoStack.push(JSON.parse(JSON.stringify(snapshot)) as PlannerState);
  if (undoStack.length > MAX_UNDO_SNAPSHOTS) {
    undoStack.shift();
  }
}

export function popUndoSnapshot(): PlannerState | null {
  return undoStack.pop() ?? null;
}

export function hasUndoSnapshot(): boolean {
  return undoStack.length > 0;
}

export function clearUndoSnapshots(): void {
  undoStack.length = 0;
}

export function downloadBackupFile(state: PlannerState): void {
  const json = serializeBackupJson(state);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  const safeName = state.profile.name.trim() || `${state.profile.cohort ?? 'custom'}기`;
  anchor.href = url;
  anchor.download = `airforce-crew-leave-${safeName}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
