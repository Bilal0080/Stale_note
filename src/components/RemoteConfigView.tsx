import { useState } from 'react';
import { RefreshCw, SlidersHorizontal } from 'lucide-react';
import { REMOTE_CONFIG_DEFAULTS } from '../services/remoteConfig';
import type { HybridRoutingMode, RemoteConfigValues } from '../types';

interface RemoteConfigViewProps {
  remoteConfig: RemoteConfigValues;
  onRefreshRemoteConfig: () => Promise<void>;
  onOverrideLocalConfig: (next: RemoteConfigValues) => void;
}

export function RemoteConfigView({
  remoteConfig,
  onRefreshRemoteConfig,
  onOverrideLocalConfig,
}: RemoteConfigViewProps) {
  const [refreshing, setRefreshing] = useState(false);
  const [draftThreshold, setDraftThreshold] = useState(
    String(remoteConfig.on_device_max_chars)
  );
  const [draftAutoRouting, setDraftAutoRouting] = useState(
    remoteConfig.enable_auto_routing
  );
  const [draftDefaultMode, setDraftDefaultMode] = useState<HybridRoutingMode>(
    remoteConfig.default_inference_mode
  );
  const [draftCloudModel, setDraftCloudModel] = useState(
    remoteConfig.cloud_fallback_model
  );
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  async function handleRefresh() {
    setRefreshing(true);
    setSavedNotice(null);
    try {
      await onRefreshRemoteConfig();
      setSavedNotice('Fetched and activated latest Firebase Remote Config parameters.');
    } finally {
      setRefreshing(false);
    }
  }

  function handleApplySessionOverride(e: React.FormEvent) {
    e.preventDefault();
    const parsedThreshold = Math.max(
      200,
      Math.min(20000, Number.parseInt(draftThreshold, 10) || 2500)
    );
    onOverrideLocalConfig({
      ...remoteConfig,
      on_device_max_chars: parsedThreshold,
      enable_auto_routing: draftAutoRouting,
      default_inference_mode: draftDefaultMode,
      cloud_fallback_model: draftCloudModel.trim() || 'gemini-2.5-flash',
    });
    setDraftThreshold(String(parsedThreshold));
    setSavedNotice(
      `Applied session routing threshold (${parsedThreshold.toLocaleString()} chars) to the Auto router.`
    );
  }

  function handleResetDefaults() {
    setDraftThreshold(String(REMOTE_CONFIG_DEFAULTS.on_device_max_chars));
    setDraftAutoRouting(REMOTE_CONFIG_DEFAULTS.enable_auto_routing);
    setDraftDefaultMode(REMOTE_CONFIG_DEFAULTS.default_inference_mode);
    setDraftCloudModel(REMOTE_CONFIG_DEFAULTS.cloud_fallback_model);
    onOverrideLocalConfig({
      ...remoteConfig,
      on_device_max_chars: REMOTE_CONFIG_DEFAULTS.on_device_max_chars,
      enable_auto_routing: REMOTE_CONFIG_DEFAULTS.enable_auto_routing,
      default_inference_mode: REMOTE_CONFIG_DEFAULTS.default_inference_mode,
      cloud_fallback_model: REMOTE_CONFIG_DEFAULTS.cloud_fallback_model,
    });
    setSavedNotice('Restored default Remote Config thresholds.');
  }

  const rows = [
    {
      key: 'on_device_max_chars',
      value: `${remoteConfig.on_device_max_chars.toLocaleString()} chars`,
      source: remoteConfig.sources.on_device_max_chars ?? 'default',
      purpose:
        'Maximum note length routed to On-Device Gemini Nano before Auto mode hands off to Cloud Gemini.',
    },
    {
      key: 'enable_auto_routing',
      value: String(remoteConfig.enable_auto_routing),
      source: remoteConfig.sources.enable_auto_routing ?? 'default',
      purpose:
        'Toggles length-aware Auto handoff between PREFER_ON_DEVICE and PREFER_IN_CLOUD.',
    },
    {
      key: 'default_inference_mode',
      value: remoteConfig.default_inference_mode,
      source: remoteConfig.sources.default_inference_mode ?? 'default',
      purpose: 'Initial routing mode selected when opening the SlateNote workspace.',
    },
    {
      key: 'cloud_fallback_model',
      value: remoteConfig.cloud_fallback_model,
      source: remoteConfig.sources.cloud_fallback_model ?? 'default',
      purpose:
        'Cloud Gemini model identifier passed in HybridParams.inCloudParams when falling back.',
    },
  ];

  return (
    <div className="max-w-[1200px] mx-auto px-6 py-8 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">
            Firebase Remote Config Governance
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Tune hybrid on-device vs. cloud handoff thresholds dynamically via <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">firebase/remote-config</code> without redeploying client code.
          </p>
        </div>

        <button
          type="button"
          onClick={handleRefresh}
          disabled={refreshing}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          <span>{refreshing ? 'Fetching...' : 'Fetch & Activate Config'}</span>
        </button>
      </div>

      {savedNotice && (
        <div className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 text-sm text-slate-700">
          {savedNotice}
        </div>
      )}

      {/* Active Parameter Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">
            Active Remote Config Parameters
          </h2>
          <span className="text-xs text-slate-500 font-mono tabular-nums">
            {remoteConfig.lastFetchTimeMs
              ? `Last activated: ${new Date(remoteConfig.lastFetchTimeMs).toLocaleTimeString()}`
              : 'Using bundled in-app defaults'}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-3 px-5">Parameter Key</th>
                <th className="py-3 px-5">Active Value</th>
                <th className="py-3 px-5">Origin</th>
                <th className="py-3 px-5">Routing Role</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {rows.map((row) => (
                <tr key={row.key}>
                  <td className="py-3.5 px-5 font-mono text-xs font-medium text-slate-900 whitespace-nowrap">
                    {row.key}
                  </td>
                  <td className="py-3.5 px-5 font-mono text-xs text-blue-700 tabular-nums whitespace-nowrap">
                    {row.value}
                  </td>
                  <td className="py-3.5 px-5 text-xs text-slate-600 capitalize whitespace-nowrap">
                    {row.source}
                  </td>
                  <td className="py-3.5 px-5 text-xs text-slate-600">
                    {row.purpose}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Live Threshold Tester for Hackathon Judging */}
      <form
        onSubmit={handleApplySessionOverride}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
      >
        <div className="flex items-center gap-2.5">
          <SlidersHorizontal className="w-4 h-4 text-slate-700" />
          <h2 className="text-base font-semibold text-slate-900">
            Session Threshold Simulator
          </h2>
        </div>
        <p className="text-sm text-slate-600">
          Test how changing Remote Config thresholds immediately alters Auto routing in the Workspace without modifying your Firebase Console template.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-700">
              On-Device Character Ceiling
            </span>
            <input
              type="number"
              min={200}
              max={20000}
              step={100}
              value={draftThreshold}
              onChange={(e) => setDraftThreshold(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-700">
              Cloud Fallback Model
            </span>
            <input
              type="text"
              value={draftCloudModel}
              onChange={(e) => setDraftCloudModel(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-700">
              Default Workspace Mode
            </span>
            <select
              value={draftDefaultMode}
              onChange={(e) =>
                setDraftDefaultMode(e.target.value as HybridRoutingMode)
              }
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="auto">Auto (Hybrid)</option>
              <option value="prefer_on_device">Prefer On-Device</option>
              <option value="only_on_device">Only On-Device</option>
              <option value="prefer_in_cloud">Prefer Cloud</option>
              <option value="only_in_cloud">Only In-Cloud</option>
            </select>
          </label>
        </div>

        <label className="inline-flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={draftAutoRouting}
            onChange={(e) => setDraftAutoRouting(e.target.checked)}
            className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
          />
          <span>Enable automatic length-based cloud handoff in Auto mode</span>
        </label>

        <div className="flex items-center gap-3 pt-2">
          <button
            type="submit"
            className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
          >
            Apply Session Override
          </button>
          <button
            type="button"
            onClick={handleResetDefaults}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
          >
            Reset to Defaults
          </button>
        </div>
      </form>
    </div>
  );
}
