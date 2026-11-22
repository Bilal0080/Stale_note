import type { InferenceMode, InferenceSource } from 'firebase/ai';

export type NoteFolder = 'Research' | 'Meeting' | 'Personal' | 'Technical';

export type HybridRoutingMode =
  | 'auto'
  | 'prefer_on_device'
  | 'only_on_device'
  | 'prefer_in_cloud'
  | 'only_in_cloud';

export type InferenceTaskType = 'summarize' | 'actions' | 'rewrite' | 'ask';

export type NavSection = 'workspace' | 'logs' | 'remote-config' | 'setup';

/**
 * Validation constants synchronized verbatim with firebase-blueprint.json & firestore.rules.
 */
export const BLUEPRINT_LIMITS = {
  UID_MAX: 128,
  ID_MAX: 128,
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  DISPLAY_NAME_MAX: 120,
  EMAIL_MAX: 254,
  PHOTO_URL_MAX: 512,
  NOTE_TITLE_MAX: 160,
  NOTE_CONTENT_MAX: 100000,
  NOTE_SUMMARY_MAX: 20000,
  NOTE_ACTIONS_MAX: 20000,
  MODEL_NAME_MAX: 80,
  MAX_LATENCY_MS: 600000,
  MAX_CHAR_COUNT: 200000,
} as const;

export const VALID_FOLDERS: NoteFolder[] = [
  'Research',
  'Meeting',
  'Personal',
  'Technical',
];

export interface Note {
  id: string;
  ownerId: string;
  title: string;
  content: string;
  folder: NoteFolder;
  summary?: string;
  actionItems?: string;
  lastInferenceSource: InferenceSource | 'none';
  lastInferenceMode: InferenceMode | 'none';
  lastLatencyMs?: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface InferenceLog {
  id: string;
  ownerId: string;
  noteId: string;
  noteTitle: string;
  taskType: InferenceTaskType;
  requestedMode: InferenceMode;
  actualSource: InferenceSource;
  modelName: string;
  latencyMs: number;
  charCount: number;
  offline: boolean;
  createdAtMs: number;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email?: string;
  photoURL?: string;
  preferredMode: HybridRoutingMode;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface RemoteConfigValues {
  on_device_max_chars: number;
  default_inference_mode: HybridRoutingMode;
  cloud_fallback_model: string;
  enable_auto_routing: boolean;
  sources: Record<string, 'remote' | 'default' | 'static'>;
  lastFetchTimeMs: number | null;
}

export type ChromeNanoAvailability =
  | 'readily'
  | 'after-download'
  | 'downloading'
  | 'unavailable'
  | 'unsupported';

export interface HybridRuntimeDiagnostics {
  online: boolean;
  chromeNanoAvailability: ChromeNanoAvailability;
  chromeNanoDetail: string;
  appCheckMode: 'recaptcha-enterprise' | 'debug-token' | 'uninitialized';
  appCheckDetail: string;
}

export interface HybridExecutionResult {
  text: string;
  actualSource: InferenceSource;
  requestedMode: InferenceMode;
  modelName: string;
  latencyMs: number;
  charCount: number;
  offline: boolean;
  routingReason: string;
}
