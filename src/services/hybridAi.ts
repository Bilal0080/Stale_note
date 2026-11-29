import {
  getGenerativeModel,
  InferenceMode,
  InferenceSource,
} from 'firebase/ai';
import { ai } from '../lib/firebase';
import type {
  ChromeNanoAvailability,
  HybridExecutionResult,
  HybridRoutingMode,
  InferenceTaskType,
  RemoteConfigValues,
} from '../types';

/**
 * Inspects Chrome's Built-in AI Prompt API (Gemini Nano) availability.
 * Checks both the newer global `LanguageModel` API and `window.ai.languageModel`.
 */
export async function detectChromeNanoAvailability(): Promise<{
  availability: ChromeNanoAvailability;
  detail: string;
}> {
  if (typeof window === 'undefined') {
    return { availability: 'unsupported', detail: 'Non-browser environment.' };
  }

  try {
    const globalAny = window as unknown as {
      LanguageModel?: {
        availability?: () => Promise<string>;
      };
      ai?: {
        languageModel?: {
          capabilities?: () => Promise<{ available?: string }>;
          availability?: () => Promise<string>;
        };
      };
    };

    if (globalAny.LanguageModel?.availability) {
      const status = await globalAny.LanguageModel.availability();
      if (status === 'available' || status === 'readily') {
        return {
          availability: 'readily',
          detail: 'Chrome Built-in Gemini Nano is downloaded and ready for local execution.',
        };
      }
      if (status === 'downloadable' || status === 'after-download') {
        return {
          availability: 'after-download',
          detail: 'Gemini Nano is supported and will download on your first on-device prompt.',
        };
      }
      if (status === 'downloading') {
        return {
          availability: 'downloading',
          detail: 'Gemini Nano model weights are currently downloading in Chrome.',
        };
      }
      return {
        availability: 'unavailable',
        detail: `Chrome Prompt API reported status "${status}". Cloud Gemini fallback will handle prompts.`,
      };
    }

    if (globalAny.ai?.languageModel) {
      const status = globalAny.ai.languageModel.availability
        ? await globalAny.ai.languageModel.availability()
        : (await globalAny.ai.languageModel.capabilities?.())?.available;
      if (status === 'readily' || status === 'available') {
        return {
          availability: 'readily',
          detail: 'Chrome Built-in Gemini Nano is ready for local execution.',
        };
      }
      if (status === 'after-download' || status === 'downloadable') {
        return {
          availability: 'after-download',
          detail: 'Gemini Nano is supported and will download on first local inference.',
        };
      }
      return {
        availability: 'unavailable',
        detail: `Local Prompt API status: ${status ?? 'unavailable'}. Cloud fallback active.`,
      };
    }

    return {
      availability: 'unsupported',
      detail:
        'Browser does not expose Chrome Prompt API (requires Chrome 139+ with Gemini Nano flags). Firebase AI Logic automatically falls back to cloud.',
    };
  } catch (err) {
    return {
      availability: 'unsupported',
      detail:
        err instanceof Error
          ? `Could not query Chrome Prompt API (${err.message}). Cloud fallback active.`
          : 'Could not query Chrome Prompt API. Cloud fallback active.',
    };
  }
}

export function resolveEffectiveInferenceMode(
  selectedMode: HybridRoutingMode,
  charCount: number,
  online: boolean,
  remoteConfig: RemoteConfigValues
): {
  inferenceMode: InferenceMode;
  reason: string;
} {
  if (selectedMode === 'prefer_on_device') {
    return {
      inferenceMode: InferenceMode.PREFER_ON_DEVICE,
      reason: 'Manual preference: Prefer On-Device (falls back to cloud if Gemini Nano is unavailable).',
    };
  }
  if (selectedMode === 'only_on_device') {
    return {
      inferenceMode: InferenceMode.ONLY_ON_DEVICE,
      reason: 'Manual strict local: Only On-Device (zero network egress).',
    };
  }
  if (selectedMode === 'prefer_in_cloud') {
    return {
      inferenceMode: InferenceMode.PREFER_IN_CLOUD,
      reason: 'Manual preference: Prefer Cloud (falls back to on-device if offline).',
    };
  }
  if (selectedMode === 'only_in_cloud') {
    return {
      inferenceMode: InferenceMode.ONLY_IN_CLOUD,
      reason: 'Manual strict cloud: Only In-Cloud Gemini.',
    };
  }

  // Auto Hybrid Routing governed by Remote Config & connectivity
  if (!online) {
    return {
      inferenceMode: InferenceMode.ONLY_ON_DEVICE,
      reason: 'Device is offline: Auto router locked execution strictly to On-Device Gemini Nano.',
    };
  }

  if (!remoteConfig.enable_auto_routing) {
    return {
      inferenceMode: InferenceMode.PREFER_ON_DEVICE,
      reason: 'Remote Config auto-threshold disabled: defaulting to Prefer On-Device.',
    };
  }

  if (charCount > remoteConfig.on_device_max_chars) {
    return {
      inferenceMode: InferenceMode.PREFER_IN_CLOUD,
      reason: `Document length (${charCount.toLocaleString()} chars) exceeds Remote Config threshold (${remoteConfig.on_device_max_chars.toLocaleString()} chars): handed off to Cloud Gemini.`,
    };
  }

  return {
    inferenceMode: InferenceMode.PREFER_ON_DEVICE,
    reason: `Document length (${charCount.toLocaleString()} chars) is within local budget (${remoteConfig.on_device_max_chars.toLocaleString()} chars): prioritizing On-Device Gemini Nano.`,
  };
}

function buildPrompts(
  task: InferenceTaskType,
  noteTitle: string,
  noteContent: string,
  customQuestion?: string
): { systemInstruction: string; userPrompt: string } {
  const systemInstruction =
    'You are SlateNote, a precise research and engineering assistant. Be concise, factual, well-structured in clean plain Markdown (headings or bullet points), and strictly grounded in the provided note.';

  switch (task) {
    case 'summarize':
      return {
        systemInstruction,
        userPrompt: `Summarize the following note in 3-5 crisp bullet points followed by a single-sentence key takeaway.\n\nTitle: ${noteTitle}\n\nNote:\n${noteContent}`,
      };
    case 'actions':
      return {
        systemInstruction,
        userPrompt: `Extract concrete action items, owners (if mentioned), and open decisions from this note as a concise checklist.\n\nTitle: ${noteTitle}\n\nNote:\n${noteContent}`,
      };
    case 'rewrite':
      return {
        systemInstruction,
        userPrompt: `Rewrite and polish the following rough field note into clear, executive-ready prose while preserving every technical detail.\n\nTitle: ${noteTitle}\n\nNote:\n${noteContent}`,
      };
    case 'ask':
      return {
        systemInstruction,
        userPrompt: `Answer the user's question using ONLY the note below. If the note does not contain the answer, say so clearly.\n\nQuestion: ${customQuestion?.trim() || 'What are the main points?'}\n\nTitle: ${noteTitle}\n\nNote:\n${noteContent}`,
      };
  }
}

export interface RunHybridInferenceParams {
  task: InferenceTaskType;
  noteTitle: string;
  noteContent: string;
  customQuestion?: string;
  selectedMode: HybridRoutingMode;
  remoteConfig: RemoteConfigValues;
  onChunk?: (partialText: string) => void;
}

export async function runHybridInference(
  params: RunHybridInferenceParams
): Promise<HybridExecutionResult> {
  const online = typeof navigator !== 'undefined' ? navigator.onLine : true;
  const charCount = params.noteContent.length;

  const { inferenceMode, reason } = resolveEffectiveInferenceMode(
    params.selectedMode,
    charCount,
    online,
    params.remoteConfig
  );

  const { systemInstruction, userPrompt } = buildPrompts(
    params.task,
    params.noteTitle,
    params.noteContent,
    params.customQuestion
  );

  const cloudModel = params.remoteConfig.cloud_fallback_model || 'gemini-2.5-flash';

  if (!ai) {
    throw new Error(
      'firebase-api-key-missing: Replace the example "your api key" placeholder by setting VITE_FIREBASE_API_KEY in .env.local or copying firebase-applet-config.example.json to firebase-applet-config.json locally.'
    );
  }

  const model = getGenerativeModel(ai, {
    mode: inferenceMode,
    inCloudParams: {
      model: cloudModel,
      systemInstruction,
    },
    onDeviceParams: {
      createOptions: {
        initialPrompts: [
          {
            role: 'system',
            content: [{ type: 'text', value: systemInstruction }],
          },
        ],
      },
    },
  });

  const startMs = performance.now();
  let accumulatedText = '';

  const streamResult = await model.generateContentStream(userPrompt);
  for await (const chunk of streamResult.stream) {
    const chunkText = chunk.text();
    if (chunkText) {
      accumulatedText += chunkText;
      params.onChunk?.(accumulatedText);
    }
  }

  const finalResponse = await streamResult.response;
  const latencyMs = Math.max(1, Math.round(performance.now() - startMs));
  const finalText = accumulatedText.trim() || finalResponse.text().trim();

  const actualSource: InferenceSource =
    finalResponse.inferenceSource ??
    (inferenceMode === InferenceMode.ONLY_ON_DEVICE
      ? InferenceSource.ON_DEVICE
      : InferenceSource.IN_CLOUD);

  const modelName =
    actualSource === InferenceSource.ON_DEVICE ? 'gemini-nano (on-device)' : cloudModel;

  return {
    text: finalText,
    actualSource,
    requestedMode: inferenceMode,
    modelName,
    latencyMs,
    charCount,
    offline: !online,
    routingReason: reason,
  };
}

export function formatHybridAiError(error: unknown): {
  title: string;
  message: string;
  hint: string;
} {
  const raw = error instanceof Error ? error.message : String(error);
  const lower = raw.toLowerCase();

  if (lower.includes('firebase-api-key-missing')) {
    return {
      title: 'Firebase Web API Key Required',
      message: raw,
      hint: 'No Firebase Web API key is set yet (example placeholder: "your api key"). Set VITE_FIREBASE_API_KEY in .env.local or copy firebase-applet-config.example.json to firebase-applet-config.json locally.',
    };
  }

  if (lower.includes('only_on_device') || lower.includes('on-device') || lower.includes('language model')) {
    return {
      title: 'On-Device Gemini Nano Unavailable',
      message: raw,
      hint: 'Switch inference mode to "Auto (Hybrid)" or "Prefer On-Device" to allow cloud fallback, or enable chrome://flags/#prompt-api-for-gemini-nano-multimodal-input in Chrome 139+.',
    };
  }

  if (lower.includes('api-not-enabled') || lower.includes('firebasevertexai') || lower.includes('generativelanguage') || lower.includes('403')) {
    return {
      title: 'Firebase AI Logic API / App Check Setup Required',
      message: raw,
      hint: 'Open Firebase Console > AI Logic and click "Get Started" for this project, and register the App Check debug token printed in DevTools Console under App Check > Manage debug tokens.',
    };
  }

  if (lower.includes('app-check') || lower.includes('appcheck') || lower.includes('attestation')) {
    return {
      title: 'App Check Token Rejected',
      message: raw,
      hint: 'Copy the App Check debug token from your browser DevTools console and register it in Firebase Console > App Check > Apps > Manage debug tokens.',
    };
  }

  return {
    title: 'Hybrid Inference Request Failed',
    message: raw,
    hint: 'Verify your network connection or try switching to Auto (Hybrid) mode.',
  };
}
