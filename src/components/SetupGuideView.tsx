import { useState } from 'react';
import { Check, Cpu, KeyRound, ShieldCheck } from 'lucide-react';
import {
  firebaseConfig,
  getSavedAppCheckDebugToken,
  isFirebaseApiKeyConfigured,
  saveCustomAppCheckDebugToken,
} from '../lib/firebase';
import type { HybridRuntimeDiagnostics } from '../types';

interface SetupGuideViewProps {
  diagnostics: HybridRuntimeDiagnostics;
  onRefreshDiagnostics: () => Promise<void>;
}

export function SetupGuideView({
  diagnostics,
  onRefreshDiagnostics,
}: SetupGuideViewProps) {
  const [debugTokenInput, setDebugTokenInput] = useState(
    getSavedAppCheckDebugToken()
  );
  const [tokenSaved, setTokenSaved] = useState(false);

  function handleSaveToken(e: React.FormEvent) {
    e.preventDefault();
    saveCustomAppCheckDebugToken(debugTokenInput);
    setTokenSaved(true);
  }

  return (
    <div className="max-w-[1000px] mx-auto px-6 py-8 space-y-8">
      <div className="border-b border-slate-200 pb-5">
        <h1 className="text-2xl font-semibold text-slate-900">
          Hybrid Inference &amp; Firebase Verification Guide
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Live diagnostics and step-by-step instructions to run Gemini Nano locally in Chrome alongside Firebase AI Logic cloud fallback, App Check, and Remote Config.
        </p>
      </div>

      {/* Live Environment Diagnostics */}
      <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
        <div className="px-5 py-4 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">
            Live Browser &amp; SDK Readiness
          </h2>
          <button
            type="button"
            onClick={() => void onRefreshDiagnostics()}
            className="text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
          >
            Re-check Environment
          </button>
        </div>

        <div className="p-5 grid grid-cols-1 md:grid-cols-3 gap-6 text-sm">
          <div className="space-y-1">
            <div className="text-xs font-medium text-slate-500">
              Chrome Gemini Nano
            </div>
            <div className="font-medium text-slate-900 capitalize">
              {diagnostics.chromeNanoAvailability}
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {diagnostics.chromeNanoDetail}
            </p>
          </div>

          <div className="space-y-1">
            <div className="text-xs font-medium text-slate-500">
              Firebase App Check
            </div>
            <div className="font-medium text-slate-900">
              {diagnostics.appCheckMode === 'recaptcha-enterprise'
                ? 'reCAPTCHA Enterprise'
                : diagnostics.appCheckMode === 'debug-token'
                  ? 'Debug Token Mode'
                  : 'Uninitialized'}
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {diagnostics.appCheckDetail}
            </p>
          </div>

          <div className="space-y-1">
            <div className="text-xs font-medium text-slate-500">
              Firebase Project ID
            </div>
            <div className="font-mono text-xs font-medium text-slate-900">
              {firebaseConfig.projectId}
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              API Key:{' '}
              <span className="font-mono">
                {isFirebaseApiKeyConfigured ? 'Configured' : 'Not set (example: "your api key")'}
              </span>{' '}
              &middot; DB:{' '}
              <span className="font-mono">{firebaseConfig.firestoreDatabaseId}</span>
            </p>
          </div>
        </div>
      </div>

      {/* Step-by-Step Setup */}
      <div className="space-y-6">
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <div className="flex items-center gap-2.5 text-slate-900">
            <Cpu className="w-4 h-4 text-blue-600 shrink-0" />
            <h2 className="text-base font-semibold">
              01. Enable On-Device Gemini Nano in Chrome
            </h2>
          </div>
          <ol className="list-decimal list-inside space-y-2 text-sm text-slate-600 leading-relaxed">
            <li>
              Open desktop Google Chrome (version 139 or newer).
            </li>
            <li>
              Navigate to{' '}
              <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded text-slate-900">
                chrome://flags/#prompt-api-for-gemini-nano-multimodal-input
              </code>{' '}
              and set it to <strong>Enabled</strong>, then relaunch Chrome.
            </li>
            <li>
              Return to the Workspace and run any short note with{' '}
              <strong>Auto (Hybrid)</strong> or <strong>Only On-Device</strong>.
              Chrome provisions Gemini Nano locally and SlateNote reports{' '}
              <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">
                inferenceSource: &quot;on_device&quot;
              </code>
              .
            </li>
            <li>
              To test offline resilience, open Chrome DevTools &rarr; Network &rarr;{' '}
              <strong>Offline</strong> and run Summarize on a short note.
            </li>
          </ol>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <div className="flex items-center gap-2.5 text-slate-900">
            <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0" />
            <h2 className="text-base font-semibold">
              02. Enable Firebase AI Logic &amp; Register App Check Debug Token
            </h2>
          </div>
          <ol className="list-decimal list-inside space-y-2 text-sm text-slate-600 leading-relaxed">
            <li>
              Open Firebase Console for project{' '}
              <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">
                {firebaseConfig.projectId}
              </code>{' '}
              &rarr; <strong>AI Logic</strong> &rarr; click <strong>Get Started</strong> to enable the Gemini Developer API backend (<code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">GoogleAIBackend</code>).
            </li>
            <li>
              In browser DevTools Console, locate the auto-generated{' '}
              <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">
                AppCheck debug token
              </code>{' '}
              and add it under{' '}
              <strong>Firebase Console &rarr; App Check &rarr; Apps &rarr; Manage debug tokens</strong>.
            </li>
          </ol>

          <form onSubmit={handleSaveToken} className="pt-3 border-t border-slate-200 space-y-3">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-700">
              <KeyRound className="w-3.5 h-3.5" />
              <span>Optional: Pin a Registered App Check Debug Token</span>
            </div>
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                value={debugTokenInput}
                onChange={(e) => {
                  setDebugTokenInput(e.target.value);
                  setTokenSaved(false);
                }}
                placeholder="Paste UUID debug token (leave blank to auto-generate)"
                className="flex-1 px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Save Debug Token
              </button>
            </div>
            {tokenSaved && (
              <p className="inline-flex items-center gap-1.5 text-xs text-emerald-700">
                <Check className="w-3.5 h-3.5" />
                <span>Saved to localStorage. Reload the page to re-initialize App Check with this token.</span>
              </p>
            )}
          </form>
        </section>
      </div>
    </div>
  );
}
