import { useCallback, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { ErrorBoundary } from './components/ErrorBoundary';
import { RemoteConfigView } from './components/RemoteConfigView';
import { RoutingLogsView } from './components/RoutingLogsView';
import { SetupGuideView } from './components/SetupGuideView';
import { TopBar } from './components/TopBar';
import { WorkspaceView } from './components/WorkspaceView';
import { SAMPLE_NOTES } from './data/sampleNotes';
import { auth, getAppCheckStatus, googleProvider } from './lib/firebase';
import { detectChromeNanoAvailability } from './services/hybridAi';
import {
  createNoteInFirestore,
  deleteNoteInFirestore,
  ensureUserProfile,
  makeSafeDocId,
  recordInferenceLogInFirestore,
  subscribeUserInferenceLogs,
  subscribeUserNotes,
  updateNoteContentInFirestore,
  updateNoteSynthesisInFirestore,
} from './services/notesService';
import {
  readRemoteConfigSnapshot,
  refreshRemoteConfig,
} from './services/remoteConfig';
import type {
  HybridExecutionResult,
  HybridRoutingMode,
  HybridRuntimeDiagnostics,
  InferenceLog,
  InferenceTaskType,
  NavSection,
  Note,
  NoteFolder,
  RemoteConfigValues,
} from './types';

const LOCAL_NOTES_KEY = 'slatenote_local_notes_v1';
const LOCAL_LOGS_KEY = 'slatenote_local_logs_v1';

function loadLocalNotes(): Note[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_NOTES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Note[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return SAMPLE_NOTES;
}

function loadLocalLogs(): InferenceLog[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_LOGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as InferenceLog[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

function AppShell() {
  const [activeSection, setActiveSection] = useState<NavSection>('workspace');
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [notes, setNotes] = useState<Note[]>(() => loadLocalNotes());
  const [logs, setLogs] = useState<InferenceLog[]>(() => loadLocalLogs());
  const [selectedNoteId, setSelectedNoteId] = useState<string>(
    () => loadLocalNotes()[0]?.id ?? ''
  );

  const [remoteConfig, setRemoteConfig] = useState<RemoteConfigValues>(() =>
    readRemoteConfigSnapshot(null)
  );
  const [routingMode, setRoutingMode] = useState<HybridRoutingMode>('auto');

  const [diagnostics, setDiagnostics] = useState<HybridRuntimeDiagnostics>(() => {
    const appCheck = getAppCheckStatus();
    return {
      online: typeof navigator !== 'undefined' ? navigator.onLine : true,
      chromeNanoAvailability: 'unsupported',
      chromeNanoDetail: 'Checking Chrome Built-in AI Prompt API...',
      appCheckMode: appCheck.mode,
      appCheckDetail: appCheck.detail,
    };
  });

  const refreshEnvironmentDiagnostics = useCallback(async () => {
    const nano = await detectChromeNanoAvailability();
    const appCheck = getAppCheckStatus();
    setDiagnostics({
      online: typeof navigator !== 'undefined' ? navigator.onLine : true,
      chromeNanoAvailability: nano.availability,
      chromeNanoDetail: nano.detail,
      appCheckMode: appCheck.mode,
      appCheckDetail: appCheck.detail,
    });
  }, []);

  // Refresh diagnostics on mount & network status change
  useEffect(() => {
    void refreshEnvironmentDiagnostics();
    const handleNetworkChange = () => {
      void refreshEnvironmentDiagnostics();
    };
    window.addEventListener('online', handleNetworkChange);
    window.addEventListener('offline', handleNetworkChange);
    return () => {
      window.removeEventListener('online', handleNetworkChange);
      window.removeEventListener('offline', handleNetworkChange);
    };
  }, [refreshEnvironmentDiagnostics]);

  // Fetch Firebase Remote Config on boot
  useEffect(() => {
    void refreshRemoteConfig().then((cfg) => {
      setRemoteConfig(cfg);
      setRoutingMode(cfg.default_inference_mode);
    });
  }, []);

  // Persist guest mode data locally when signed out
  useEffect(() => {
    if (!user) {
      try {
        window.localStorage.setItem(LOCAL_NOTES_KEY, JSON.stringify(notes));
      } catch {
        // ignore quota errors
      }
    }
  }, [notes, user]);

  useEffect(() => {
    if (!user) {
      try {
        window.localStorage.setItem(LOCAL_LOGS_KEY, JSON.stringify(logs));
      } catch {
        // ignore quota errors
      }
    }
  }, [logs, user]);

  // Firebase Auth listener & gated Firestore subscriptions
  useEffect(() => {
    if (!auth) {
      setAuthLoading(false);
      return;
    }

    let unsubNotes: (() => void) | null = null;
    let unsubLogs: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, async (nextUser) => {
      unsubNotes?.();
      unsubLogs?.();
      unsubNotes = null;
      unsubLogs = null;

      setUser(nextUser);
      setAuthLoading(false);

      if (nextUser) {
        await ensureUserProfile(nextUser, routingMode);
        let seededSample = false;

        unsubNotes = subscribeUserNotes(nextUser.uid, async (cloudNotes) => {
          if (cloudNotes.length === 0 && !seededSample) {
            seededSample = true;
            for (const sample of SAMPLE_NOTES) {
              await createNoteInFirestore(nextUser.uid, {
                id: makeSafeDocId('note'),
                title: sample.title,
                content: sample.content,
                folder: sample.folder,
                summary: sample.summary,
                actionItems: sample.actionItems,
                lastInferenceSource: 'none',
                lastInferenceMode: 'none',
              });
            }
            return;
          }
          setNotes(cloudNotes);
          setSelectedNoteId((prev) =>
            cloudNotes.some((n) => n.id === prev) ? prev : cloudNotes[0]?.id ?? ''
          );
        });

        unsubLogs = subscribeUserInferenceLogs(nextUser.uid, (cloudLogs) => {
          setLogs(cloudLogs);
        });
      } else {
        const local = loadLocalNotes();
        setNotes(local);
        setSelectedNoteId(local[0]?.id ?? '');
        setLogs(loadLocalLogs());
      }
    });

    return () => {
      unsubAuth();
      unsubNotes?.();
      unsubLogs?.();
    };
  }, []);

  async function handleSignIn() {
    if (!auth) {
      setActiveSection('setup');
      return;
    }
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      console.error('Google sign-in failed:', err);
    }
  }

  async function handleSignOut() {
    if (!auth) return;
    await signOut(auth);
  }

  async function handleCreateNote() {
    const newId = makeSafeDocId('note');
    const now = Date.now();
    const blank: Note = {
      id: newId,
      ownerId: user?.uid ?? 'local',
      title: 'Untitled Field Note',
      content: '',
      folder: 'Research',
      lastInferenceSource: 'none',
      lastInferenceMode: 'none',
      createdAtMs: now,
      updatedAtMs: now,
    };

    if (user) {
      await createNoteInFirestore(user.uid, blank);
      setSelectedNoteId(newId);
    } else {
      setNotes((prev) => [blank, ...prev]);
      setSelectedNoteId(newId);
    }
  }

  async function handleSaveNoteContent(
    noteId: string,
    updates: { title: string; content: string; folder: NoteFolder }
  ) {
    if (user) {
      await updateNoteContentInFirestore(noteId, updates);
    } else {
      setNotes((prev) =>
        prev.map((n) =>
          n.id === noteId
            ? {
                ...n,
                title: updates.title.trim() || 'Untitled Note',
                content: updates.content,
                folder: updates.folder,
                updatedAtMs: Date.now(),
              }
            : n
        )
      );
    }
  }

  async function handleSaveSynthesis(
    noteId: string,
    task: InferenceTaskType,
    result: HybridExecutionResult
  ) {
    const targetNote = notes.find((n) => n.id === noteId);
    const noteTitle = targetNote?.title || 'Untitled Note';

    const synthesisUpdates = {
      ...(task === 'actions'
        ? { actionItems: result.text }
        : { summary: result.text }),
      lastInferenceSource: result.actualSource,
      lastInferenceMode: result.requestedMode,
      lastLatencyMs: result.latencyMs,
    };

    if (user) {
      await updateNoteSynthesisInFirestore(noteId, synthesisUpdates);
      await recordInferenceLogInFirestore(
        user.uid,
        noteId,
        noteTitle,
        task,
        result
      );
    } else {
      const now = Date.now();
      setNotes((prev) =>
        prev.map((n) =>
          n.id === noteId
            ? {
                ...n,
                ...synthesisUpdates,
                updatedAtMs: now,
              }
            : n
        )
      );
      const localLog: InferenceLog = {
        id: makeSafeDocId('log'),
        ownerId: 'local',
        noteId,
        noteTitle,
        taskType: task,
        requestedMode: result.requestedMode,
        actualSource: result.actualSource,
        modelName: result.modelName,
        latencyMs: result.latencyMs,
        charCount: result.charCount,
        offline: result.offline,
        createdAtMs: now,
      };
      setLogs((prev) => [localLog, ...prev]);
    }
  }

  async function handleDeleteNote(noteId: string) {
    if (user) {
      await deleteNoteInFirestore(noteId);
    } else {
      setNotes((prev) => {
        const next = prev.filter((n) => n.id !== noteId);
        if (selectedNoteId === noteId) {
          setSelectedNoteId(next[0]?.id ?? '');
        }
        return next;
      });
    }
  }

  async function handleRefreshRemoteConfig() {
    const cfg = await refreshRemoteConfig();
    setRemoteConfig(cfg);
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAFA] text-slate-900">
      <TopBar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        user={user}
        authLoading={authLoading}
        onSignIn={() => void handleSignIn()}
        onSignOut={() => void handleSignOut()}
      />

      {/* Mobile secondary navigation bar */}
      <div className="md:hidden flex items-center gap-2 px-4 py-2 bg-white border-b border-slate-200 overflow-x-auto">
        {(
          [
            { id: 'workspace', label: 'Workspace' },
            { id: 'logs', label: 'Routing Logs' },
            { id: 'remote-config', label: 'Remote Config' },
            { id: 'setup', label: 'Setup Guide' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setActiveSection(item.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
              activeSection === item.id
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 bg-slate-100'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {activeSection === 'workspace' && (
        <WorkspaceView
          notes={notes}
          selectedNoteId={selectedNoteId}
          onSelectNote={setSelectedNoteId}
          onCreateNote={() => void handleCreateNote()}
          onSaveNoteContent={handleSaveNoteContent}
          onSaveSynthesis={handleSaveSynthesis}
          onDeleteNote={handleDeleteNote}
          diagnostics={diagnostics}
          remoteConfig={remoteConfig}
          routingMode={routingMode}
          onChangeRoutingMode={setRoutingMode}
          isSignedIn={Boolean(user)}
          onOpenSetupGuide={() => setActiveSection('setup')}
        />
      )}

      {activeSection === 'logs' && (
        <RoutingLogsView
          logs={logs}
          isSignedIn={Boolean(user)}
          onClearLocalLogs={() => setLogs([])}
        />
      )}

      {activeSection === 'remote-config' && (
        <RemoteConfigView
          remoteConfig={remoteConfig}
          onRefreshRemoteConfig={handleRefreshRemoteConfig}
          onOverrideLocalConfig={(next) => {
            setRemoteConfig(next);
            setRoutingMode(next.default_inference_mode);
          }}
        />
      )}

      {activeSection === 'setup' && (
        <SetupGuideView
          diagnostics={diagnostics}
          onRefreshDiagnostics={refreshEnvironmentDiagnostics}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}
