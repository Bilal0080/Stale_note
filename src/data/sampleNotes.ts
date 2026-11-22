import type { Note } from '../types';

export const SAMPLE_NOTES: Note[] = [
  {
    id: 'sample_field_brief',
    ownerId: 'local',
    title: 'Field Battery Lab Check — Bench 04',
    folder: 'Research',
    content: `Quick bench observation from 14:20 test cycle on Cell Pack B4.

Ambient temperature stabilized at 23.4 C. Open-circuit voltage rested at 3.84V before load engagement. Under a 2.5A constant-current discharge pulse for 12 minutes, cell terminal voltage dipped to 3.41V with zero thermal runaway on thermistor T2 (peak 31.2 C).

Need Maya to verify calibration drift on shunt resistor R12 before Friday's endurance run. Also move the spare LiFePO4 fixture to Locker 3 and log serial numbers in the hardware inventory sheet.`,
    summary: '',
    actionItems: '',
    lastInferenceSource: 'none',
    lastInferenceMode: 'none',
    createdAtMs: Date.now() - 3600_000 * 5,
    updatedAtMs: Date.now() - 3600_000 * 2,
  },
  {
    id: 'sample_privacy_scratchpad',
    ownerId: 'local',
    title: 'Private 1:1 Career Check-In Notes',
    folder: 'Personal',
    content: `Notes from confidential 1:1 check-in:

- Discussed shifting Q1 focus from legacy billing migrations toward offline-capable mobile sync.
- Requested feedback on architecture RFC clarity; agreed to keep design docs under two pages with explicit failure-mode tables.
- Follow-up: send proposed Q1 milestone dates by Wednesday noon and schedule peer review with Priya.`,
    summary: '',
    actionItems: '',
    lastInferenceSource: 'none',
    lastInferenceMode: 'none',
    createdAtMs: Date.now() - 3600_000 * 24,
    updatedAtMs: Date.now() - 3600_000 * 12,
  },
  {
    id: 'sample_long_architecture_rfc',
    ownerId: 'local',
    title: 'RFC-042: Multi-Region Offline Sync & Hybrid Edge Inference',
    folder: 'Technical',
    content: `1. Context & Problem Statement
Field engineers working inside subterranean transit tunnels, remote renewable substations, and maritime vessels frequently lose cellular connectivity for 4 to 18 hours at a time. Historically, our web and Android client applications buffered raw inspection logs locally in IndexedDB and SQLite, deferring all summarization, defect classification, and structured action extraction until connectivity returned. That batch-only cloud model created two severe operational bottlenecks: first, technicians left sites without immediate synthesis of safety anomalies; second, uploading megabytes of unredacted inspection transcripts over metered satellite links inflated egress costs and violated strict regional data residency rules.

2. Proposed Hybrid Execution Architecture
To eliminate connectivity bottlenecks without sacrificing deep synthesis for multi-page engineering reports, SlateNote adopts a two-tier hybrid inference router governed by Firebase AI Logic and Firebase Remote Config:

Tier A — Local On-Device Execution (Gemini Nano)
Short field notes, sensitive personnel transcripts, and offline captures below the Remote Config character ceiling (default: 2,500 characters) are routed through InferenceMode.PREFER_ON_DEVICE. On supported Chrome desktop clients (v139+ with Prompt API enabled) and Android AICore devices, Gemini Nano executes directly inside the device sandbox with zero network roundtrips, zero token billing, and complete physical data isolation. When a client loses connectivity mid-session, the router automatically locks to InferenceMode.ONLY_ON_DEVICE so technicians retain uninterrupted summarization and checklist extraction underground.

Tier B — Cloud-Hosted Gemini Fallback & Long-Document Handoff
Long architectural documents, multi-day shift handoff logs, and devices lacking local NPU acceleration or browser Prompt API support seamlessly fall back to cloud-hosted Gemini 2.5 Flash via GoogleAIBackend. Because Remote Config exposes the threshold parameter (on_device_max_chars) and fallback model identifier dynamically, operations leads can tune the exact cutover boundary in real time based on model context-window updates or telemetry latency percentiles without shipping a new client build.

3. Security, Attestation & Telemetry Invariants
Every cloud fallback call is attested by Firebase App Check (ReCaptchaEnterpriseProvider in production, debug tokens in local verification) to block unauthorized endpoint scraping. User documents and per-run execution telemetry (requestedMode, actualSource, charCount, latencyMs, offline status) are persisted in Cloud Firestore under strict owner-scoped security rules enforcing email verification, immutable ownerId ownership, bounded string sizes, and server-verified timestamps.

4. Rollout Milestones & Verification Criteria
- Phase 1: Enable Chrome Prompt API detection and live inferenceSource provenance tracking in the editor UI.
- Phase 2: Validate offline continuity by switching browser DevTools Network to Offline and confirming ONLY_ON_DEVICE succeeds on local Gemini Nano.
- Phase 3: Benchmark median latency and on-device offload percentage across 500 field sessions using the Routing Logs telemetry table.`,
    summary: '',
    actionItems: '',
    lastInferenceSource: 'none',
    lastInferenceMode: 'none',
    createdAtMs: Date.now() - 3600_000 * 48,
    updatedAtMs: Date.now() - 3600_000 * 1,
  },
];
