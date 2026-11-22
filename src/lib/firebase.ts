import { initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
  type Firestore,
} from 'firebase/firestore';
import {
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
  type AppCheck,
} from 'firebase/app-check';
import { getRemoteConfig, type RemoteConfig } from 'firebase/remote-config';
import { getAI, GoogleAIBackend, type AI } from 'firebase/ai';
import firebaseConfig from '../../firebase-applet-config.json';

const isPlaceholder = (value: string) =>
  !value ||
  value.includes('*') ||
  value.startsWith('YOUR_') ||
  value.startsWith('your-');

const rawEnvKey = (
  (import.meta.env.VITE_FIREBASE_API_KEY as string | undefined) ?? ''
).trim();
const rawJsonKey = (firebaseConfig.apiKey ?? '').trim();

const resolvedApiKey = !isPlaceholder(rawEnvKey)
  ? rawEnvKey
  : !isPlaceholder(rawJsonKey)
    ? rawJsonKey
    : '';

export const isFirebaseApiKeyConfigured = resolvedApiKey.length > 0;

export let app: FirebaseApp | null = null;
export let db: Firestore | null = null;
export let auth: Auth | null = null;
export let ai: AI | null = null;
export let remoteConfig: RemoteConfig | null = null;

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

let appCheckInstance: AppCheck | null = null;
let appCheckMode: 'recaptcha-enterprise' | 'debug-token' | 'uninitialized' =
  'uninitialized';
let appCheckDetail = isFirebaseApiKeyConfigured
  ? 'App Check not initialized'
  : 'Firebase Web API key is masked ("********"). Set VITE_FIREBASE_API_KEY locally to activate Firebase Auth, Firestore, App Check, Remote Config, and cloud Gemini fallback.';

const STORAGE_DEBUG_TOKEN_KEY = 'slatenote_appcheck_debug_token';

function initAppCheckSafe(firebaseApp: FirebaseApp) {
  if (typeof window === 'undefined') return;
  try {
    const envSiteKey = (
      (import.meta.env.VITE_RECAPTCHA_SITE_KEY as string | undefined) ?? ''
    ).trim();
    const configSiteKey = (firebaseConfig.recaptchaSiteKey ?? '').trim();
    const siteKey = !isPlaceholder(envSiteKey)
      ? envSiteKey
      : !isPlaceholder(configSiteKey)
        ? configSiteKey
        : '';

    if (siteKey.length > 0) {
      appCheckInstance = initializeAppCheck(firebaseApp, {
        provider: new ReCaptchaEnterpriseProvider(siteKey),
        isTokenAutoRefreshEnabled: true,
      });
      appCheckMode = 'recaptcha-enterprise';
      appCheckDetail =
        'ReCaptchaEnterpriseProvider active with auto-refresh enabled.';
    } else {
      const savedToken = (
        window.localStorage.getItem(STORAGE_DEBUG_TOKEN_KEY) ?? ''
      ).trim();
      const envDebugToken = (
        (import.meta.env.VITE_APPCHECK_DEBUG_TOKEN as string | undefined) ?? ''
      ).trim();
      const globalTarget = self as unknown as Record<string, unknown>;
      globalTarget.FIREBASE_APPCHECK_DEBUG_TOKEN = !isPlaceholder(savedToken)
        ? savedToken
        : !isPlaceholder(envDebugToken)
          ? envDebugToken
          : true;

      appCheckInstance = initializeAppCheck(firebaseApp, {
        provider: new ReCaptchaEnterpriseProvider('debug-token-mode'),
        isTokenAutoRefreshEnabled: true,
      });
      appCheckMode = 'debug-token';
      appCheckDetail =
        typeof globalTarget.FIREBASE_APPCHECK_DEBUG_TOKEN === 'string'
          ? 'App Check Debug Provider active using custom debug token.'
          : 'App Check Debug Provider active (check browser DevTools console for debug token).';
    }
  } catch (err) {
    appCheckMode = 'uninitialized';
    appCheckDetail =
      err instanceof Error
        ? `App Check fallback: ${err.message}`
        : 'App Check initialization skipped.';
  }
}

if (isFirebaseApiKeyConfigured) {
  const effectiveFirebaseConfig = {
    ...firebaseConfig,
    apiKey: resolvedApiKey,
  };
  app = initializeApp(effectiveFirebaseConfig);
  // CRITICAL: Pass firestoreDatabaseId from firebase-applet-config.json
  db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
  auth = getAuth(app);
  ai = getAI(app, {
    backend: new GoogleAIBackend(),
  });
  remoteConfig = getRemoteConfig(app);
  initAppCheckSafe(app);

  // Startup Firestore connection check (per firebase-integration-rpc reference)
  const firestoreInstance = db;
  void (async () => {
    try {
      await getDocFromServer(doc(firestoreInstance, 'test', 'connection'));
    } catch (error) {
      if (
        error instanceof Error &&
        error.message.includes('the client is offline')
      ) {
        console.error(
          'Please check your Firebase configuration: Firestore client is offline.'
        );
      }
    }
  })();
}

export function getAppCheckStatus(): {
  instance: AppCheck | null;
  mode: 'recaptcha-enterprise' | 'debug-token' | 'uninitialized';
  detail: string;
} {
  return {
    instance: appCheckInstance,
    mode: appCheckMode,
    detail: appCheckDetail,
  };
}

export function saveCustomAppCheckDebugToken(token: string) {
  if (typeof window === 'undefined') return;
  const trimmed = token.trim();
  if (trimmed.length === 0) {
    window.localStorage.removeItem(STORAGE_DEBUG_TOKEN_KEY);
  } else {
    window.localStorage.setItem(STORAGE_DEBUG_TOKEN_KEY, trimmed);
  }
}

export function getSavedAppCheckDebugToken(): string {
  if (typeof window === 'undefined') return '';
  return window.localStorage.getItem(STORAGE_DEBUG_TOKEN_KEY) ?? '';
}

// Structured Firestore Error Handling (per error-handling-and-sdk.md)
export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid ?? null,
      email: auth?.currentUser?.email ?? null,
      emailVerified: auth?.currentUser?.emailVerified ?? null,
      isAnonymous: auth?.currentUser?.isAnonymous ?? null,
      tenantId: auth?.currentUser?.tenantId ?? null,
      providerInfo:
        auth?.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) ?? [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export { firebaseConfig };
