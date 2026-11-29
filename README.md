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
   Replace `"your api key"` and `"your project id"` in `firebase-applet-config.json` (gitignored) or set `VITE_FIREBASE_API_KEY` in `.env.local`, then start the dev server:
   ```bash
   npm run dev
   ```
2. **Enable Firebase AI Logic in Firebase Console**
   - Open your Firebase project in the Firebase Console.
   - Navigate to **AI Logic** and click **Get Started** to enable the Gemini Developer API backend.
3. **App Check Debug Token**
   - When running locally without a reCAPTCHA Enterprise site key, SlateNote enables `self.FIREBASE_APPCHECK_DEBUG_TOKEN = true`.
   - Open browser DevTools Console, copy the printed `AppCheck debug token`, and register it under **Firebase Console > App Check > Apps > Manage debug tokens**.
4. **Enable Chrome On-Device Gemini Nano (Optional for local execution)**
   - Use Chrome 139+ desktop.
   - Enable `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input`.
   - Restart Chrome; SlateNote detects `LanguageModel.availability()` live and executes short notes locally when Nano is ready.

## Deploy to Vercel

SlateNote is a Vite + React + TypeScript single-page application (use **Vercel**, not Streamlit, which is Python-only). A `vercel.json` configuration is included at the project root.

1. Push this repository to GitHub/GitLab and import it in **Vercel** (Framework Preset: `Vite`, Build Command: `npm run build`, Output Directory: `dist`).
2. Add your Firebase environment variables in **Vercel > Project Settings > Environment Variables**:
   - `VITE_FIREBASE_API_KEY`
   - `VITE_FIREBASE_PROJECT_ID`
   - `VITE_FIREBASE_APP_ID`
   - `VITE_FIREBASE_AUTH_DOMAIN`
   - `VITE_FIREBASE_FIRESTORE_DATABASE_ID`
   - `VITE_FIREBASE_STORAGE_BUCKET`
   - `VITE_FIREBASE_MESSAGING_SENDER_ID`
   - Optional: `VITE_RECAPTCHA_SITE_KEY` or `VITE_APPCHECK_DEBUG_TOKEN`
3. In **Firebase Console > Authentication > Settings > Authorized domains**, add your deployed `*.vercel.app` domain so Google Sign-In works in production.

## License

Apache License 2.0 — see [LICENSE](./LICENSE).
