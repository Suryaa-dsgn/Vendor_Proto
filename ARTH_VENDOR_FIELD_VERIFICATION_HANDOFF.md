# Arth Vendor Portal: step-level field verification (handoff)

Prototype only. Everything below runs in the browser against a mock server with fictional data. **Nothing here is production authorisation, fraud prevention or server-side verification.** The "server" checks described are performed by `src/domain/*` running in the same browser tab as the UI; they show the rules a real backend must enforce, they do not enforce them.

Scope respected: vendor PWA only. No WhatsApp, no Ops dashboard, no Nucleus or WebPortal changes, no real customer data. Simulated dispatch and QC (Demo panel) are kept and extended.

---

## 1. What was implemented

| Area | Summary |
|---|---|
| Per-step verification config | Each `WorkStep` now carries `actor` (vendor / arth / system), `instructions`, `prerequisites`, optional `verification` (photo rules + location rules), `arthApprovalRequired` and the allowed `exceptionReasons`. Workflows are built per task type (`certified_copy`, `fee_payment`) in `src/domain/workflows.ts`; there is no single universal workflow. Arth and system steps have no vendor photo requirement. |
| Camera-only capture | Full-screen in-app viewfinder using `getUserMedia` (rear camera preferred, `audio: false`). No `<input type=file>`, no `capture` attribute, no gallery, no drag-drop. Large 76 px shutter, review, retake, multi-page capture, remove extra pages, stop all tracks on close / unmount / tab hidden. Clear screens for denied, no camera, unsupported browser, insecure page, camera in use and interrupted. |
| Location | Requested only after the photo is taken, with an explanation screen first. One-shot `getCurrentPosition` with `enableHighAccuracy: true`, `maximumAge: 0`; no `watchPosition`, no background tracking. Outcomes: matched, mismatch, poor accuracy, stale, unavailable, timeout, denied, not configured, not required, waived (by an approved Arth exception). Nothing defaults to success. |
| Simulation mode | Explicitly labelled (orange **SIMULATION: not real evidence** banner, "Simulated" tag on every thumbnail and record). Mode is fixed when the camera opens and stored on the record (`captureMode`). Only available when the Demo build flag is on; the mock server refuses simulated proof when simulation is switched off. |
| Vendor journey | Open job → current step hero → one primary button (e.g. *Take arrival photo*) → camera → photo → automatic location → review → **Submit proof** → toast + step recorded → next step. No typing of technical data. |
| Timeline | Step list shows upcoming, current, recorded, waiting for Arth, approved, new photo requested and *On hold: waiting for Arth's decision* (blocked). Completed steps expand to a *View proof* summary. A read-only **Proof history** disclosure lists every version per step plus the exception trail. |
| Exceptions | *Can't take the photo?* sheet with step-specific reasons (photos not allowed, office moved/different, camera not working, location not working) and a note. Arth (Demo panel) approves, approves an alternate office, or declines. Approval waives only the specific requirement; history is kept. |
| Issues and handover | Report-a-problem and handover now use the same in-app camera (handover photo is mandatory; issue photo optional). The old receipt file input is gone. Step-specific issues carry `stepId` (`/work/:id/issue/new?step=...`). |
| Deep links | `/work/:jobId/proof/:stepId` opens the camera for that step (used by *New photo requested* / *Proof approved* / *Exception decided* notifications). Old `/work/:id/evidence` links redirect to `/proof/add_proof`. |
| Language-ready strings | New capture copy goes through `t()` in `src/lib/strings.ts` (English dictionary; keys ready for Kannada once translated). |

## 2. Updated vendor journey

```
My work ─► Job page (hero = current step, one primary action)
             │
             ├─ Take arrival photo ──► [explain] ─► camera ─► review + location ─► Submit proof ─► recorded ─┐
             ├─ Take collection photo ─► same flow ──────────────────────────────────────────────────────────┤
             ├─ Add photos (Page 1..n, one shot each, retake/remove/add page) ─► Submit for Arth review ──────┤
             │      └─ waiting for Arth ─► (Arth asks for a new photo) ─► Retake page n ─► Send again ───────┤
             ├─ Hand over documents ─► pack ─► handover photo ─► Yes, report handover ─► waiting for Arth ────┤
             └─ Completed: read-only Proof history                                                            ┘
Side paths at any camera step: Directions · Photo tips · Can't take this photo? (exception) · Report a problem
```

Location result copy is plain language, e.g. *You are at Sub-Registrar Office, Riverside Extension* / *You seem to be about 2.3 km away* / *Your location is not accurate enough*. Coordinates are never shown; a collapsed *Details* row shows only accuracy and distance.

## 3. Changed and new files

New
- `src/domain/verification.ts`: haversine distance, effective verification (with waivers / alternate office), `evaluateLocation`, `validateCapture`, step phase, prerequisites, current field step.
- `src/domain/workflows.ts`: per-task-type step definitions and thresholds (tolerance 150 m, max accuracy 100 m, max photo-to-reading gap 120 s), exception labels.
- `src/capture/device.ts`: `openRearCamera`, `stopStream`, `grabFrame` (canvas → JPEG), `readFreshLocation`, typed `CameraError`.
- `src/capture/simulator.ts`: simulated photo and location results (Demo only).
- `src/lib/strings.ts`: `t()` dictionary, subject names, `locationMessage`.
- `src/features/proof/FieldCapture.tsx`: full-screen capture overlay (explain → camera → review), viewfinder lifecycle, location panel, revoked-job screen.
- `src/features/proof/StepProofPage.tsx`: route page for arrival / collection / document pages; exception sheet.
- `src/features/proof/ProofHistory.tsx`: proof summary and read-only history.
- `src/tests/fieldProof.test.ts` (21 domain tests), `src/tests/fieldProofUi.test.tsx` (13 interaction tests).

Modified
- `src/domain/types.ts`, `vendorService.ts` (new `submitStepProof`, `requestStepException`; `markStep` refuses steps that need proof; `submitEvidence` / `reportPhysicalHandover` / `raiseIssue` take a capture), `selectors.ts` (generic journey, CTA per step).
- `src/mock/fixtures.ts` (fictional office locations + directions), `ops.ts` (workflow build, `opsReviewStepEvidence`, `opsDecideStepException`, `setCaptureSimulation`), `scenarios.ts` (6 new scenes), `server.ts`, `store.ts` (storage key v2, now v3 after the communication feature, + redaction), `previews.ts` (`registerCameraBlob`).
- `src/features/jobs/JobDetailPage.tsx`, `MyWorkPage.tsx`, `handover/HandoverPage.tsx`, `issues/IssuePages.tsx`, `notifications/NotificationsPage.tsx`, `src/components/layout.tsx` (StageList detail + blocked state), `patterns.tsx`, `src/app/routes.tsx`, `src/demo/DemoPanel.tsx`.
- Tests: `helpers.ts`, `jobs.test.ts`, `ui.test.tsx` updated to the camera flow.
- `README.md`: walkthrough, scenarios, storage key, rules.

Removed
- `src/features/evidence/EvidencePage.tsx` (contained the gallery / file-picker path).

Design system: no new tokens or components; existing Button, Sheet, Badge, Notice, StageList and Phosphor icons are reused. Touch targets ≥ 48 px. The capture overlay sits at `z-[45]` (above nav, below sheets and the demo dock).

## 4. Evidence data structure

```ts
StepEvidence {
  id; jobId; assignmentId; stepId; vendorId;
  version;                       // 1..n per step, never overwritten
  captureMode: 'device' | 'simulation';
  photos: EvidenceFileMeta[];    // source 'camera' | 'simulated'; capturedAt, width, height
  photoCapturedAt?;              // client clock, from the shutter press
  location: {
    outcome;                     // matched | mismatch | poor_accuracy | stale | unavailable | timeout | denied | not_configured | not_required | waived
    reading?: { lat, lng, accuracyM, readAt };   // dropped before localStorage for device mode
    readingRedacted?: true;
    expected?: { id, label, lat, lng };          // fictional
    distanceM?; maxAccuracyM;
  };
  clientSubmissionId;            // idempotency key, reused on retry
  receivedAt;                    // mock server clock
  review: { status: 'not_required' | 'pending' | 'approved' | 'changes_requested', remarks?, reviewer?, reviewedAt? };
  exceptionId?;                  // approved exception that waived something
  supersedes?;                   // id of the previous version for the same step
}

StepException {
  id; ref; stepId; code; note;
  status: 'requested' | 'approved' | 'declined';
  waives: ('photo' | 'location')[];
  alternateLocation?;            // set when Arth approves a different office
  requestedAt; decidedAt?; decidedBy?;
  history: { at, by: 'vendor' | 'arth', text }[];
}
```

Document pages keep the existing `EvidenceSubmission` versions (for QC) and link to the matching `StepEvidence` through `evidenceId`. Pages carried into a rework version are marked `~kept` so they are distinguishable from new captures.

## 5. State transition rules

- A field step with `verification` cannot be completed by `markStep`; it returns `proof_required`.
- `submitStepProof` / `submitEvidence` / `reportPhysicalHandover` accept proof only if: the job belongs to the vendor and is not cancelled/reassigned; the job is in the right status; prerequisites are done; no proof for the step is pending Arth review; photo count is within min..max; every photo is a live capture (`camera` in device mode, `simulated` in simulation mode; gallery, sample and device-file sources are refused); simulation is enabled if `captureMode` is simulation; and the **recomputed** location verdict is accepted (matched, not configured, not required, or waived by an approved exception).
- The location verdict is recomputed from the raw reading on submit; the client's verdict is not trusted. Order of checks: failure → stale (photo-to-reading gap) → not configured → poor accuracy → distance vs tolerance.
- A step is **recorded** only when the submit command succeeds. Until then the UI says *Not sent yet*. Network failures leave the capture on screen with Retry; the same `clientSubmissionId` is reused, so a retry cannot create a duplicate version.
- Steps with `arthApprovalRequired` (document pages, fee receipt) are **approved** only by an Arth QC event (`opsReviewEvidence` / `opsReviewStepEvidence`). A rejection appends a new review state and keeps all earlier versions.
- An open exception puts the step *On hold*; it waives nothing until Arth approves it. A declined exception returns the step to normal capture. Vendors cannot decide their own exceptions.
- Cancel / reassign while the camera is open: the overlay switches to *This job is no longer active*, discards unsent photos, and the server refuses any late submit.

## 6. Simulated vs actual device capabilities

| Capability | Real device path (simulation off, or production build) | Simulation (Demo only) |
|---|---|---|
| Camera | `getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })`, frame grabbed to JPEG in a canvas | Generated "SAMPLE" placeholder image, labelled Simulated |
| Location | One `getCurrentPosition` per capture (and on *Check location again*) | Fixed offsets from the expected office: at office (~34 m, ±12 m), 2.3 km away, ±420 m accuracy, denied, unavailable, timeout |
| Expected office | Fictional coordinates in open ocean near 0°, 0° | Same |
| Result on a real phone | Always *not at the office* (because the office is fictional). This is expected and proves mismatch is not bypassed. | Whatever the Demo panel sets |
| Storage | Photos: in-memory object URLs only, revoked on retake / close. Raw device coordinates are removed before `localStorage`. | Fictional coordinates may be kept in `localStorage` |
| Network | Nothing is uploaded. No images or locations are sent to any external service. | Same |

The production build (`npm run build`) contains no Demo panel or simulation controls (checked by grepping the bundle); it always uses the real device path. `npm run build:review` includes them.

## 7. Test results (3 Dec 2026)

| Check | Result |
|---|---|
| `npm run typecheck` | pass |
| `npm run lint` | pass |
| `npm run test` | **94 passed**, 6 files (was 60 before this work; 121 in 8 files after the communication feature, see `ARTH_VENDOR_COMMUNICATION_HANDOFF.md`) |
| `npm run build` / `npm run build:review` | pass (existing chunk-size warning only) |
| Browser at 360 × 780 (built-in Chromium pane, simulation) | Job page, camera, review and submit: no horizontal overflow, no console errors |
| Real Android Chrome | **Pending: no device available** |
| Real iOS Safari | **Pending: no device available** |

Brief checklist coverage (automated): no gallery / file-picker path; no advancement without evidence (`markStep` → `proof_required`); mismatch, poor accuracy, stale, denied, timeout never succeed; retake replaces the unsent photo; idempotent retry creates one version; QC rejection preserves history; revoked jobs cannot receive proof (domain + live overlay); camera tracks stop on close (mocked `getUserMedia`); read-only completed job; offer, assignment and existing journeys still pass. Mobile overflow was checked in the browser, not in jsdom.

## 8. Browser and device limitations

- Camera and geolocation need a secure context (HTTPS or localhost). On plain HTTP the app shows *Camera needs a secure page*.
- iOS Safari: `getUserMedia` needs a user gesture and works in Safari and installed PWAs from iOS 14.3+; permission prompts may reappear per session. `video` must be `playsinline` + muted (done). Untested on device.
- Android Chrome: some devices ignore `facingMode` and open the front camera; the fallback retries without constraints. Untested on device.
- Desktop browsers without a camera show *No camera found*.
- Browser geolocation accuracy varies widely indoors (Wi-Fi / cell based); 100 m accuracy may be hard to reach inside large government buildings. Thresholds need field calibration.
- Photo timestamps and location readings come from the device clock and the browser API. **Both can be spoofed** (mock-location apps, emulators, devtools sensor overrides, virtual cameras, modified clients). Browser camera capture is **not tamper-proof**.
- No blur detection; quality is a manual check (*Check that text is sharp and readable. If not, tap Retake.*).
- Backgrounding the tab stops the camera (by design); the vendor must reopen it.

## 9. Production backend dependencies

- Authenticated vendor session and server-side vendor scoping on every read and write (job, step, file).
- Server-authoritative workflow and step state machine, including prerequisites, approval gates and exception decisions.
- Upload endpoint for photos (private object storage, signed short-lived URLs, size/type checks, virus scan) with idempotency keys.
- Server-side location evaluation against Arth's own office registry (real coordinates, per-office tolerance), using the raw reading and the server receipt time.
- Immutable, append-only evidence and exception records with audit trail; Ops QC tooling to review, request changes and decide exceptions.
- Notification service for the deep links.
- Retention, deletion and access policy for photos and location data (personal data; DPDP Act obligations).

## 10. Remaining engineering and security requirements

1. Real device testing on Android Chrome and iOS Safari (camera selection, permission recovery, accuracy indoors, low-end devices).
2. Replace simulated QC and exception decisions with the real Ops flow; vendor must never be a reviewer.
3. Treat every client value (photo timestamp, coordinates, accuracy, capture mode) as untrusted. Consider additional signals (server receipt time window, device attestation such as Play Integrity / App Attest if a native wrapper is used, EXIF stripping and re-encoding, perceptual-hash duplicate detection).
4. Do not store raw coordinates or photos in browser storage; keep them only in memory until upload. Encrypt in transit; restrict who can see coordinates.
5. Calibrate tolerance, accuracy and reading-age thresholds per office with field data; add an Ops override with a reason.
6. Consent and privacy notice for camera and location use; data retention limits.
7. Optional: blur / glare detection, document edge detection, offline capture queue with secure storage.
8. Human translation of the new strings before enabling Kannada.
9. Screen-reader pass on a real device for the capture overlay.

Not done in this iteration: a Demo option to pin the fictional office to the tester's current location (so real-device capture can show *matched*); blur detection.
