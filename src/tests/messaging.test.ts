import { describe, expect, it } from 'vitest';
import { markConversationRead, sendJobMessage, submitEvidence } from '@/domain/vendorService';
import { selectJob, selectNotifications } from '@/domain/selectors';
import { deliveryState, structuredHint, unreadCount } from '@/domain/messaging';
import { OPS, cancelOrReassign, opsMarkConversationRead, opsSendJobMessage, simulatedArthReply } from '@/mock/ops';
import { parseSupportLine } from '@/app/support';
import type { Actor, World } from '@/domain/types';
import { cap, must, photos, req, scenario } from './helpers';

const RAVI = 'v-ravi';
const MEERA = 'v-meera';
const jobOf = (w: World, ref: string) => w.jobs.find((j) => j.ref === ref)!;
const send = (w: World, jobId: string, text: string, requestId = req(), vendorId = RAVI) => sendJobMessage(w, { jobId, vendorId, text, requestId });

describe('job messaging', () => {
  it('a vendor message is stored on the job conversation, scoped to the assignment', () => {
    const w0 = scenario('proof_arrival');
    const job = jobOf(w0, 'AV-2044');
    const w = must(send(w0, job.id, '  I have reached the office.  '));
    const c = jobOf(w, 'AV-2044').conversation;
    expect(c.assignmentId).toBe(job.assignmentId);
    expect(c.messages).toHaveLength(1);
    expect(c.messages[0]).toMatchObject({ from: 'vendor', author: 'You', text: 'I have reached the office.', at: w.clock });
  });

  it('messages never change job status, steps, proof, issues or fees', () => {
    const w0 = scenario('proof_qc');
    const before = jobOf(w0, 'AV-2041');
    const w = must(send(w0, before.id, 'Photos are fine, please approve. Office asked a fee of Rs 200, I paid.'));
    const after = jobOf(w, 'AV-2041');
    expect(after.status).toBe(before.status);
    expect(after.steps).toEqual(before.steps);
    expect(after.stepEvidence).toEqual(before.stepEvidence);
    expect(after.evidenceVersions).toEqual(before.evidenceVersions);
    expect(after.issues).toEqual(before.issues);
    // And the simulated Arth reply refuses to approve in chat.
    const reply = simulatedArthReply(after)!;
    expect(reply).toMatch(/don't pay|can't approve/i);
    const w2 = must(opsSendJobMessage(w, OPS, after.id, reply));
    expect(jobOf(w2, 'AV-2041').status).toBe(before.status);
    expect(jobOf(w2, 'AV-2041').evidenceVersions).toEqual(before.evidenceVersions);
  });

  it('a retry with the same id never duplicates the message', () => {
    const w0 = scenario('proof_arrival');
    const id = jobOf(w0, 'AV-2044').id;
    const w1 = must(send(w0, id, 'Long queue', 'same-key'));
    const w2 = must(send(w1, id, 'Long queue', 'same-key'));
    expect(jobOf(w2, 'AV-2044').conversation.messages).toHaveLength(1);
  });

  it('rejects empty and over-long messages', () => {
    const w0 = scenario('proof_arrival');
    const id = jobOf(w0, 'AV-2044').id;
    expect(send(w0, id, '   ')).toMatchObject({ ok: false, code: 'validation' });
    expect(send(w0, id, 'x'.repeat(1001))).toMatchObject({ ok: false, code: 'validation' });
  });

  it('only the assigned vendor can message; revoked and completed jobs cannot be messaged', () => {
    const w0 = scenario('proof_arrival');
    const id = jobOf(w0, 'AV-2044').id;
    expect(send(w0, id, 'Hello', req(), MEERA)).toMatchObject({ ok: false, code: 'not_found' });
    const revoked = must(cancelOrReassign(w0, OPS, { jobId: id, mode: 'reassign' }));
    expect(send(revoked, id, 'Hello')).toMatchObject({ ok: false, code: 'forbidden' });
    const done = scenario('proof_history');
    expect(send(done, jobOf(done, 'AV-2029').id, 'Hello')).toMatchObject({ ok: false, code: 'invalid_state' });
  });

  it('after reassignment the previous vendor sees no messages; history stays on the record', () => {
    const w0 = scenario('messages');
    const id = jobOf(w0, 'AV-2041').id;
    const w = must(cancelOrReassign(w0, OPS, { jobId: id, mode: 'reassign' }));
    expect(selectJob(w, RAVI, id)!.conversation.messages).toHaveLength(0);
    expect(jobOf(w, 'AV-2041').conversation.messages.length).toBeGreaterThan(0);
    expect(selectJob(w, MEERA, id)).toBeUndefined();
  });

  it('unread count, notification deep link and mark-as-read', () => {
    const w0 = scenario('messages');
    const job = jobOf(w0, 'AV-2041');
    expect(unreadCount(job)).toBe(1);
    const note = selectNotifications(w0, RAVI).find((n) => n.kind === 'arth_message' && !n.read)!;
    expect(note.link).toBe(`/work/${job.id}/messages`);
    const w = must(markConversationRead(w0, RAVI, job.id));
    expect(unreadCount(jobOf(w, 'AV-2041'))).toBe(0);
    expect(w.notifications.find((n) => n.id === note.id)!.read).toBe(true);
    // Idempotent: nothing to do the second time.
    expect(markConversationRead(w, RAVI, job.id)).toMatchObject({ ok: true, world: w });
  });

  it('delivery state goes from sent to seen when Arth reads it', () => {
    const w0 = scenario('proof_arrival');
    const id = jobOf(w0, 'AV-2044').id;
    const w1 = must(send(w0, id, 'Reached'));
    const m = jobOf(w1, 'AV-2044').conversation.messages[0];
    expect(deliveryState(jobOf(w1, 'AV-2044'), m)).toBe('sent');
    const w2 = must(opsMarkConversationRead(w1, OPS, id));
    expect(deliveryState(jobOf(w2, 'AV-2044'), m)).toBe('seen');
  });

  it('vendor cannot act as Arth', () => {
    const w0 = scenario('proof_arrival');
    const vendor: Actor = { role: 'vendor', vendorId: RAVI } as Actor;
    expect(opsSendJobMessage(w0, vendor, jobOf(w0, 'AV-2044').id, 'Approved')).toMatchObject({ ok: false, code: 'forbidden' });
  });

  it('fee talk is pointed to the structured extra-fee request', () => {
    expect(structuredHint('They want ₹200 extra')).toBe('extra_fee_requested');
    expect(structuredHint('Counter asking extra fee')).toBe('extra_fee_requested');
    expect(structuredHint('Reached the office')).toBeUndefined();
    expect(structuredHint('x', 'office_closed')).toBe('office_closed');
  });

  it('proof still requires camera + location after any conversation', () => {
    let w = scenario('proof_arrival');
    const id = jobOf(w, 'AV-2044').id;
    w = must(send(w, id, 'I am at the office, can you mark arrival done?'));
    w = must(opsSendJobMessage(w, OPS, id, simulatedArthReply(jobOf(w, 'AV-2044'))!));
    expect(jobOf(w, 'AV-2044').steps.find((s) => s.id === 'visit_office')!.doneAt).toBeUndefined();
    // Skipping ahead to document photos is still refused.
    const r = submitEvidence(w, { jobId: id, vendorId: RAVI, files: photos(3), acknowledged: true, capture: cap(w, id, 'add_proof'), requestId: req() });
    expect(r.ok).toBe(false);
  });

  it('vendor-visible state never contains a phone number field', () => {
    const w = scenario('messages');
    const json = JSON.stringify(selectJob(w, RAVI, jobOf(w, 'AV-2041').id)).toLowerCase();
    expect(json).not.toContain('phone');
    expect(json).not.toMatch(/\+\d{8,}/);
  });
});

describe('support line configuration', () => {
  it('no number configured -> unavailable, never invented', () => {
    expect(parseSupportLine(undefined)).toEqual({ status: 'unconfigured', reason: 'missing' });
    expect(parseSupportLine('  ')).toEqual({ status: 'unconfigured', reason: 'missing' });
  });
  it('malformed numbers are refused', () => {
    expect(parseSupportLine('12345')).toMatchObject({ status: 'unconfigured', reason: 'invalid' });
    expect(parseSupportLine('call us')).toMatchObject({ status: 'unconfigured', reason: 'invalid' });
    expect(parseSupportLine('+0 1234 5678')).toMatchObject({ status: 'unconfigured', reason: 'invalid' });
  });
  it('an E.164 number is normalised for the tel: link and kept readable for display', () => {
    expect(parseSupportLine('+44 20 7946 0000', 'Mon to Sat')).toEqual({ status: 'configured', tel: '+442079460000', display: '+44 20 7946 0000', hours: 'Mon to Sat' });
  });
});
