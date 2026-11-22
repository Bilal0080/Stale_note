import {
  fetchAndActivate,
  getBoolean,
  getNumber,
  getString,
  getValue,
} from 'firebase/remote-config';
import { remoteConfig } from '../lib/firebase';
import type { HybridRoutingMode, RemoteConfigValues } from '../types';

export const REMOTE_CONFIG_DEFAULTS = {
  on_device_max_chars: 2500,
  default_inference_mode: 'auto',
  cloud_fallback_model: 'gemini-2.5-flash',
  enable_auto_routing: true,
} as const;

if (remoteConfig) {
  remoteConfig.settings.minimumFetchIntervalMillis = 60_000;
  remoteConfig.defaultConfig = {
    on_device_max_chars: REMOTE_CONFIG_DEFAULTS.on_device_max_chars,
    default_inference_mode: REMOTE_CONFIG_DEFAULTS.default_inference_mode,
    cloud_fallback_model: REMOTE_CONFIG_DEFAULTS.cloud_fallback_model,
    enable_auto_routing: REMOTE_CONFIG_DEFAULTS.enable_auto_routing,
  };
}

function sanitizeMode(raw: string): HybridRoutingMode {
  switch (raw) {
    case 'auto':
    case 'prefer_on_device':
    case 'only_on_device':
    case 'prefer_in_cloud':
    case 'only_in_cloud':
      return raw;
    default:
      return 'auto';
  }
}

export function readRemoteConfigSnapshot(
  lastFetchTimeMs: number | null
): RemoteConfigValues {
  if (!remoteConfig) {
    return {
      on_device_max_chars: REMOTE_CONFIG_DEFAULTS.on_device_max_chars,
      default_inference_mode: sanitizeMode(
        REMOTE_CONFIG_DEFAULTS.default_inference_mode
      ),
      cloud_fallback_model: REMOTE_CONFIG_DEFAULTS.cloud_fallback_model,
      enable_auto_routing: REMOTE_CONFIG_DEFAULTS.enable_auto_routing,
      sources: {
        on_device_max_chars: 'default',
        default_inference_mode: 'default',
        cloud_fallback_model: 'default',
        enable_auto_routing: 'default',
      },
      lastFetchTimeMs: null,
    };
  }

  const maxChars = Math.max(
    200,
    Math.min(20000, getNumber(remoteConfig, 'on_device_max_chars') || 2500)
  );
  const rawMode = getString(remoteConfig, 'default_inference_mode');
  const cloudModel =
    getString(remoteConfig, 'cloud_fallback_model') || 'gemini-2.5-flash';
  const autoRouting = getBoolean(remoteConfig, 'enable_auto_routing');

  return {
    on_device_max_chars: maxChars,
    default_inference_mode: sanitizeMode(rawMode),
    cloud_fallback_model: cloudModel,
    enable_auto_routing: autoRouting,
    sources: {
      on_device_max_chars: getValue(
        remoteConfig,
        'on_device_max_chars'
      ).getSource(),
      default_inference_mode: getValue(
        remoteConfig,
        'default_inference_mode'
      ).getSource(),
      cloud_fallback_model: getValue(
        remoteConfig,
        'cloud_fallback_model'
      ).getSource(),
      enable_auto_routing: getValue(
        remoteConfig,
        'enable_auto_routing'
      ).getSource(),
    },
    lastFetchTimeMs,
  };
}

export async function refreshRemoteConfig(): Promise<RemoteConfigValues> {
  if (!remoteConfig) {
    return readRemoteConfigSnapshot(null);
  }
  try {
    await fetchAndActivate(remoteConfig);
    return readRemoteConfigSnapshot(Date.now());
  } catch (err) {
    console.warn('Remote Config fetch fell back to defaults:', err);
    return readRemoteConfigSnapshot(null);
  }
}
