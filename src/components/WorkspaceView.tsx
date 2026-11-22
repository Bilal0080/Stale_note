import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Cloud,
  Copy,
  Cpu,
  FilePlus2,
  ListChecks,
  PenLine,
  Search,
  Send,
  Sparkles,
  Trash2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  formatHybridAiError,
  resolveEffectiveInferenceMode,
  runHybridInference,
} from '../services/hybridAi';
import {
  BLUEPRINT_LIMITS,
  VALID_FOLDERS,
  type HybridExecutionResult,
  type HybridRoutingMode,
  type HybridRuntimeDiagnostics,
  type InferenceTaskType,
  type Note,
  type NoteFolder,
  type RemoteConfigValues,
} from '../types';

interface WorkspaceViewProps {
  notes: Note[];
  selectedNoteId: string;
  onSelectNote: (noteId: string) => void;
  onCreateNote: () => void;
  onSaveNoteContent: (
    noteId: string,
    updates: { title: string; content: string; folder: NoteFolder }
  ) => Promise<void>;
  onSaveSynthesis: (
    noteId: string,
    task: InferenceTaskType,
    result: HybridExecutionResult
  ) => Promise<void>;
  onDeleteNote: (noteId: string) => Promise<void>;
  diagnostics: HybridRuntimeDiagnostics;
  remoteConfig: RemoteConfigValues;
  routingMode: HybridRoutingMode;
  onChangeRoutingMode: (mode: HybridRoutingMode) => void;
  isSignedIn: boolean;
  onOpenSetupGuide: () => void;
}

function FormattedOutput({ text }: { text: string }) {
  const lines = text.split('\n');
  return (
    <div className="space-y-2 text-sm text-slate-700 leading-relaxed">
      {lines.map((rawLine, index) => {
        const line = rawLine.trim();
        if (!line) {
          return <div key={index} className="h-1" />;
        }
        if (line.startsWith('### ')) {
          return (
            <h4 key={index} className="text-sm font-semibold text-slate-900 pt-1">
              {line.slice(4)}
            </h4>
          );
        }
        if (line.startsWith('## ') || line.startsWith('# ')) {
          return (
            <h3 key={index} className="text-base font-semibold text-slate-900 pt-1">
              {line.replace(/^#{1,2}\s+/, '')}
            </h3>
          );
        }
        if (line.startsWith('- ') || line.startsWith('* ') || /^\d+\.\s/.test(line)) {
          const cleanBullet = line.replace(/^([-*]|\d+\.)\s+/, '');
          return (
            <div key={index} className="flex items-start gap-2 pl-1">
              <span className="text-slate-400 select-none" aria-hidden="true">
                &bull;
              </span>
              <span>{cleanBullet}</span>
            </div>
          );
        }
        return <p key={index}>{line}</p>;
      })}
    </div>
  );
}

const MODE_OPTIONS: { id: HybridRoutingMode; label: string }[] = [
  { id: 'auto', label: 'Auto' },
  { id: 'prefer_on_device', label: 'Prefer Local' },
  { id: 'only_on_device', label: 'Only Local' },
  { id: 'prefer_in_cloud', label: 'Prefer Cloud' },
];

export function WorkspaceView({
  notes,
  selectedNoteId,
  onSelectNote,
  onCreateNote,
  onSaveNoteContent,
  onSaveSynthesis,
  onDeleteNote,
  diagnostics,
  remoteConfig,
  routingMode,
  onChangeRoutingMode,
  isSignedIn,
  onOpenSetupGuide,
}: WorkspaceViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [folderFilter, setFolderFilter] = useState<NoteFolder | 'All'>('All');

  const activeNote = useMemo(
    () => notes.find((n) => n.id === selectedNoteId) ?? notes[0] ?? null,
    [notes, selectedNoteId]
  );

  const [draftTitle, setDraftTitle] = useState(activeNote?.title ?? '');
  const [draftContent, setDraftContent] = useState(activeNote?.content ?? '');
  const [draftFolder, setDraftFolder] = useState<NoteFolder>(
    activeNote?.folder ?? 'Research'
  );
  const [isSaving, setIsSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  const [activeTask, setActiveTask] = useState<InferenceTaskType | null>(null);
  const [isRunningAi, setIsRunningAi] = useState(false);
  const [streamedOutput, setStreamedOutput] = useState('');
  const [lastResult, setLastResult] = useState<HybridExecutionResult | null>(null);
  const [aiError, setAiError] = useState<{
    title: string;
    message: string;
    hint: string;
  } | null>(null);
  const [customQuestion, setCustomQuestion] = useState('');
  const [copiedOutput, setCopiedOutput] = useState(false);

  // Sync editor drafts when activeNote changes
  useEffect(() => {
    if (activeNote) {
      setDraftTitle(activeNote.title);
      setDraftContent(activeNote.content);
      setDraftFolder(activeNote.folder);
      setSaveFeedback(null);
      setAiError(null);
      setStreamedOutput(activeNote.summary || activeNote.actionItems || '');
      setLastResult(null);
    }
  }, [activeNote?.id]);

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return notes.filter((n) => {
      const folderMatch = folderFilter === 'All' || n.folder === folderFilter;
      const queryMatch =
        !q ||
        n.title.toLowerCase().includes(q) ||
        n.content.toLowerCase().includes(q);
      return folderMatch && queryMatch;
    });
  }, [notes, folderFilter, searchQuery]);

  const hasUnsavedChanges =
    activeNote !== null &&
    (draftTitle !== activeNote.title ||
      draftContent !== activeNote.content ||
      draftFolder !== activeNote.folder);

  const charCount = draftContent.length;
  const wordCount = useMemo(() => {
    const trimmed = draftContent.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }, [draftContent]);

  const plannedRoute = useMemo(
    () =>
      resolveEffectiveInferenceMode(
        routingMode,
        charCount,
        diagnostics.online,
        remoteConfig
      ),
    [routingMode, charCount, diagnostics.online, remoteConfig]
  );

  async function handleSave() {
    if (!activeNote || isSaving) return;
    setIsSaving(true);
    setSaveFeedback(null);
    try {
      await onSaveNoteContent(activeNote.id, {
        title: draftTitle,
        content: draftContent,
        folder: draftFolder,
      });
      setSaveFeedback('Saved');
    } finally {
      setIsSaving(false);
    }
  }

  async function handleRunTask(task: InferenceTaskType) {
    if (!activeNote || isRunningAi) return;
    if (!draftContent.trim()) {
      setAiError({
        title: 'Note Content Required',
        message: 'Add text to this note before running hybrid inference.',
        hint: 'Write a few sentences or select one of the sample field notes.',
      });
      return;
    }

    if (hasUnsavedChanges) {
      await handleSave();
    }

    setActiveTask(task);
    setIsRunningAi(true);
    setAiError(null);
    setStreamedOutput('');
    setLastResult(null);

    try {
      const result = await runHybridInference({
        task,
        noteTitle: draftTitle || 'Untitled Note',
        noteContent: draftContent,
        customQuestion: task === 'ask' ? customQuestion : undefined,
        selectedMode: routingMode,
        remoteConfig,
        onChunk: (partial) => setStreamedOutput(partial),
      });

      setStreamedOutput(result.text);
      setLastResult(result);
      await onSaveSynthesis(activeNote.id, task, result);
      if (task === 'ask') {
        setCustomQuestion('');
      }
    } catch (err) {
      setAiError(formatHybridAiError(err));
    } finally {
      setIsRunningAi(false);
    }
  }

  async function handleCopyOutput() {
    const textToCopy = streamedOutput || activeNote?.summary || '';
    if (!textToCopy) return;
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopiedOutput(true);
      setTimeout(() => setCopiedOutput(false), 1800);
    } catch {
      // Clipboard blocked in restricted context
    }
  }

  return (
    <div className="flex-1 flex flex-col lg:flex-row min-h-0 bg-[#FAFAFA]">
      {/* Left Sidebar: Notes List (260px on desktop) */}
      <aside className="w-full lg:w-[272px] bg-white border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col shrink-0">
        <div className="p-4 border-b border-slate-200 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">Notes</h2>
            <button
              type="button"
              onClick={onCreateNote}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>New Note</span>
            </button>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search notes..."
              aria-label="Search notes"
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
            />
          </div>

          <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
            {(['All', ...VALID_FOLDERS] as const).map((folder) => (
              <button
                key={folder}
                type="button"
                onClick={() => setFolderFilter(folder)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  folderFilter === folder
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {folder}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 max-h-[240px] lg:max-h-none">
          {filteredNotes.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              No notes match your filter.
            </div>
          ) : (
            filteredNotes.map((note) => {
              const isSelected = activeNote?.id === note.id;
              return (
                <button
                  key={note.id}
                  type="button"
                  onClick={() => onSelectNote(note.id)}
                  className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                    isSelected ? 'bg-blue-50/60' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="text-sm font-medium text-slate-900 truncate">
                    {note.title || 'Untitled Note'}
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-500 font-mono tabular-nums truncate">
                    <span className="font-sans">{note.folder}</span>
                    <span aria-hidden="true">&middot;</span>
                    <span>{note.content.length.toLocaleString()} chars</span>
                    {note.lastInferenceSource !== 'none' && (
                      <>
                        <span aria-hidden="true">&middot;</span>
                        <span className="font-sans">
                          {note.lastInferenceSource === 'on_device'
                            ? 'Local'
                            : 'Cloud'}
                        </span>
                      </>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-3 border-t border-slate-200 bg-slate-50/70 text-xs text-slate-500">
          {isSignedIn
            ? 'Synced to Cloud Firestore'
            : 'Guest mode (stored locally in browser)'}
        </div>
      </aside>

      {/* Center Document Editor */}
      <main className="flex-1 flex flex-col min-w-0 bg-white border-b lg:border-b-0 lg:border-r border-slate-200">
        {activeNote ? (
          <>
            <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <select
                  aria-label="Note folder"
                  value={draftFolder}
                  onChange={(e) => setDraftFolder(e.target.value as NoteFolder)}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 shrink-0"
                >
                  {VALID_FOLDERS.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>

                <div className="text-xs text-slate-500 font-mono tabular-nums truncate">
                  {wordCount.toLocaleString()} words &middot;{' '}
                  {charCount.toLocaleString()} /{' '}
                  {remoteConfig.on_device_max_chars.toLocaleString()} local ceiling
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {saveFeedback && !hasUnsavedChanges && (
                  <span className="text-xs text-emerald-700 font-medium mr-1">
                    {saveFeedback}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => void handleSave()}
                  disabled={!hasUnsavedChanges || isSaving}
                  className="px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-default"
                >
                  {isSaving ? 'Saving...' : 'Save'}
                </button>
                <button
                  type="button"
                  onClick={() => void onDeleteNote(activeNote.id)}
                  aria-label="Delete note"
                  className="p-2 text-slate-400 hover:text-red-600 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 flex flex-col px-6 lg:px-10 py-6 overflow-y-auto">
              <input
                type="text"
                value={draftTitle}
                maxLength={BLUEPRINT_LIMITS.NOTE_TITLE_MAX}
                onChange={(e) => setDraftTitle(e.target.value)}
                placeholder="Note title..."
                aria-label="Note title"
                className="text-2xl font-semibold text-slate-900 placeholder:text-slate-300 focus:outline-none pb-3 border-b border-slate-100"
                style={{ fontFamily: 'var(--font-display)' }}
              />
              <textarea
                value={draftContent}
                maxLength={BLUEPRINT_LIMITS.NOTE_CONTENT_MAX}
                onChange={(e) => setDraftContent(e.target.value)}
                placeholder="Write field observations, private meeting notes, or paste a long technical RFC to test automatic cloud handoff..."
                aria-label="Note content"
                className="flex-1 min-h-[320px] pt-4 text-[15px] leading-relaxed text-slate-800 placeholder:text-slate-300 resize-none focus:outline-none"
              />
            </div>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-10 text-center space-y-3">
            <h2 className="text-lg font-semibold text-slate-900">
              No note selected
            </h2>
            <p className="text-sm text-slate-500 max-w-sm">
              Create a new note or choose an existing document from the sidebar to run hybrid on-device and cloud inference.
            </p>
            <button
              type="button"
              onClick={onCreateNote}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
            >
              Create First Note
            </button>
          </div>
        )}
      </main>

      {/* Right Hybrid AI Synthesis Panel (390px on desktop) */}
      <section
        aria-label="Hybrid AI Synthesis"
        className="w-full lg:w-[400px] bg-[#FAFAFA] flex flex-col shrink-0"
      >
        <div className="p-5 bg-white border-b border-slate-200 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">
              Firebase AI Logic Router
            </h2>
            <div className="flex items-center gap-2 text-xs font-medium">
              {diagnostics.online ? (
                <span className="inline-flex items-center gap-1 text-emerald-700">
                  <Wifi className="w-3.5 h-3.5" />
                  <span>Online</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-amber-700">
                  <WifiOff className="w-3.5 h-3.5" />
                  <span>Offline</span>
                </span>
              )}
            </div>
          </div>

          {/* Mode Segmented Control */}
          <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 rounded-lg">
            {MODE_OPTIONS.map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => onChangeRoutingMode(option.id)}
                className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap truncate cursor-pointer ${
                  routingMode === option.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>

          {/* Real-time Route Prediction */}
          <div className="text-xs text-slate-600 leading-relaxed bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1.5">
            <div className="flex items-center justify-between font-medium text-slate-900">
              <span>SDK Target Mode</span>
              <span className="font-mono text-[11px] text-blue-700">
                {plannedRoute.inferenceMode}
              </span>
            </div>
            <p>{plannedRoute.reason}</p>
            <div className="pt-1 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-500">
              <span>Chrome Gemini Nano</span>
              <span className="font-medium text-slate-700 capitalize">
                {diagnostics.chromeNanoAvailability}
              </span>
            </div>
          </div>

          {/* Primary Synthesis Actions */}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              disabled={!activeNote || isRunningAi}
              onClick={() => void handleRunTask('summarize')}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>Summarize</span>
            </button>
            <button
              type="button"
              disabled={!activeNote || isRunningAi}
              onClick={() => void handleRunTask('actions')}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
            >
              <ListChecks className="w-3.5 h-3.5 shrink-0" />
              <span>Actions</span>
            </button>
            <button
              type="button"
              disabled={!activeNote || isRunningAi}
              onClick={() => void handleRunTask('rewrite')}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
            >
              <PenLine className="w-3.5 h-3.5 shrink-0" />
              <span>Rewrite</span>
            </button>
          </div>

          {/* Custom Note Prompt */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleRunTask('ask');
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={customQuestion}
              onChange={(e) => setCustomQuestion(e.target.value)}
              placeholder="Ask a question about this note..."
              aria-label="Ask a question about this note"
              className="flex-1 min-w-0 px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <button
              type="submit"
              disabled={!activeNote || isRunningAi || !customQuestion.trim()}
              aria-label="Send question"
              className="p-2 text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-40 transition-colors shrink-0 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>

        {/* Output & Provenance Canvas */}
        <div className="flex-1 p-5 overflow-y-auto space-y-4">
          {isRunningAi && (
            <div className="text-xs font-medium text-blue-700">
              Executing {activeTask} via {plannedRoute.inferenceMode}...
            </div>
          )}

          {aiError && (
            <div className="bg-white border border-red-200 rounded-xl p-4 space-y-2">
              <div className="flex items-center gap-2 text-red-700 text-xs font-semibold">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{aiError.title}</span>
              </div>
              <p className="text-xs text-slate-700 leading-relaxed">
                {aiError.hint}
              </p>
              <p className="text-[11px] font-mono text-slate-500 break-words">
                {aiError.message}
              </p>
              <button
                type="button"
                onClick={onOpenSetupGuide}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 pt-1 cursor-pointer"
              >
                <span>Open Setup Guide</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {(lastResult || streamedOutput) && !aiError && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
                {lastResult ? (
                  <div className="flex items-center gap-2 text-xs font-medium">
                    {lastResult.actualSource === 'on_device' ? (
                      <span className="inline-flex items-center gap-1.5 text-emerald-700">
                        <Cpu className="w-3.5 h-3.5 shrink-0" />
                        <span>Executed On-Device</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-blue-700">
                        <Cloud className="w-3.5 h-3.5 shrink-0" />
                        <span>Executed In-Cloud</span>
                      </span>
                    )}
                    <span className="text-slate-300" aria-hidden="true">
                      &middot;
                    </span>
                    <span className="font-mono text-slate-500 tabular-nums">
                      {lastResult.latencyMs} ms
                    </span>
                  </div>
                ) : (
                  <span className="text-xs font-medium text-slate-600">
                    {activeNote?.lastInferenceSource === 'on_device'
                      ? 'Saved Local Synthesis'
                      : activeNote?.lastInferenceSource === 'in_cloud'
                        ? 'Saved Cloud Synthesis'
                        : 'AI Output'}
                  </span>
                )}

                <button
                  type="button"
                  onClick={() => void handleCopyOutput()}
                  className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  {copiedOutput ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>

              <div className="p-4">
                <FormattedOutput text={streamedOutput} />
              </div>

              {lastResult && (
                <div className="px-4 py-2.5 border-t border-slate-100 bg-slate-50/70 text-[11px] font-mono text-slate-500 flex items-center justify-between tabular-nums">
                  <span>{lastResult.modelName}</span>
                  <span>{lastResult.charCount.toLocaleString()} chars</span>
                </div>
              )}
            </div>
          )}

          {!isRunningAi && !streamedOutput && !aiError && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
              <h3 className="text-xs font-semibold text-slate-900">
                Ready for Hybrid Inference
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Select <strong>Summarize</strong>, <strong>Actions</strong>, or{' '}
                <strong>Rewrite</strong> above. Notes under{' '}
                <span className="font-mono tabular-nums">
                  {remoteConfig.on_device_max_chars.toLocaleString()}
                </span>{' '}
                characters prioritize Gemini Nano on-device; longer documents hand off automatically to Gemini in the cloud.
              </p>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
