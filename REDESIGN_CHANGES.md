# Structural UX redesign: before / after (28 Nov 2026)

Source brief: `ARTH_VENDOR_UI_REDESIGN_AUDIT_AND_CLAUDE_BRIEF_2026-11-28.md`. The domain model, mock server, simulated Ops, scenarios and every vendor command are unchanged. What changed is page hierarchy, component anatomy, state-specific composition and responsive layout. Colours remain the provisional tokens (see BRAND_REVIEW_NEEDED.md). Screenshots: `screenshots/` (after) and `screenshots/before/`.

## Component map and the inconsistencies the audit found

| Area | Before | Problem |
|---|---|---|
| My Work | Dark "Action needed" banner + the same job again as a card under "Needs attention"; groups for In progress / Waiting / Finished, all the same `JobCard` | Duplicate CTA; "2 jobs to work on" while other unfinished jobs were listed; finished work as loud as live work |
| Job Detail | One layout for every state: next-action box + 6 always-open bordered cards (steps, office, documents, photos, payment, updates, help) | Rework reason buried; checklist appeared to restart after QC rejection (the domain clears `add_proof`/`send_review`); waiting and completed jobs kept the full active-work page |
| Offers | Open, Waiting and Past all used `OfferCard`; confirmed offers repeated as full cards | Navigation ambiguity with My Work |
| Everywhere | `Card` around every section, inline "Sample" tags on values, 13px metadata | Monotone, crowded, hard to scan |

## What changed

**Foundations** (`src/components/layout.tsx`)
- New blocks, each with one job: `Hero` (tone by behaviour: action / rework / waiting / success / neutral), `Row`/`RowList` (compact divided rows), `Disclosure`/`DisclosureGroup` (progressive disclosure), `Segmented` (Active / History as links), `StageList` (compact progress), `Facts` (key-number grid).
- Body text 16px, metadata 14px. Fewer borders and shadows; surfaces separate content instead of boxes.
- Removed every per-value "Sample" tag and "(Sample)" suffix in fixture data. The single **Demo** chip in the app chrome is the fictional-data indicator.

**My Work** (`features/jobs/MyWorkPage.tsx`)
- Summary line counts both: "2 jobs need you · 1 waiting for Arth".
- One priority **hero** (most urgent job) that answers what happened, what to do and where to go, with one CTA. For rework it shows the flagged page thumbnail and the exact reason.
- The hero job is not repeated below. Other actionable jobs are compact **Also to do** rows, action first.
- **Waiting for Arth** is a separate, subdued section with no CTA ("Arth is checking your photos · sent 9:05 AM").
- Finished/cancelled jobs moved to **History** (`/work?view=history`) as quiet rows.
- Desktop: when the hero job is open in the detail pane, the list shows it as a compact selected row, so there is only one hero on screen.

**Job Detail** (`features/jobs/JobDetailPage.tsx`)
- Fixed context header (service, reference, area). Then a **state-specific hero**:
  - confirmed: *Start work when you're ready* + Start work
  - in progress: *Step N of M: Visit the office / Collect the document* with just the office or "ask for" info needed, + the step button
  - rework: *Retake page 2*, reason, reviewer and time, page thumbnails marked *Kept* / *Retake*, "Your earlier steps stay done"
  - waiting for review: *Submitted to Arth*, sent time, version, photo count, what happens next, **no CTA**
  - handover: action hero; reported: calm waiting hero
  - completed: *Work completed*, **read-only record** (closed time, approved version, handover receipt, payout); no editing, upload or problem-report controls
- **Your progress**: a derived journey (`domain/selectors.ts → journey()`) that never restarts after QC rejection: a *Fix photos* stage is inserted and earlier work stays done. Collapsed to "N of M steps done" + current + next.
- Everything else moved into one **disclosure group**: Office details (open by default only when going to the office), What to collect and references, Photos sent (versions), Payment and approved costs, Activity (newest first), Help and problems (incl. "I can't continue"). Nothing was removed.

**Photo retake** (`features/evidence/EvidencePage.tsx`)
- Rework is now page slots: the previous version is pre-filled, unflagged pages show *Kept from version N*, the flagged page has **Retake page 2 / From gallery / sample**, with Undo and Replace. Sending is blocked with a specific message until flagged pages are replaced. Flagged pages are parsed from the review reason (`flaggedPages()`); a reason naming no page means every page.

**Offers** (`features/offers/*`)
- **Open** view: *Available now* cards (service → office → "You earn ₹" → time left to answer, "Closes soon" under 30 min → one View offer CTA), then *Waiting for confirmation* as read-only quiet rows.
- **History** view: quiet record rows. A confirmed offer's row goes straight to the job (*Go to job*), not to a second offer card.
- Offer detail: time-to-answer strip, facts grid (payout, finish by, time needed), office, scope, sticky I'm available / Not available bar. Answered or closed offers lead with the **outcome** (interest recorded with a 3-step "what happens next", Job confirmed → Go to job, assigned to another vendor, expired, cancelled, declined) and keep the offer details in a disclosure.

## Verification
- `npm run check`: typecheck, lint, 60 tests, production build. `npm run build:review` also builds.
- New tests: no duplicate hero, waiting section has no buttons, finished only in History, confirmation moves the job into My Work, AV-2035 targeted retake with steps kept, AV-2032 has no work actions, AV-2029 is read-only, rework slot flow (wrong file type, kept page resent), upload retry after offline (one version), denied notification permission, loss to another vendor, offer history routes to the job.
- Automated scan of 16 routes at 320, 360, 390, 430, 768, 1024 and 1440 px: no horizontal overflow; all links and buttons are at least 44px tall, except checkbox inputs, which sit inside larger tappable labels.

## Not done / open
- Handover, issue and notification pages got the type and token changes, but not their own structural rework (the brief put My Work, Job Detail and Offers first).
- Brand colours, type and logo are still provisional.
- The "3 seconds to understand the next action" criterion needs testing with real vendors.
