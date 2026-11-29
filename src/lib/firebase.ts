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

interface FirebaseAppletConfig {
  projectId: string;
  appId: string;
  apiKey: string;
  authDomain: string;
  firestoreDatabaseId: string;
  storageBucket: string;
  messagingSenderId: string;
  measurementId: string;
  oAuthClientId: string;
  recaptchaSiteKey: string;
}

// Optional local config file (gitignored); falls back cleanly to VITE_FIREBASE_* env vars when absent
const localConfigModules = import.meta.glob<{ default: Partial<FirebaseAppletConfig> }>(
  '../../firebase-applet-config.json',
  { eager: true }
);
const localConfigFile: Partial<FirebaseAppletConfig> =
  Object.values(localConfigModules)[0]?.default ?? {};

const isPlaceholder = (value: string) => {
  const lower = value.toLowerCase();
  return (
    !value ||
    value.includes('*') ||
    lower.startsWith('your ') ||
    lower.startsWith('your_') ||
    lower.startsWith('your-') ||
    lower.startsWith('my_')
  );
};

function pickConfigValue(envValue: unknown, fileValue: unknown, fallback = ''): string {
  const envStr = typeof envValue === 'string' ? envValue.trim() : '';
  if (!isPlaceholder(envStr)) return envStr;
  const fileStr = typeof fileValue === 'string' ? fileValue.trim() : '';
  if (!isPlaceholder(fileStr)) return fileStr;
  return fallback;
}

export const firebaseConfig: FirebaseAppletConfig = {
  projectId: pickConfigValue(
    import.meta.env.VITE_FIREBASE_PROJECT_ID,
    localConfigFile.projectId,
    'your project id'
  ),
  appId: pickConfigValue(
    import.meta.env.VITE_FIREBASE_APP_ID,
    localConfigFile.appId,
    'your app id'
  ),
  apiKey: pickConfigValue(
    import.meta.env.VITE_FIREBASE_API_KEY,
    localConfigFile.apiKey,
    ''
  ),
  authDomain: pickConfigValue(
    import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    localConfigFile.authDomain,
    ''
  ),
  firestoreDatabaseId: pickConfigValue(
    import.meta.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID,
    localConfigFile.firestoreDatabaseId,
    '(default)'
  ),
  storageBucket: pickConfigValue(
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
    localConfigFile.storageBucket,
    ''
  ),
  messagingSenderId: pickConfigValue(
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    localConfigFile.messagingSenderId,
    ''
  ),
  measurementId: pickConfigValue(
    import.meta.env.VITE_FIREBASE_MEASUREMENT_ID,
    localConfigFile.measurementId,
    ''
  ),
  oAuthClientId: pickConfigValue(
    import.meta.env.VITE_FIREBASE_OAUTH_CLIENT_ID,
    localConfigFile.oAuthClientId,
    ''
  ),
  recaptchaSiteKey: pickConfigValue(
    import.meta.env.VITE_RECAPTCHA_SITE_KEY,
    localConfigFile.recaptchaSiteKey,
    ''
  ),
};

export const isFirebaseApiKeyConfigured =
  firebaseConfig.apiKey.length > 0 && !isPlaceholder(firebaseConfig.projectId);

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
  : 'Firebase API key not set (using example placeholder "your api key"). Set VITE_FIREBASE_API_KEY or copy firebase-applet-config.example.json to firebase-applet-config.json locally to enable cloud services.';

const STORAGE_DEBUG_TOKEN_KEY = 'slatenote_appcheck_debug_token';

function initAppCheckSafe(firebaseApp: FirebaseApp) {
  if (typeof window === 'undefined') return;
  try {
    const siteKey = firebaseConfig.recaptchaSiteKey;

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
  app = initializeApp(firebaseConfig);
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
