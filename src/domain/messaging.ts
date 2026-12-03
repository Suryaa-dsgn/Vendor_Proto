/**
 * Job messaging between the assigned vendor and Arth Operations.
 * Messages are a conversation, not a workflow channel: nothing said here approves
 * proof, waives a requirement, approves a fee or completes a step.
 */
import { isRevokedJob, isTerminalJob } from './transitions';
import type { IssueCode, JobMessage, QuickReplyCode, VendorJob } from './types';

export const MESSAGE_MAX = 1000;

/** One-tap replies for common field situations. `issue` points to the structured request that actually decides it. */
export const QUICK_REPLIES: Record<QuickReplyCode, { label: string; text: string; issue?: IssueCode }> = {
  reached_office: { label: 'Reached the office', text: 'I have reached the office.' },
  long_queue: { label: 'Long queue', text: 'There is a long queue at the counter. I am waiting.' },
  running_late: { label: 'Running late', text: 'I am running late. I will update you soon.' },
  need_directions: { label: 'Need directions', text: 'I cannot find the office. Please help with directions.' },
  office_closed: { label: 'Office closed', text: 'The office is closed right now.', issue: 'office_closed' },
  document_not_ready: { label: 'Document not ready', text: 'The counter says the document is not ready today.', issue: 'document_not_found' },
  fee_asked: { label: 'Fee asked', text: 'The counter is asking for an extra fee.', issue: 'extra_fee_requested' },
};

export const QUICK_REPLY_ORDER: QuickReplyCode[] = ['reached_office', 'long_queue', 'running_late', 'need_directions', 'office_closed', 'document_not_ready', 'fee_asked'];

/** Vendor can send while the job is open. Completed jobs keep a read-only history; revoked jobs show nothing. */
export const canMessage = (job: VendorJob) => !isTerminalJob(job.status);
export const conversationVisible = (job: VendorJob) => !isRevokedJob(job.status);

export function unreadCount(job: VendorJob): number {
  if (!conversationVisible(job)) return 0;
  const since = job.conversation.vendorReadAt;
  return job.conversation.messages.filter((m) => m.from === 'arth' && (!since || m.at > since)).length;
}

/** Server-side delivery state of a vendor message. ("Sending" and "Not sent" exist only on the device.) */
export function deliveryState(job: VendorJob, m: JobMessage): 'sent' | 'seen' {
  const seen = job.conversation.arthReadAt;
  return seen && seen >= m.at ? 'seen' : 'sent';
}

/** If the vendor's words suggest something that needs a structured request, point to it. */
export function structuredHint(text: string, quick?: QuickReplyCode): IssueCode | undefined {
  if (quick && QUICK_REPLIES[quick].issue) return QUICK_REPLIES[quick].issue;
  if (/\b(fee|fees|pay|paid|payment|charge|charges|money|rupees?|rs\.?)\b|₹/i.test(text)) return 'extra_fee_requested';
  return undefined;
}
