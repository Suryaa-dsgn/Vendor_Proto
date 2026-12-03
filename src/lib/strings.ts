/**
 * Language-ready strings for the field-proof feature. English only today; add a
 * locale by adding another dictionary with the same keys (e.g. Kannada, Hindi, Tamil).
 * Older screens still use inline English; migrate them when localisation starts.
 */
import type { LocationOutcome, PhotoSubject } from '@/domain/types';

const en = {
  'capture.close': 'Close camera',
  'capture.shutter': 'Take photo',
  'capture.tips': 'Photo tips',
  'capture.cantTake': "Can't take this photo?",
  'capture.starting': 'Opening camera…',
  'capture.simBanner': 'SIMULATION · not real evidence',
  'capture.simViewfinder': 'Simulated camera',
  'capture.photoOf': 'Photo {n} of {total}',
  'capture.review': 'Check your proof',
  'capture.retake': 'Retake',
  'capture.remove': 'Remove',
  'capture.addPage': 'Add another page',
  'capture.kept': 'Kept from version {v}',
  'capture.new': 'New photo',
  'capture.submit': 'Submit proof',
  'capture.sending': 'Sending proof…',
  'capture.notSentYet': 'Not sent yet. Your proof is saved only after Arth receives it.',
  'capture.paused': 'Camera paused',
  'capture.pausedBody': 'The camera stopped while the app was in the background.',
  'capture.resume': 'Turn camera back on',
  'capture.revoked': 'This job is no longer active',
  'capture.revokedBody': 'Arth cancelled or reassigned this job while the camera was open. Photos you took here were discarded.',
  'explain.title': 'Before you take the photo',
  'explain.camera': 'Arth needs a live photo from your camera. Photos from your gallery cannot be used.',
  'explain.location': 'Your location is read once, when you take the photo, to check you are at the right place. Arth does not track you.',
  'explain.continue': 'Continue',
  'loc.reading': 'Checking your location…',
  'loc.retry': 'Check location again',
  'loc.details': 'Details',
  'cam.denied.title': 'Camera is blocked',
  'cam.denied.body': 'Allow the camera for this site, then try again.',
  'cam.unavailable.title': 'No camera found',
  'cam.unavailable.body': 'This device has no camera we can use. Use your phone, or report a problem.',
  'cam.unsupported.title': 'This browser cannot open the camera',
  'cam.unsupported.body': 'Open this page in Chrome (Android) or Safari (iPhone).',
  'cam.insecure.title': 'Camera needs a secure page',
  'cam.insecure.body': 'Open the app from its https:// address.',
  'cam.in_use.title': 'Camera is busy',
  'cam.in_use.body': 'Another app is using the camera. Close it, then try again.',
  'cam.interrupted.title': 'Camera stopped',
  'cam.interrupted.body': 'The camera was interrupted. Try again.',
  'cam.retry': 'Try again',
  'help.allowAndroid': 'Android Chrome: tap the lock icon next to the address, then Permissions, then allow it.',
  'help.allowIphone': 'iPhone: Settings, then Safari (or Privacy, Location Services, Safari Websites), then Allow.',
  // Communication
  'comm.help': 'Help',
  'comm.helpTitle': 'Help with {ref}',
  'comm.helpIntro': 'Your job progress is saved. Finish the current step from the job page.',
  'comm.message': 'Message Arth',
  'comm.messageMeta': 'Ask about this job. Arth replies here.',
  'comm.messageMetaNew': '{n} new from Arth',
  'comm.messageMetaClosed': 'Read earlier messages',
  'comm.call': 'Call Arth',
  'comm.callMeta': 'Opens your phone dialer',
  'comm.callMetaOff': 'Not set up in this prototype',
  'comm.report': 'Report a problem',
  'comm.reportMeta': 'Office closed, document missing, extra fee',
  'comm.onlyArth': 'Talk only to Arth about this job. Arth handles everyone else involved.',
  'comm.faq': 'Common questions',
  'comm.title': 'Messages with Arth',
  'comm.rule': "Messages don't approve photos, fees or steps. Use the job steps and Report a problem for those.",
  'comm.empty': 'No messages yet. Ask Arth anything about this job.',
  'comm.label': 'Message to Arth',
  'comm.placeholder': 'Write a message',
  'comm.send': 'Send message',
  'comm.sending': 'Sending…',
  'comm.sent': 'Sent',
  'comm.seen': 'Seen by Arth',
  'comm.failed': 'Not sent.',
  'comm.retry': 'Try again',
  'comm.quick': 'Quick replies',
  'comm.closed': 'This job is closed. Messages are kept here for your records.',
  'comm.revoked': 'This job is no longer assigned to you, so its messages are no longer available.',
  'comm.feeHint': 'Fees need approval in the app. Send it as an extra fee request.',
  'comm.issueHint': 'So Arth can decide, also send this as a problem report.',
  'comm.newTitle': 'New message from Arth',
  'comm.open': 'Open messages',
  'call.title': 'Call Arth support',
  'call.body': "This opens your phone's dialer. Your job progress stays saved here. Come back to the app after the call.",
  'call.rules': "A call doesn't update the job. Photos, fees and step changes still have to be done in the app, and anything agreed on the call is confirmed in Messages.",
  'call.cta': 'Call {number}',
  'call.desktop': "This device may not be able to make calls. Call the number from your phone, or open it in a calling app if you have one.",
  'call.desktopCta': 'Open in a calling app',
  'call.copy': 'Copy number',
  'call.copied': 'Number copied',
  'call.hours': 'Support hours: {hours}',
  'call.offTitle': 'Calling is not set up',
  'call.offBody': 'Arth has not provided an approved support number for this prototype, so no number is shown and no call can be made. Message Arth instead.',
  'call.offBadge': 'Prototype only',
} as const;

export type StringKey = keyof typeof en;

export function t(key: StringKey, vars?: Record<string, string | number>): string {
  let s: string = en[key];
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

/** In-camera instruction per subject. */
export const SUBJECT_PROMPT: Record<PhotoSubject, string> = {
  office_entrance: 'Show the office entrance and name board',
  document_in_hand: 'Show the first page in your hand, with the stamp',
  document_pages: 'Fit the whole page inside the frame',
  fee_receipt: 'Fit the whole receipt inside the frame',
  sealed_envelope: 'Show the sealed Arth envelope',
  problem: 'Show the problem (notice board, closed counter)',
};

export const SUBJECT_NAME: Record<PhotoSubject, string> = {
  office_entrance: 'Arrival photo',
  document_in_hand: 'Collection photo',
  document_pages: 'Document photos',
  fee_receipt: 'Receipt photo',
  sealed_envelope: 'Handover photo',
  problem: 'Photo of the problem',
};

const km = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`);

/** Plain-language location result. Never shows coordinates. */
export function locationMessage(
  outcome: LocationOutcome,
  ctx: { place?: string; distanceM?: number; accuracyM?: number },
): { tone: 'ok' | 'warn' | 'info'; title: string; body?: string } {
  const place = ctx.place ?? 'the office';
  switch (outcome) {
    case 'matched':
      return { tone: 'ok', title: `You are at ${place}` };
    case 'not_configured':
      return { tone: 'ok', title: 'Location recorded' };
    case 'not_required':
      return { tone: 'info', title: 'Location not needed for this photo' };
    case 'waived':
      return { tone: 'info', title: 'Location not needed', body: 'Arth approved skipping location for this step.' };
    case 'mismatch':
      return {
        tone: 'warn',
        title: `You seem to be ${ctx.distanceM !== undefined ? `about ${km(ctx.distanceM)} ` : ''}away from ${place}`,
        body: 'Go to the office and check again. If you are at the right place, or the office has moved, report it to Arth.',
      };
    case 'poor_accuracy':
      return {
        tone: 'warn',
        title: 'Your location is not accurate enough yet',
        body: `${ctx.accuracyM ? `It could be off by ${km(ctx.accuracyM)}. ` : ''}Step outside or near a window, wait a few seconds, then check again.`,
      };
    case 'stale':
      return { tone: 'warn', title: 'Location was read too long after the photo', body: 'Retake the photo so both are taken together.' };
    case 'denied':
      return { tone: 'warn', title: 'Location is blocked for this site', body: 'Allow location for this site, then check again.' };
    case 'unavailable':
      return { tone: 'warn', title: 'We could not find your location', body: 'Turn on Location (GPS) in your phone settings, then check again.' };
    case 'timeout':
      return { tone: 'warn', title: 'Finding your location took too long', body: 'Step outside or near a window, then check again.' };
  }
}
