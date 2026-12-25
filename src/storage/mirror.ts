import type { PlannerState } from '../domain/types';
import type { StorageLoadResult } from './db';
import { validatePlannerState } from './schema';

const MIRROR_KEY = 'airforce-crew-leave:mirror:v1';

export function readFromMirrorResult(): StorageLoadResult {
  try {
    if (typeof localStorage === 'undefined') return { status: 'empty' };
    const raw = localStorage.getItem(MIRROR_KEY);
    if (raw === null) return { status: 'empty' };
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return { status: 'corrupted', rawText: raw, error: '저장된 데이터가 손상되었습니다 (JSON 파싱 실패).' };
    }
    const validated = validatePlannerState(parsed);
    if (validated.ok) return { status: 'ok', state: validated.state };
    return { status: 'corrupted', rawText: raw, error: validated.error };
  } catch {
    return { status: 'empty' };
  }
}

export function readFromMirror(): PlannerState | null {
  const res = readFromMirrorResult();
  return res.status === 'ok' ? res.state : null;
}

export function writeToMirror(state: PlannerState): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(MIRROR_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function clearMirror(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(MIRROR_KEY);
  } catch {
    // ignore
  }
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.persist) {
      return await navigator.storage.persist();
    }
  } catch {
    // ignore
  }
  return false;
}
