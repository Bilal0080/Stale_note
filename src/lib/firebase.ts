import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore, doc, getDocFromServer } from 'firebase/firestore';
import {
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
  type AppCheck,
} from 'firebase/app-check';
import { getRemoteConfig, type RemoteConfig } from 'firebase/remote-config';
import { getAI, GoogleAIBackend, type AI } from 'firebase/ai';
import firebaseConfig from '../../firebase-applet-config.json';

export const app = initializeApp(firebaseConfig);

// CRITICAL: Pass firestoreDatabaseId from firebase-applet-config.json
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Initialize Firebase AI Logic with the Gemini Developer API backend
export const ai: AI = getAI(app, {
  backend: new GoogleAIBackend(),
});

// Initialize Remote Config
export const remoteConfig: RemoteConfig = getRemoteConfig(app);

// Initialize App Check (uses ReCaptchaEnterpriseProvider when configured, or Debug Token in dev/hackathon mode)
let appCheckInstance: AppCheck | null = null;
let appCheckMode: 'recaptcha-enterprise' | 'debug-token' | 'uninitialized' = 'uninitialized';
let appCheckDetail = 'App Check not initialized';

const STORAGE_DEBUG_TOKEN_KEY = 'slatenote_appcheck_debug_token';

function initAppCheckSafe() {
  if (typeof window === 'undefined') return;
  try {
    const envSiteKey = import.meta.env.VITE_RECAPTCHA_SITE_KEY as string | undefined;
    const configSiteKey = firebaseConfig.recaptchaSiteKey;
    const siteKey = (envSiteKey || configSiteKey || '').trim();

    if (siteKey.length > 0) {
      appCheckInstance = initializeAppCheck(app, {
        provider: new ReCaptchaEnterpriseProvider(siteKey),
        isTokenAutoRefreshEnabled: true,
      });
      appCheckMode = 'recaptcha-enterprise';
      appCheckDetail = 'ReCaptchaEnterpriseProvider active with auto-refresh enabled.';
    } else {
      const savedToken = window.localStorage.getItem(STORAGE_DEBUG_TOKEN_KEY);
      const envDebugToken = import.meta.env.VITE_APPCHECK_DEBUG_TOKEN as string | undefined;
      const globalTarget = self as unknown as Record<string, unknown>;
      globalTarget.FIREBASE_APPCHECK_DEBUG_TOKEN =
        savedToken && savedToken.trim().length > 0
          ? savedToken.trim()
          : envDebugToken && envDebugToken.trim().length > 0
            ? envDebugToken.trim()
            : true;

      appCheckInstance = initializeAppCheck(app, {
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
      err instanceof Error ? `App Check fallback: ${err.message}` : 'App Check initialization skipped.';
  }
}

initAppCheckSafe();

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

// Startup Firestore connection check (per firebase-integration-rpc reference)
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration: Firestore client is offline.');
    }
  }
}
void testConnection();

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
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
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
