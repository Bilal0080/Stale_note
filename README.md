# SlateNote — Hybrid On-Device & Cloud AI Notebook

Built for **#BuildHybridAI**, SlateNote is a local-first research and field notebook powered by the **Firebase AI Logic Hybrid Inference SDK** (`firebase/ai`). It executes private summaries, action item extraction, and rewrites locally on **Gemini Nano** in Chrome when available, and automatically hands long documents or unsupported environments off to **Gemini in the cloud** (`GoogleAIBackend`).

## Firebase Architecture

- **Firebase AI Logic (`firebase/ai`)**: Calls `getAI(app, { backend: new GoogleAIBackend() })` and `getGenerativeModel(ai, { mode, inCloudParams, onDeviceParams })` using `InferenceMode.PREFER_ON_DEVICE`, `InferenceMode.ONLY_ON_DEVICE`, `InferenceMode.PREFER_IN_CLOUD`, and `InferenceMode.ONLY_IN_CLOUD`, inspecting `response.inferenceSource` (`on_device` vs `in_cloud`) after every generation.
- **Firebase App Check (`firebase/app-check`)**: Protects Firebase AI Logic endpoints using `ReCaptchaEnterpriseProvider` in production or `FIREBASE_APPCHECK_DEBUG_TOKEN` during local/hackathon testing.
- **Firebase Remote Config (`firebase/remote-config`)**: Dynamically tunes `on_device_max_chars` (default `2500`), `default_inference_mode`, `cloud_fallback_model` (`gemini-2.5-flash`), and `enable_auto_routing` without redeploying.
- **Firebase Authentication (`firebase/auth`)**: Google Sign-In via `signInWithPopup`.
- **Cloud Firestore (`firebase/firestore`)**: Persists user notes (`/notes/{noteId}`), private profiles (`/users/{userId}`), and hybrid execution telemetry (`/inferenceLogs/{logId}`) protected by hardened security rules (`firestore.rules`).

## Local Setup & Judging Verification

1. **Install & Configure**
   ```bash
   npm install
   cp firebase-applet-config.example.json firebase-applet-config.json
   ```
   Fill in your Firebase project settings in `firebase-applet-config.json` (gitignored) or set `VITE_FIREBASE_API_KEY` in `.env.local`, then start the dev server:
   ```bash
   npm run dev
   ```
2. **Enable Firebase AI Logic in Firebase Console**
   - Open your Firebase project (`gen-lang-client-0852214747`) in the Firebase Console.
   - Navigate to **AI Logic** and click **Get Started** to enable the Gemini Developer API backend.
3. **App Check Debug Token**
   - When running locally without a reCAPTCHA Enterprise site key, SlateNote enables `self.FIREBASE_APPCHECK_DEBUG_TOKEN = true`.
   - Open browser DevTools Console, copy the printed `AppCheck debug token`, and register it under **Firebase Console > App Check > Apps > Manage debug tokens**.
4. **Enable Chrome On-Device Gemini Nano (Optional for local execution)**
   - Use Chrome 139+ desktop.
   - Enable `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input`.
   - Restart Chrome; SlateNote detects `LanguageModel.availability()` live and executes short notes locally when Nano is ready.

## License

Apache License 2.0 — see [LICENSE](./LICENSE).
