# Arth Vendor Portal: integrated vendor communication (handoff)

Prototype only, fictional data, mock server in the browser. The camera, geolocation, dispatch and QC workflows are unchanged. Nothing here is a production messaging backend, and **opening the phone dialer is never treated as evidence that a call was connected or completed**.

Scope respected: vendor PWA only. No WhatsApp, SMS, VoIP, WebRTC or in-app call screens; no microphone permission; no Ops dashboard; no Nucleus or WebPortal changes.

---

## 1. What was implemented

| Area | Summary |
|---|---|
| Job messaging | Each job has one conversation between the assigned vendor and **Arth Operations** (`/work/:jobId/messages`). History with timestamps, unread indicators, delivery states (*Sending…*, *Sent*, *Seen by Arth*, *Not sent. Try again*), seven quick replies for common field situations, and text only (photos stay in the proof steps). |
| Notifications | A new kind, `arth_message` (*New message from Arth*), links straight to the conversation. Opening the conversation marks the messages and their notifications as read. |
| Simulated Arth replies | A demo-only auto-responder marks the message *Seen by Arth* after about 1 s and sends a canned reply after about 2 s. Demo panel → **Messages (simulated Arth Operations)**: turn auto-reply on or off, send an Arth message, mark as seen. Production builds contain none of this. |
| Call Arth | Opens a sheet that explains what happens next and shows a plain `tel:` link. The link uses an **approved number from build configuration only**. If no number is configured, a labelled *Calling is not set up · Prototype only* state appears and no number or link is rendered. On desktop the number is shown with *Copy number* and *Open in a calling app*. |
| Placement | The job header **Help** button (with an unread dot) opens a Help sheet listing **Message Arth**, **Call Arth** and **Report a problem**. The job's *Help and problems* section lists the same three. Account → Help lists every conversation plus Call Arth. **No new navigation tab** was added. The job's primary action stays the hero, and a *New message from Arth* notice sits below it. |
| Workflow integrity | Messages never change job status, steps, proof, QC or fees (tested). Fee-related quick replies and text such as "fee", "pay" or "₹" show a pointer to the structured **Extra fee requested** form (`/issue/new?code=extra_fee_requested` preselects it). Simulated replies refuse to approve anything in chat. The Call sheet states that a call does not update the job. |
| Assignment scope | A conversation belongs to the vendor's assignment (`conversation.assignmentId`). After cancellation or reassignment, the previous vendor sees no messages: the record is kept for Arth, and the next vendor starts a new, empty conversation. Completed jobs keep a read-only history. |
| Leaving for the dialer | The job state is already persisted (demo `localStorage`). The unsent message draft is kept in `sessionStorage` per job, so it survives the app being backgrounded or reloaded during a call. Nothing auto-advances or resets on return. |

## 2. Vendor journey

```
Job page (primary action unchanged)
  ├─ [New message from Arth] notice → Open messages
  └─ Help (header, dot if unread) → Help sheet
        ├─ Message Arth → conversation → quick reply / type → Sending… → Sent → Seen by Arth → Arth reply
        │                                   └─ fee / closed / not ready → "Report: …" → structured request
        ├─ Call Arth → explanation → [Call +.. ] (tel:) → device dialer → back to the same screen
        │              └─ no approved number → "Calling is not set up · Prototype only" → Message Arth
        └─ Report a problem → existing problem form
Notification "New message from Arth" → conversation
Account → Help → Messages with Arth (all jobs) · Call Arth
```

## 3. Files

New
- `src/domain/messaging.ts`: quick replies, `canMessage`, `unreadCount`, `deliveryState`, `structuredHint`.
- `src/app/support.ts`: `parseSupportLine` / `supportLine` (E.164 validation, config only), `likelyHasDialer`.
- `src/features/communication/ContactArth.tsx`: `ContactActions`, `CallArthPanel`, `JobHelpSheet`, `CallArthSheet`.
- `src/features/communication/ConversationPage.tsx`: conversation screen, outbox, retry, draft.
- `src/demo/AutoResponder.tsx`: simulated Arth (demo builds only).
- `src/tests/messaging.test.ts` (15), `src/tests/communicationUi.test.tsx` (12).

Modified
- `src/domain/types.ts`: `JobMessage`, `JobConversation`, `QuickReplyCode`, `VendorJob.conversation`, `NotificationKind 'arth_message'`, `World.autoReply`, schema 3.
- `src/domain/vendorService.ts`: `sendJobMessage`, `markConversationRead`. `src/domain/selectors.ts`: revoked jobs hide the conversation.
- `src/mock/ops.ts`: `opsSendJobMessage`, `opsMarkConversationRead`, `simulatedArthReply`, `setAutoReply`; new jobs get a conversation.
- `src/mock/server.ts`, `store.ts` (storage key v3), `scenarios.ts` (scenario **16. Messages with Arth**).
- `src/features/jobs/JobDetailPage.tsx`, `account/AccountPages.tsx`, `issues/IssuePages.tsx` (`?code=`), `notifications/NotificationsPage.tsx`, `src/app/routes.tsx`, `src/demo/DemoPanel.tsx`, `src/lib/strings.ts` (`comm.*`, `call.*`), `src/vite-env.d.ts`.
- `src/tests/ui.test.tsx`: the completed-job test now allows the read-only Help button.

## 4. Data structure

```ts
JobConversation { assignmentId; messages: JobMessage[]; vendorReadAt?: ISO; arthReadAt?: ISO }
JobMessage { id; from: 'vendor' | 'arth'; author: 'You' | 'Arth Operations'; text; quickReply?; clientId?; at /* server receipt */ }
```

- A vendor message exists only once the mock server has received it. *Sending…* and *Not sent* live only on the device.
- `clientId` is the request id. A retry after a lost acknowledgement returns the same message (no duplicate), and the outbox drops entries the server already holds.
- *Seen by Arth* means `arthReadAt >= message.at`. Unread means Arth messages after `vendorReadAt`.
- Arth messages carry a team label only. No personal names with phone numbers or emails, and no phone field anywhere in vendor-visible state (tested).

## 5. Simulated vs actual capabilities

| Capability | In this prototype | Actual / production |
|---|---|---|
| Sending a message | Stored in the in-browser mock world; demo state is persisted to `localStorage` | Needs a server API, authenticated and scoped to the assignment |
| Arth replies | Canned, rule-based auto-replies and Demo panel buttons (demo builds only) | Real Ops agents in an Ops tool (not built) |
| Delivery states | *Sent* = mock server accepted; *Seen by Arth* = simulated read | Server receipt and real Ops read receipts |
| Notifications | In-app feed with a deep link | Optional Web Push. Not sent today |
| Call Arth | A real `tel:` link to a configured number. The device's own dialer handles the call | Same. Arth must supply and approve the business line |
| Call outcome | **Unknown.** The app cannot see whether the vendor dialled, connected or completed a call, and never records one | Any call log must come from Arth's telephony system, not the app |
| Phone number | **None configured** in this repo. Shows *Calling is not set up · Prototype only* | Set `VITE_ARTH_SUPPORT_PHONE` (E.164) and optional `VITE_ARTH_SUPPORT_HOURS` at build time |

Configuring the number (Arth to supply the approved line; do not invent one):

```
VITE_ARTH_SUPPORT_PHONE="+91 ..."   # approved Arth business support line, E.164
VITE_ARTH_SUPPORT_HOURS="Mon to Sat, 9 AM to 7 PM"
```

Tests use `+44 20 7946 0000` (a UK range reserved for drama and fiction) only to exercise the configured state.

## 6. Test results (3 Dec 2026)

| Check | Result |
|---|---|
| `npm run typecheck`, `npm run lint` | pass |
| `npm run test` | **121 passed**, 8 files (was 94) |
| `npm run build` | pass. The production bundle has no simulated replies, demo controls or baked-in number |
| Browser, 360 × 780 (built-in Chromium, scenario 16) | Job page, Help sheet, Call (not set up), conversation, quick reply → seen → reply → fee pointer. No horizontal overflow, no console errors |
| Desktop pane | Conversation renders in the existing split view |
| Real Android Chrome / iOS Safari dialer | **Pending: no device available** |

Covered by automated tests:
- messages don't change status, steps, proof, issues or fees, and an Arth reply refuses to approve
- idempotent retry, including the flaky lost-acknowledgement case
- offline *Not sent* and Try again
- other vendors, revoked jobs and completed jobs cannot send; reassignment hides history
- unread count, mark-as-read and notification deep links
- fee pointer preselects the extra-fee form
- no `tel:` link without a configured number
- configured `tel:` href; nothing dialled on opening Help; no `getUserMedia`; route and state unchanged
- returning from the dialer (hidden, pagehide, remount) keeps job progress and the draft
- read-only completed history
- proof still needs camera and location after any conversation

## 7. Browser and device limitations

- `tel:` behaviour depends on the device. Android and iOS open the dialer, and iOS may first show a confirmation. Desktop browsers may open a calling app (FaceTime, Teams, Skype) or do nothing, so the number is also shown with Copy.
- `likelyHasDialer()` is a heuristic (coarse pointer plus mobile user agent). It only changes wording.
- An OS may discard the backgrounded tab during a long call. Job state reloads from storage and the draft from `sessionStorage`, but an in-progress camera capture is discarded by design (the camera already stops when the page is hidden).
- The `Enter` key sends on desktop. On touch keyboards Enter adds a new line.

## 8. Production requirements (not built)

1. A messaging API scoped to the vendor's assignment on every read and write. Ops must be the only author of Arth messages. The vendor must never read another assignment's thread.
2. Server timestamps, idempotency keys, delivery and read receipts, a rate limit and length limit, and moderation or abuse reporting.
3. An Ops inbox with assignment context, routing and SLA (not built here).
4. A retention and privacy policy for message content (personal data; DPDP Act obligations). Do not keep messages in browser `localStorage` in production.
5. Web Push for new messages (optional; the in-app feed stays the source of truth).
6. An approved Arth business support number and hours, set per environment, plus a decision on whether support calls are logged by Arth's telephony system.
7. Translation of the `comm.*` and `call.*` strings before enabling other languages.
8. Real-device tests of the dialer hand-off and return on Android Chrome and iOS Safari, including a tab discarded during a call.
