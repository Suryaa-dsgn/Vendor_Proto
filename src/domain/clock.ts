import { isAfterOrEqual, logDemo, notify } from './core';
import type { World } from './types';

/**
 * Server-side expiry sweep, run whenever the mock server clock moves.
 * Mutates the given (already drafted) world.
 * - Unanswered offers past their response deadline become `expired`.
 * - A round past expiry with nobody interested expires (demo-only "No vendor available").
 *   A round with interested vendors stays open for selection.
 */
export function sweepExpiry(w: World) {
  for (const o of w.offers) {
    if ((o.status === 'delivered' || o.status === 'viewed') && isAfterOrEqual(w.clock, o.responseDeadlineISO)) {
      o.status = 'expired';
      o.version += 1;
      notify(w, o.recipientVendorId, 'offer_expired', 'Offer expired', `${o.ref} is no longer open for responses.`, `/offers/${o.id}`);
    }
  }
  for (const r of w.rounds) {
    if (r.status !== 'open' || !isAfterOrEqual(w.clock, r.expiresAt)) continue;
    const interested = w.offers.some((o) => o.roundId === r.id && o.status === 'interested');
    if (!interested) {
      r.status = 'expired';
      logDemo(w, `${r.template.ref}: round expired with no interested vendor. Ops exception: start a backup round (demo only).`);
    }
  }
}
