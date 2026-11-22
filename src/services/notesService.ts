import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  BLUEPRINT_LIMITS,
  VALID_FOLDERS,
  type HybridExecutionResult,
  type HybridRoutingMode,
  type InferenceLog,
  type InferenceTaskType,
  type Note,
  type NoteFolder,
} from '../types';

function clampString(val: string, max: number): string {
  return val.slice(0, max);
}

function sanitizeFolder(folder: string): NoteFolder {
  return VALID_FOLDERS.includes(folder as NoteFolder)
    ? (folder as NoteFolder)
    : 'Research';
}

function toMs(ts: unknown): number {
  if (ts && typeof ts === 'object' && 'toMillis' in ts && typeof (ts as Timestamp).toMillis === 'function') {
    return (ts as Timestamp).toMillis();
  }
  return Date.now();
}

export function makeSafeDocId(prefix: string): string {
  const random =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/[^a-zA-Z0-9_-]/g, '')
      : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${random}`.slice(0, BLUEPRINT_LIMITS.ID_MAX);
}

export async function ensureUserProfile(
  user: User,
  preferredMode: HybridRoutingMode = 'auto'
): Promise<void> {
  if (!db) return;
  const path = `users/${user.uid}`;
  try {
    const payload: Record<string, unknown> = {
      uid: clampString(user.uid, BLUEPRINT_LIMITS.UID_MAX),
      displayName: clampString(user.displayName || 'Workspace Researcher', BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
      preferredMode,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (user.email) {
      payload.email = clampString(user.email, BLUEPRINT_LIMITS.EMAIL_MAX);
    }
    if (user.photoURL) {
      payload.photoURL = clampString(user.photoURL, BLUEPRINT_LIMITS.PHOTO_URL_MAX);
    }
    await setDoc(doc(db, 'users', user.uid), payload, { merge: true });
  } catch (error) {
    // Only surface if it is not an initial merge timestamp conflict; handle via structured helper
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        displayName: clampString(user.displayName || 'Workspace Researcher', BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
        preferredMode,
        updatedAt: serverTimestamp(),
      });
    } catch (innerErr) {
      handleFirestoreError(innerErr ?? error, OperationType.WRITE, path);
    }
  }
}

export function subscribeUserNotes(
  userId: string,
  onData: (notes: Note[]) => void
): Unsubscribe {
  if (!db) return () => {};
  const path = 'notes';
  const q = query(
    collection(db, path),
    where('ownerId', '==', userId),
    orderBy('updatedAt', 'desc')
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: Note[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId ?? userId),
          title: String(data.title ?? 'Untitled Note'),
          content: String(data.content ?? ''),
          folder: sanitizeFolder(String(data.folder ?? 'Research')),
          summary: typeof data.summary === 'string' ? data.summary : undefined,
          actionItems: typeof data.actionItems === 'string' ? data.actionItems : undefined,
          lastInferenceSource: (data.lastInferenceSource ?? 'none') as Note['lastInferenceSource'],
          lastInferenceMode: (data.lastInferenceMode ?? 'none') as Note['lastInferenceMode'],
          lastLatencyMs: typeof data.lastLatencyMs === 'number' ? data.lastLatencyMs : undefined,
          createdAtMs: toMs(data.createdAt),
          updatedAtMs: toMs(data.updatedAt),
        };
      });
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeUserInferenceLogs(
  userId: string,
  onData: (logs: InferenceLog[]) => void
): Unsubscribe {
  if (!db) return () => {};
  const path = 'inferenceLogs';
  const q = query(
    collection(db, path),
    where('ownerId', '==', userId),
    orderBy('createdAt', 'desc')
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: InferenceLog[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId ?? userId),
          noteId: String(data.noteId ?? ''),
          noteTitle: String(data.noteTitle ?? 'Untitled'),
          taskType: data.taskType as InferenceTaskType,
          requestedMode: data.requestedMode,
          actualSource: data.actualSource,
          modelName: String(data.modelName ?? ''),
          latencyMs: Number(data.latencyMs ?? 0),
          charCount: Number(data.charCount ?? 0),
          offline: Boolean(data.offline),
          createdAtMs: toMs(data.createdAt),
        };
      });
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function createNoteInFirestore(
  userId: string,
  note: Pick<Note, 'id' | 'title' | 'content' | 'folder' | 'summary' | 'actionItems' | 'lastInferenceSource' | 'lastInferenceMode' | 'lastLatencyMs'>
): Promise<void> {
  if (!db) return;
  const noteId = BLUEPRINT_LIMITS.ID_PATTERN.test(note.id) ? note.id : makeSafeDocId('note');
  const path = `notes/${noteId}`;
  const payload: Record<string, unknown> = {
    ownerId: clampString(userId, BLUEPRINT_LIMITS.UID_MAX),
    title: clampString(note.title.trim() || 'Untitled Note', BLUEPRINT_LIMITS.NOTE_TITLE_MAX),
    content: clampString(note.content, BLUEPRINT_LIMITS.NOTE_CONTENT_MAX),
    folder: sanitizeFolder(note.folder),
    lastInferenceSource: note.lastInferenceSource ?? 'none',
    lastInferenceMode: note.lastInferenceMode ?? 'none',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (typeof note.summary === 'string') {
    payload.summary = clampString(note.summary, BLUEPRINT_LIMITS.NOTE_SUMMARY_MAX);
  }
  if (typeof note.actionItems === 'string') {
    payload.actionItems = clampString(note.actionItems, BLUEPRINT_LIMITS.NOTE_ACTIONS_MAX);
  }
  if (typeof note.lastLatencyMs === 'number') {
    payload.lastLatencyMs = Math.max(0, Math.min(BLUEPRINT_LIMITS.MAX_LATENCY_MS, note.lastLatencyMs));
  }

  try {
    await setDoc(doc(db, 'notes', noteId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateNoteContentInFirestore(
  noteId: string,
  updates: { title: string; content: string; folder: NoteFolder }
): Promise<void> {
  if (!db) return;
  const path = `notes/${noteId}`;
  try {
    await updateDoc(doc(db, 'notes', noteId), {
      title: clampString(updates.title.trim() || 'Untitled Note', BLUEPRINT_LIMITS.NOTE_TITLE_MAX),
      content: clampString(updates.content, BLUEPRINT_LIMITS.NOTE_CONTENT_MAX),
      folder: sanitizeFolder(updates.folder),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateNoteSynthesisInFirestore(
  noteId: string,
  updates: {
    summary?: string;
    actionItems?: string;
    lastInferenceSource: Note['lastInferenceSource'];
    lastInferenceMode: Note['lastInferenceMode'];
    lastLatencyMs: number;
  }
): Promise<void> {
  if (!db) return;
  const path = `notes/${noteId}`;
  const payload: Record<string, unknown> = {
    lastInferenceSource: updates.lastInferenceSource,
    lastInferenceMode: updates.lastInferenceMode,
    lastLatencyMs: Math.max(0, Math.min(BLUEPRINT_LIMITS.MAX_LATENCY_MS, updates.lastLatencyMs)),
    updatedAt: serverTimestamp(),
  };
  if (typeof updates.summary === 'string') {
    payload.summary = clampString(updates.summary, BLUEPRINT_LIMITS.NOTE_SUMMARY_MAX);
  }
  if (typeof updates.actionItems === 'string') {
    payload.actionItems = clampString(updates.actionItems, BLUEPRINT_LIMITS.NOTE_ACTIONS_MAX);
  }

  try {
    await updateDoc(doc(db, 'notes', noteId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteNoteInFirestore(noteId: string): Promise<void> {
  if (!db) return;
  const path = `notes/${noteId}`;
  try {
    await deleteDoc(doc(db, 'notes', noteId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function recordInferenceLogInFirestore(
  userId: string,
  noteId: string,
  noteTitle: string,
  taskType: InferenceTaskType,
  result: HybridExecutionResult
): Promise<void> {
  if (!db) return;
  const logId = makeSafeDocId('log');
  const path = `inferenceLogs/${logId}`;
  try {
    await setDoc(doc(db, 'inferenceLogs', logId), {
      ownerId: clampString(userId, BLUEPRINT_LIMITS.UID_MAX),
      noteId: clampString(noteId, BLUEPRINT_LIMITS.ID_MAX),
      noteTitle: clampString(noteTitle.trim() || 'Untitled Note', BLUEPRINT_LIMITS.NOTE_TITLE_MAX),
      taskType,
      requestedMode: result.requestedMode,
      actualSource: result.actualSource,
      modelName: clampString(result.modelName, BLUEPRINT_LIMITS.MODEL_NAME_MAX),
      latencyMs: Math.max(0, Math.min(BLUEPRINT_LIMITS.MAX_LATENCY_MS, result.latencyMs)),
      charCount: Math.max(0, Math.min(BLUEPRINT_LIMITS.MAX_CHAR_COUNT, result.charCount)),
      offline: result.offline,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
