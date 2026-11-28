# Arth Vendor Portal — UX Audit and Redesign Brief
Date: 2026-11-28
Status: Design direction, not engineering implementation approval
Basis: Seven user-provided mobile screenshots of current Claude Code prototype. No repository-level inspection was performed for this iteration.

## Product objective
Create a premium, exceptionally intuitive, mobile-first vendor PWA for field vendors accustomed to calls and WhatsApp. The PWA itself must cover offers, acceptance interest, assigned work, evidence capture, QC feedback, rework, handover, issue reporting and work history. No WhatsApp integration. Responsive desktop supported. Vendors see only offered or assigned job-specific information, not parent orders, customer answers, sibling items, internal finance or unrelated documents.

## Assessment
The current prototype has meaningful functional coverage but weak UX hierarchy. Nearly every section is a bordered card, active/waiting/completed cards are visually equivalent, detailed pages expose all content at once, task-first messaging is diluted by supporting data, and duplicate information appears on Home and Job Detail. Current prototype also displays sample/demo labels inline with core information, contributing to clutter. This is not primarily a color tweak: information architecture, component anatomy, and state-specific page composition must change.

## Verified screenshot-specific observations
1. My Work: dark Action Needed banner and AV-2035 Changes requested card repeat the same call to action. '2 jobs to work on' coexists with multiple non-finished jobs; distinguish 'action needed' versus 'waiting'. Finished work uses essentially same card visual weight as live work.
2. AV-2035: correction request is buried amid multi-section long page. Five-step checklist is confusing in rework state: earlier evidence was already sent, but progression appears to restart. User needs page 2 rejection, reason, sample/preview and targeted recapture prominently.
3. AV-2032: waiting-for-review state displays extensive operational instructions despite no vendor action. A concise acknowledgement with next notification is more appropriate.
4. AV-2029: finished job retains full active-work information architecture; should present read-only closure and summary first.
5. Offers: Open, Waiting for assignment, and Past offers use visually similar cards; confirmed jobs are represented in both past offers and My Work, causing navigation ambiguity. Offers history can preserve audit entries, but route primary action to actual job.
6. Offer detail: service, office, payout, due date and two decisions are useful; preserve them with clearer priority and result state. Interest is not assignment.
7. All screenshots: repetitive border-outline cards, small subdued metadata text, weak grouping and monotonous spacing. Long pages and crowded surfaces undermine use for lower digital-literacy vendors.

## Product principles
- At each state answer: What happened? What do I do now? Where do I go? What happens next?
- One principal action in the first viewport when vendor action exists; none when waiting.
- Progressive disclosure: show the minimum needed for current decision; retain details behind purposeful sections.
- Visual differentiation by behavior, not decorative status rainbow. Warm alert for correction, muted neutral waiting, positive success for done.
- Keep controls large with generous touch targets (>=44px), simple language, no PM/ERP jargon.
- One icon family (Phosphor), restrained shadcn primitives and minimal shadows/borders.
- Use a predominantly white canvas, near-black text, one approved brand accent and soft semantic tones. Do not invent official brand hex or typography; check Figma reference / local assets; if unavailable use clearly marked provisional variables.
- Accessibility WCAG AA contrast, predictable focus, screenreader status messages, explicit error recovery; support poor connectivity, upload progress, retries, double taps and background resume.
- No WhatsApp integration or outbound phone dependency in the primary workflow.

## Proposed IA — mobile
Persistent bottom navigation: My Work | Offers | Account. Notification access in header. Do not add Dashboard as a fourth information-duplicating section.
My Work: compact summary count of jobs needing vendor action; single priority action module for most urgent task; active tasks in compact differentiated list; Waiting for Arth as separate subdued section; History via secondary link/filter, not inline finished cards of equal prominence.
Offers: Available now (most prominent); Waiting for confirmation (read-only); Past offers via separate History filter/tab. Confirmed jobs appear in My Work, while offer history may have a deep link rather than duplicate full card.
Job Detail: fixed/visible job context (short service label, office, ID), state-specific next-action hero, focused current step, useful instructions and reference document access, secondary disclosures: office/directions, documents, approved costs, activity log, help. No huge always-expanded timeline.
QC Rework: exact failed page/evidence, visible preview, rejection reason, 'Retake page 2' call to action, submission version, preserve previously approved pages if supported by simulated logic; do not restart steps already done.
QC Pending: 'Submitted to Arth' with time, exact files, no CTA to do work; future outcome explanation; optional details.
Completed: closure timestamp, accepted QC, original handover status, read-only job summary; expandable evidence/history.
Offer Detail: simple job scope, office/area, payout, effort, deadline and response time, big I'm available/Not available controls; confirmation screen explains selection is pending.

## Card anatomy
Available offer card: service title -> area/office -> payout and offer expiry -> clear View offer CTA. Avoid too many pill badges.
Action task card: next action first -> job identifier/short service -> due time -> clear CTA. Only one highest-priority hero; lower active tasks are compact rows.
Waiting card: 'Arth reviewing photos' -> submitted time -> slim job reference; no urgent CTA.
Completed row: done indicator -> service -> completed date -> View record; visually quiet.
Do not use the same component arrangement for all states. Do not stack every piece of information as a new full-width card.

## Flow consistency and edge cases
- Offered -> interest recorded -> winner confirmation or offer closed; do not mark interest as confirmed job.
- Only winner can execute; only relevant job packet is accessible after confirmation.
- Pending review -> approved -> next required physical handover / close; or changes requested -> targeted re-upload -> pending review.
- Handover receipt by Arth is distinct from vendor handover claim and job closure.
- Expired, lost allocation, declined, cancelled, reassigned, connectivity error, partial upload failure and duplicate taps have explicit user-friendly outcomes.
- A finished job never shows primary editing/upload controls.
- Vendor contact and sensitive customer data excluded from prototype's vendor packet.
- Simulated data clearly fictional; put one global 'Demo' indicator in non-disruptive chrome, not 'Sample' on every field.

## Desktop
Retain same conceptual IA, larger layout. Use a compact left sidebar, work list and focused detail pane or controlled two-column design. Avoid stretching mobile cards across widescreen. Keep one primary next action and a strong selected-job hierarchy. Responsive tablet breakpoint should preserve touch usability.

## Engineering/prototype constraints
- Redesign existing prototype; do not rebuild backend or modify Nucleus/WebPortal.
- First inspect existing app routes, components, state and styling, then refactor UX.
- Keep all underlying data fields and functionality accessible via deliberate sections; do not delete functionality to make screenshots simpler.
- Use React/TypeScript, shadcn and Phosphor if already installed or appropriate; preserve existing tooling. Use tokens and shared components with state-specific variants, not one generic card for everything.
- No fake live backend, API, payments, geolocation or notifications; simulate deterministically where needed.
- Show robust empty, loading, offline, error and success states.

## Implementation sequence
1. Inventory existing pages/data and map screen states.
2. Establish visual foundations: typography, spacing, colors, cards, buttons, status semantics, nav, desktop behavior.
3. Refactor My Work and Offers hierarchy, fix duplicate surface and miscounted summary.
4. Refactor Job Detail into context + current-action hero + progressive disclosure; implement QC/pending/completed variants.
5. Polish Offer Detail, response confirmation and responsive desktop.
6. Validate all walkthroughs and accessibility; take updated mobile and desktop screenshots.

## Acceptance criteria
- Vendor can understand current action within 3 seconds from the home screen in a walkthrough test (hypothesis, to validate with actual vendors).
- No finished job appears as a primary home task. Waiting jobs have no misleading action CTA.
- One dominant primary CTA per active job state, placed above the fold on typical 360-390px mobile screens.
- AV-2035 presents targeted Page 2 correction prominently; previously completed steps remain completed.
- AV-2032 shows a calm, no-action waiting state.
- AV-2029 is read-only with easy access to history, not a lengthy active-process form.
- Offer AV-2041 displays its payout/area/deadline and distinguishes interest from confirmation.
- Confirmation transitions assigned job into My Work; history preserves its offer record without confusing duplication.
- All relevant info remains accessible in at most a few intuitive interactions, even if initially collapsed.
- Mobile 360, 390 and 430 widths, plus tablet and desktop checked for hierarchy, overflow and touch areas.
- Test cases cover expiry, loss to another vendor, simultaneous interest in simulation, denied permission, upload retry, QC rework and completion.

## Ready-to-paste Claude Code instructions
Read this file and inspect the existing prototype. Act as a senior consumer-product designer AND frontend engineer. This is a STRUCTURAL redesign, not a CSS facelift. Preserve the core vendor offer/job/QC/handover behavior but radically improve information architecture, hierarchy, readability, state-specific composition and visual polish. Do not introduce WhatsApp, Ops pages, real backend calls or unapproved brand colors. Start by summarizing the current component map and state inconsistencies. Then implement the redesign in the existing prototype, checking each screen/flow and mobile + desktop breakpoints. Run available checks and provide screenshots and a short before/after change summary. Avoid generic SaaS dashboards, rainbow badges, repetitive bordered cards, excessive metadata above the fold and all-at-once detail disclosure.
