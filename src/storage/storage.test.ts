import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { createDefaultState, parseAndValidateBackupJson, SCHEMA_VERSION, serializeBackupJson } from './schema';
import { readFromMirror, writeToMirror } from './mirror';
import { clearIDB, loadStateFromIDB, saveStateToIDB } from './db';
import {
  loadLatestState,
  loadLatestStateResult,
  persistState,
  pushUndoSnapshot,
  popUndoSnapshot,
  clearUndoSnapshots,
} from './backup';

describe('offline storage, schema, mirror, and backup', () => {
  beforeEach(async () => {
    localStorage.clear();
    await clearIDB();
    clearUndoSnapshots();
  });

  it('validates and migrates backup JSON while rejecting corrupted payloads', () => {
    const state = createDefaultState();
    const json = serializeBackupJson(state);
    const parsed = parseAndValidateBackupJson(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.state.schemaVersion).toBe(SCHEMA_VERSION);
      expect(parsed.state.profile.enlistmentDate).toBe(state.profile.enlistmentDate);
    }

    expect(parseAndValidateBackupJson('not-json').ok).toBe(false);
    expect(parseAndValidateBackupJson('{"foo":"bar"}').ok).toBe(false);
    expect(
      parseAndValidateBackupJson(
        JSON.stringify({
          ...state,
          profile: { ...state.profile, enlistmentDate: 'invalid-date' },
        }),
      ).ok,
    ).toBe(false);
    expect(
      parseAndValidateBackupJson(
        JSON.stringify({
          ...state,
          dayEntries: {
            '2026-08-01': { date: '2026-08-01', category: 'unknown_cat' },
          },
        }),
      ).ok,
    ).toBe(false);
  });

  it('chooses the higher revision between IndexedDB and localStorage mirror', async () => {
    const base = createDefaultState();
    const older = { ...base, revision: 2, profile: { ...base.profile, name: '구버전' } };
    const newer = { ...base, revision: 5, profile: { ...base.profile, name: '최신버전' } };

    await saveStateToIDB(older);
    writeToMirror(newer);
    const loaded1 = await loadLatestState();
    expect(loaded1?.profile.name).toBe('최신버전');

    const evenNewer = { ...base, revision: 8, profile: { ...base.profile, name: 'IDB최신' } };
    await saveStateToIDB(evenNewer);
    const loaded2 = await loadLatestState();
    expect(loaded2?.profile.name).toBe('IDB최신');
  });

  it('persists to both IDB and mirror and supports undo snapshots', async () => {
    const state = { ...createDefaultState(), revision: 1 };
    pushUndoSnapshot(state);
    const modified = { ...state, revision: 2, profile: { ...state.profile, name: '변경됨' } };
    await persistState(modified);

    expect((await loadStateFromIDB())?.profile.name).toBe('변경됨');
    expect(readFromMirror()?.profile.name).toBe('변경됨');

    const undone = popUndoSnapshot();
    expect(undone?.profile.name).toBe(state.profile.name);
    expect(popUndoSnapshot()).toBeNull();
  });

  it('reports corrupted storage instead of returning null/empty', async () => {
    localStorage.setItem('airforce-crew-leave:mirror:v1', '{"profile":{"enlistmentDate":""}}');
    const res = await loadLatestStateResult();
    expect(res.status).toBe('corrupted');
    if (res.status === 'corrupted') {
      expect(res.rawText).toContain('enlistmentDate');
    }
  });

  it('migrates legacy saves missing visitOutingStartMonth cleanly to null', async () => {
    const state = createDefaultState();
    const legacyProfile: Record<string, unknown> = { ...state.profile };
    delete legacyProfile.visitOutingStartMonth;
    const legacyPayload = {
      ...state,
      revision: 3,
      profile: legacyProfile,
    };

    const parsed = parseAndValidateBackupJson(JSON.stringify(legacyPayload));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.state.profile.visitOutingStartMonth).toBeNull();
    }

    localStorage.setItem('airforce-crew-leave:mirror:v1', JSON.stringify(legacyPayload));
    const loaded = await loadLatestStateResult();
    expect(loaded.status).toBe('ok');
    if (loaded.status === 'ok') {
      expect(loaded.state.profile.visitOutingStartMonth).toBeNull();
    }
  });
});
