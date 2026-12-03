# Arth Vendor Portal (prototype)

A mobile-first, responsive **vendor-only** web app / PWA prototype. It simulates how a field vendor would receive offers, get confirmed for a job, do the office work, send document photos for Arth review, fix requested changes, and hand over the physical originals, entirely inside the app.

> **Redesigned 28 Nov 2026** from `ARTH_VENDOR_UI_REDESIGN_AUDIT_AND_CLAUDE_BRIEF_2026-11-28.md`: see [REDESIGN_CHANGES.md](REDESIGN_CHANGES.md).

> **Prototype only.** Fictional data, no real authentication, no network calls, no uploads, no payments, no Nucleus or WebPortal connection, no WhatsApp/SMS. Built from the handoff pack in `../arth_vendor_prototype/` (files `00` to `05`). Brand tokens are provisional: see [BRAND_REVIEW_NEEDED.md](BRAND_REVIEW_NEEDED.md).

## Run it

Requires Node 18+ (tested with Node 22).

```powershell
npm install
npm run dev            # http://localhost:5180  (prototype controls included)
```

| Script | What it does |
|---|---|
| `npm run dev` | Dev server. The **Demo** chip opens the prototype controls. |
| `npm run test` | Vitest: domain invariants, mock server, UI interaction tests (jsdom). |
| `npm run typecheck` / `npm run lint` | TypeScript (strict) and ESLint. |
| `npm run build` | Production build. **Prototype controls are excluded.** |
| `npm run build:review` | Build that includes the controls (`/demo`), for product reviews. Serve with `npm run preview`. |
| `npm run check` | typecheck + lint + test + build. |
| `npm run screenshots -- http://localhost:5180` | With `npm run dev` running: writes the responsive screenshot set to `screenshots/` (320, 360, 390, 430, 768, 1280, 1440 px, plus a 200% zoom shot; the pre-redesign set is kept in `screenshots/before/`) and regenerates the PWA PNG icons. Uses your installed Edge or Chrome via `playwright-core`; nothing is downloaded. |

## Demo walkthrough (about 3 minutes)

1. Open `/work`. "Full demo" opens on **one** priority task (AV-2035, *Retake page 2*), then compact **Also to do** rows, a quiet **Waiting for Arth** section, and finished work behind the **History** switch.
2. **Offers → AV-2041 → I'm available.** The screen says *Response received. Waiting for confirmation.* and explains what happens next. No job exists yet.
3. **Demo → Dispatch rounds → Close round and pick winner.** The offer shows *Job confirmed* with **Go to job**, and the job becomes the next task in My work.
4. Open the job → **Start work** → **Take arrival photo** (full-screen camera, then location is read automatically) → **Submit proof** → **Take collection photo** → **Add photos** (one shot per page) → **Submit for Arth review**. The job now shows a calm *Submitted to Arth* state with no buttons. In the demo the camera and location are **simulated** (orange SIMULATION banner); see *Field proof* below.
5. **Demo → Request changes.** The job shows *Retake page 2* with the reason, the flagged page and *Kept* on the others; earlier steps stay done. **Retake page 2** opens the camera for page 2 only, then **Send again**.
6. **Demo → Approve photos.** Then **Hand over documents** → pack → *Courier collected* → **Report handover** (takes a handover photo). The status reads *Waiting for Arth to confirm*.
7. **Demo → Confirm received by Arth → Close job.** Only now does the job show *Work completed*, as a read-only record, and it moves to History.

Other scenarios (Demo → Scenario): fresh offer and empty work, two vendors interested (switch persona to see "Assigned to another vendor"), expiring and withdrawn offers (with a very long office name), job just confirmed, QC rework, blocker plus extra-fee approval, handover, no network, cancellation/reassignment, and the field-proof scenes 10 to 15 (arrival/collection/3 pages, wrong place then retry, location permission blocked, photos not allowed at the counter, QC loop to handover, completed job with proof history), and **16. Messages with Arth**.

### Messages and Call Arth

Each job has an in-app conversation with Arth Operations (`/work/:id/messages`), opened from the job's **Help** button, its *Help and problems* section, notifications, or Account → Help. Arth replies are simulated in demo builds (Demo → **Messages**). **Call Arth** is a plain `tel:` link to the number in `VITE_ARTH_SUPPORT_PHONE`; none is configured in this repo, so it shows *Calling is not set up · Prototype only*. Messages and calls never approve proof, fees or steps. Details: `ARTH_VENDOR_COMMUNICATION_HANDOFF.md`.

### Field proof (camera + location)

Every vendor field step (arrival, collection, document pages, handover) is proved with a photo taken **in the app's own camera view** plus a fresh location reading. There is no gallery, file picker or drag-drop. The rules per step live in `src/domain/workflows.ts`; checks in `src/domain/verification.ts`; camera/location access in `src/capture/`. Demo → **Field proof capture (simulation)** switches between simulated and real device capture and sets the simulated location result (at the office, 2 km away, poor accuracy, permission denied, GPS off, timeout) and camera result. Offices use **fictional coordinates in open ocean**, so with simulation off a real phone always shows "not at the office": that is expected. Full details: `ARTH_VENDOR_FIELD_VERIFICATION_HANDOFF.md`.

The Demo panel also has: an **Advance clock** control (the mock server clock is authoritative for expiry), **network online / flaky / offline** (flaky applies a request but loses the acknowledgement, to exercise idempotent retry), server delay, persona switch, issue replies, fee approval, and a synthetic event log.

## What is where

```
src/
  app/            routes, responsive shell (sidebar ≥1024px, top bar + bottom nav below), store context, env
  design/         provisional CSS tokens (tokens.css)
  components/     shadcn-style primitives (button, sheet, inputs), layout.tsx (Hero, Row/RowList, Disclosure, Segmented, StageList, Facts), patterns (notices, thumbnails), useCommand
  domain/         typed entities, state transitions, vendor commands, vendor-scoped selectors, evidence validation, expiry sweep
  mock/           fictional fixtures, deterministic scenarios, async mock server adapter, store, in-memory photo previews,
                  ops.ts (simulated Ops/system authority: DEMO ONLY)
  capture/        getUserMedia rear camera, frame grab, one-shot geolocation, labelled simulator
  features/       offers, jobs, proof (camera capture, proof history), issues, handover, notifications, account, auth (welcome)
  demo/           prototype controls panel and drawer (NOT vendor UI)
  tests/          unit + interaction tests
public/           manifest, service worker (static shell only), icons (temporary monogram)
scripts/          screenshots.mjs
```

**Fake data lives in** `src/mock/fixtures.ts` (vendors, offices, task packets, review reasons) and `src/mock/scenarios.ts` (scenes built by replaying real domain commands). Demo state is kept in `localStorage` under `arth-vendor-prototype:demo-state:v3` (older keys are removed on load); **Reset sample data** in the Demo panel restores it. Photo previews are in-memory object URLs that are revoked on retake, remove or close and never persisted or uploaded. Real-device location readings are stripped before anything is written to `localStorage` (only the outcome and distance are kept).

## Rules the prototype enforces (and tests)

- **Vendor sees only their own offers and confirmed jobs.** Every selector and command takes the session vendor id. An unrelated job or offer id shows "not found" (E13). The vendor store never holds a customer, parent order, sibling item, margin or other vendor's identity.
- **Interest ≠ assignment.** "I'm available" records interest. A job exists only after the simulated Ops closes the round.
- **Single winner.** `closeRoundAndSelect` picks exactly one interested, eligible, under-capacity vendor by a deterministic rule (lowest active load, then highest trust score, then stable id; never response timing) and rejects a second close of the same round.
- **Expired/withdrawn offers cannot be accepted.** Server-clock checks happen on every response, not only via the UI countdown.
- **Idempotency.** Each vendor intent carries a request key that is reused across retries. Replays change nothing (no duplicate response, version, event or notification).
- **No step advances without its proof.** Field steps cannot be marked done by a button; the (mock) server re-checks photo count, live-capture source and the location verdict. Mismatch, poor accuracy, stale, denied and unavailable readings are refused, never silently passed. Exceptions (e.g. photos not allowed) only waive a requirement after the simulated Arth approves them.
- **Evidence never self-approves.** Submissions are versioned. Only `mock/ops.ts` (which rejects a vendor actor) can approve or reject, and a rejection needs a reason.
- **Handover claim ≠ Arth receipt ≠ completion.** These are three separate states, each with its own wording.
- **Revocation.** Cancel, reassign or "I can't continue" removes the instruction packet and blocks further vendor actions. Reassign opens a new round that excludes the previous vendor.
- **Extra fees** are requested in-app and shown as *Needs Arth approval* until the simulated Ops decides, kept separate from the payout.
- **No WhatsApp or SMS** links or copy anywhere. The only `tel:` link is Call Arth, and only when an approved support number is configured. Rendered vendor pages are scanned for this in tests.
- **Messages are not approvals.** Sending or receiving a message never changes job, step, proof, QC or fee state; fee talk is pointed to the structured extra-fee request.

ESLint blocks vendor `features/`, `components/` and `domain/` from importing `mock/ops` or `demo/`.

## Mapping to Nucleus concepts (and what does NOT exist there)

The audits in the handoff describe Nucleus as having sequential one-vendor offers, `Service Vendor` eligibility, `dispatch.list_offers` / `dispatch.respond`, a generic Process Engine and a WebPortal `/vendor/offers` page. This prototype's model is a **design proposal**, not those APIs.

| Prototype entity | Closest Nucleus concept | Status |
|---|---|---|
| `Vendor` | `Service Vendor` (+ User) | Exists. Trust score, capacity and areas here are invented. |
| `DispatchRound` + per-recipient `VendorOffer` | `Arth Order Items.vendor` + `vendor_assignment_status`; `dispatch.list_offers` / `respond` | **Not implemented.** Nucleus has one vendor field per item. Multi-recipient rounds, expiry, an atomic single winner, versioned offers and idempotency keys do not exist. |
| `TaskTemplate` / `SafeInstructionPacket` | Order item + Process Instance data | **Not implemented** as a curated, vendor-safe packet. Audit flags `list_orders(include_items=1)` sibling disclosure: P0. |
| `VendorJob` (status machine 5B) | Process Instance (PI) stages | **Not mapped.** PI `assigned_to` is not linked from the vendor; mutation wrappers lack clear row-level vendor checks. |
| `EvidenceSubmission` + `EvidenceReview` | PI document uploads | **Not implemented**: versioned vendor evidence, mandatory Ops QC, file access revocation. |
| `Issue` (+ fee approval) | none | **Not implemented.** Expenses are resolved from the current vendor (audit risk). |
| `Handover` (5D) | none | **Not implemented**: physical chain of custody, Arth receipt. |
| `AppNotification` | none verified | **Not implemented** in-app vendor feed. Web Push is optional. |
| Ops controls (`mock/ops.ts`) | Ops / Frappe desk | Simulation only. **Not an Ops UI design.** |

Before engineering: backend-enforced vendor scoping on every read, upload, download and transition; a transactional single-winner assignment with deadline validation; vendor never a reviewer; an immutable offer snapshot and payee attribution; a release gate before dispatch and a QC gate before customer delivery; private file handling and retention. See `04_PROTOTYPE_ARCHITECTURE_AND_DATA.md` §7. **Do not connect this prototype to Nucleus endpoints.**

## Known limits / not done

- Brand tokens and logo are provisional (Figma not accessible).
- Kannada is listed but disabled: it needs human translation.
- Sign-in is a mock. There is no OTP, session security or KYC.
- No payout ledger (deferred per spec). Each job shows only an "Agreed payout (sample)".
- The service worker caches only the static app shell and is registered in production builds only. Offline submissions are not queued: the UI shows a clear error and an explicit retry.
- Phone notifications: the Account page can request browser permission, but no push is ever sent. The in-app feed is the source of truth.
- Screen-reader behaviour was checked via semantics and tests (labels, roles, focus return), not with a real screen reader.
- Interaction tests run in jsdom. Responsive checks were done with screenshots and an overflow scan in a real browser.
