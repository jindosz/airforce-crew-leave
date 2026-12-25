import type { PlannerState } from '../domain/types';
import {
  clearIDB,
  loadStateFromIDBResult,
  saveStateToIDB,
  type StorageLoadResult,
} from './db';
import { clearMirror, readFromMirrorResult, writeToMirror } from './mirror';
import { serializeBackupJson } from './schema';

const MAX_UNDO_SNAPSHOTS = 25;
const undoStack: PlannerState[] = [];

export async function loadLatestStateResult(): Promise<StorageLoadResult> {
  const [idbRes, mirrorRes] = await Promise.all([
    loadStateFromIDBResult(),
    Promise.resolve(readFromMirrorResult()),
  ]);

  if (idbRes.status === 'ok' && mirrorRes.status === 'ok') {
    return idbRes.state.revision >= mirrorRes.state.revision ? idbRes : mirrorRes;
  }
  if (idbRes.status === 'ok') return idbRes;
  if (mirrorRes.status === 'ok') return mirrorRes;
  if (idbRes.status === 'corrupted') return idbRes;
  if (mirrorRes.status === 'corrupted') return mirrorRes;
  return { status: 'empty' };
}

export async function loadLatestState(): Promise<PlannerState | null> {
  const res = await loadLatestStateResult();
  return res.status === 'ok' ? res.state : null;
}

export async function persistState(state: PlannerState): Promise<boolean> {
  const mirrorOk = writeToMirror(state);
  const idbOk = await saveStateToIDB(state);
  return mirrorOk || idbOk;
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
  downloadTextFile(
    json,
    `airforce-crew-leave-${state.profile.name.trim() || `${state.profile.cohort ?? 'custom'}기`}.json`,
    'application/json;charset=utf-8',
  );
}

export function downloadTextFile(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
