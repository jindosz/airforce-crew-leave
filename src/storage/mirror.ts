import type { PlannerState } from '../domain/types';
import { validatePlannerState } from './schema';

const MIRROR_KEY = 'airforce-crew-leave:mirror:v1';

export function readFromMirror(): PlannerState | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(MIRROR_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    const validated = validatePlannerState(parsed);
    return validated.ok ? validated.state : null;
  } catch {
    return null;
  }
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
