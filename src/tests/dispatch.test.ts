import { describe, expect, it } from 'vitest';
import { respondToOffer, viewOffer } from '@/domain/vendorService';
import { groupOffers, selectOffer, selectOffersForVendor } from '@/domain/selectors';
import { OPS, advanceClock, closeRoundAndSelect, createDispatchRound, withdrawRound } from '@/mock/ops';
import { T } from '@/mock/fixtures';
import type { World } from '@/domain/types';
import { must, req, scenario, value } from './helpers';

const offerOf = (w: World, vendorId: string, ref = 'AV-2044') =>
  w.offers.find((o) => o.recipientVendorId === vendorId && o.ref.includes(ref))!;

describe('dispatch: per-recipient offers and single winner', () => {
  it('creates one independent offer per eligible recipient', () => {
    const w = scenario('fresh_offer');
    const offers = w.offers.filter((o) => o.ref.includes('AV-2041'));
    expect(offers.map((o) => o.recipientVendorId).sort()).toEqual(['v-meera', 'v-ravi']);
    expect(new Set(offers.map((o) => o.id)).size).toBe(2);
  });

  it('E01: picks exactly one winner when two vendors are interested, even if close is called twice', () => {
    let w = scenario('multiple_interest');
    w = must(respondToOffer(w, { offerId: offerOf(w, 'v-ravi').id, vendorId: 'v-ravi', available: true, requestId: req() }));
    const round = offerOf(w, 'v-ravi').roundId;
    const first = closeRoundAndSelect(w, OPS, round);
    // A "simultaneous" second close against the same snapshot and against the result.
    const racing = closeRoundAndSelect(w, OPS, round);
    expect(first.ok && racing.ok).toBe(true); // both computed from same snapshot...
    if (!first.ok) throw new Error();
    // ...but only one can be committed: the committed world rejects any later close.
    const second = closeRoundAndSelect(first.world, OPS, round);
    expect(second.ok).toBe(false);
    const w2 = first.world;
    const roundOffers = w2.offers.filter((o) => o.roundId === round);
    expect(roundOffers.filter((o) => o.status === 'selected')).toHaveLength(1);
    expect(roundOffers.filter((o) => o.status === 'not_selected')).toHaveLength(1);
    expect(w2.jobs.filter((j) => j.roundId === round)).toHaveLength(1);
  });

  it('selection is deterministic (lower active load wins, not response timing)', () => {
    let w = scenario('multiple_interest');
    // Meera responded first and has higher trust, but already has one active job.
    w = must(respondToOffer(w, { offerId: offerOf(w, 'v-ravi').id, vendorId: 'v-ravi', available: true, requestId: req() }));
    const roundId = offerOf(w, 'v-ravi').roundId;
    const a = closeRoundAndSelect(w, OPS, roundId);
    const b = closeRoundAndSelect(structuredClone(w), OPS, roundId);
    const jobA = value(a);
    if (!a.ok || !b.ok) throw new Error();
    expect(a.world.jobs.find((j) => j.id === jobA)!.vendorId).toBe('v-ravi');
    expect(b.world.jobs.find((j) => j.id === value(b))!.vendorId).toBe('v-ravi');
    expect(offerOf(a.world, 'v-meera').status).toBe('not_selected');
  });

  it('recipients cannot respond to or read each other’s offers (E13)', () => {
    const w = scenario('fresh_offer');
    const meeraOffer = w.offers.find((o) => o.recipientVendorId === 'v-meera')!;
    const r = respondToOffer(w, { offerId: meeraOffer.id, vendorId: 'v-ravi', available: true, requestId: req() });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe('not_found');
    expect(selectOffer(w, 'v-ravi', meeraOffer.id)).toBeUndefined();
    expect(selectOffersForVendor(w, 'v-ravi').every((o) => o.recipientVendorId === 'v-ravi')).toBe(true);
    expect(viewOffer(w, 'v-arjun', meeraOffer.id).ok).toBe(false);
  });

  it('E02: expired offers cannot be accepted (server clock is authoritative)', () => {
    let w = scenario('expired');
    const offer = offerOf(w, 'v-ravi', 'AV-2047');
    w = must(advanceClock(w, OPS, 15));
    expect(offerOf(w, 'v-ravi', 'AV-2047').status).toBe('expired');
    const r = respondToOffer(w, { offerId: offer.id, vendorId: 'v-ravi', available: true, requestId: req() });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe('expired');
    expect(groupOffers(w, 'v-ravi').past.map((o) => o.id)).toContain(offer.id);
  });

  it('rejects a response after the deadline even before the sweep runs', () => {
    const w = scenario('expired');
    const offer = offerOf(w, 'v-ravi', 'AV-2047');
    const late = { ...w, clock: offer.responseDeadlineISO };
    const r = respondToOffer(late, { offerId: offer.id, vendorId: 'v-ravi', available: true, requestId: req() });
    expect(r.ok).toBe(false);
  });

  it('E03: withdrawn offers cannot be accepted', () => {
    let w = scenario('expired');
    const offer = offerOf(w, 'v-ravi', 'AV-2050');
    w = must(withdrawRound(w, OPS, offer.roundId));
    const r = respondToOffer(w, { offerId: offer.id, vendorId: 'v-ravi', available: true, requestId: req() });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe('withdrawn');
  });

  it('late response to not_selected is rejected with a useful message', () => {
    let w = scenario('multiple_interest');
    w = must(respondToOffer(w, { offerId: offerOf(w, 'v-ravi').id, vendorId: 'v-ravi', available: true, requestId: req() }));
    w = must(closeRoundAndSelect(w, OPS, offerOf(w, 'v-ravi').roundId));
    const r = respondToOffer(w, { offerId: offerOf(w, 'v-meera').id, vendorId: 'v-meera', available: true, requestId: req() });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/another vendor/);
  });

  it('E05: duplicate requests do not create duplicate responses, notifications or history', () => {
    const w0 = scenario('fresh_offer');
    const offer = w0.offers.find((o) => o.recipientVendorId === 'v-ravi')!;
    const key = req();
    const w1 = must(respondToOffer(w0, { offerId: offer.id, vendorId: 'v-ravi', available: true, requestId: key }));
    const w2 = must(respondToOffer(w1, { offerId: offer.id, vendorId: 'v-ravi', available: true, requestId: key }));
    expect(w2).toBe(w1); // exact replay: nothing changes
    const w3 = must(respondToOffer(w2, { offerId: offer.id, vendorId: 'v-ravi', available: true, requestId: req() }));
    const count = (w: World) => w.notifications.filter((n) => n.kind === 'response_received').length;
    expect(count(w3)).toBe(1);
    expect(w3.offers.find((o) => o.id === offer.id)!.version).toBe(w1.offers.find((o) => o.id === offer.id)!.version);
  });

  it('interest is not assignment: no job exists until Arth closes the round', () => {
    let w = scenario('fresh_offer');
    const offer = w.offers.find((o) => o.recipientVendorId === 'v-ravi')!;
    w = must(respondToOffer(w, { offerId: offer.id, vendorId: 'v-ravi', available: true, requestId: req() }));
    expect(w.jobs).toHaveLength(0);
    expect(w.offers.find((o) => o.id === offer.id)!.status).toBe('interested');
  });

  it('vendor can cancel availability before the round closes', () => {
    let w = scenario('fresh_offer');
    const offer = w.offers.find((o) => o.recipientVendorId === 'v-ravi')!;
    w = must(respondToOffer(w, { offerId: offer.id, vendorId: 'v-ravi', available: true, requestId: req() }));
    w = must(respondToOffer(w, { offerId: offer.id, vendorId: 'v-ravi', available: false, requestId: req() }));
    const o = w.offers.find((x) => x.id === offer.id)!;
    expect(o.status).toBe('declined');
    expect(o.declineReason).toBe('cancelled_availability');
  });

  it('respects the approved concurrent job limit', () => {
    let w = scenario('fresh_offer');
    w.vendors.find((v) => v.id === 'v-ravi')!.maxConcurrentJobs = 0;
    const offer = w.offers.find((o) => o.recipientVendorId === 'v-ravi')!;
    const r = respondToOffer(w, { offerId: offer.id, vendorId: 'v-ravi', available: true, requestId: req() });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe('capacity');
    w = must(createDispatchRound(w, OPS, { template: T.AV2050, eligibleVendorIds: ['v-ravi'], payoutINR: 1, responseMinutes: 5 }));
    expect(w.offers.length).toBeGreaterThan(2);
  });

  it('E04: a round with no interest expires on the clock and shows only in the demo log', () => {
    let w = scenario('fresh_offer');
    w = must(advanceClock(w, OPS, 180));
    expect(w.rounds[0].status).toBe('expired');
    expect(w.demoLog.some((l) => /no interested vendor/i.test(l.text))).toBe(true);
    expect(w.offers.every((o) => o.status === 'expired')).toBe(true);
  });
});
