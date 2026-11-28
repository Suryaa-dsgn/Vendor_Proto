import type { AppNotification, ErrorCode, NotificationKind, Result, VendorJob, World } from './types';

export const ok = <T>(world: World, value: T): Result<T> => ({ ok: true, world, value });
export const fail = <T = never>(code: ErrorCode, message: string): Result<T> => ({ ok: false, code, message });

/** Every command works on a copy, so a failed command never leaves partial state. */
export const draft = (w: World): World => structuredClone(w);

export function nextId(w: World, prefix: string): string {
  w.seq += 1;
  return `${prefix}-${w.seq.toString().padStart(4, '0')}`;
}

export const ms = (iso: string) => new Date(iso).getTime();
export const isAfterOrEqual = (a: string, b: string) => ms(a) >= ms(b);
export const addMinutes = (iso: string, minutes: number) => new Date(ms(iso) + minutes * 60_000).toISOString();

export function notify(
  w: World,
  vendorId: string,
  kind: NotificationKind,
  title: string,
  body: string,
  link: string,
): AppNotification {
  const n: AppNotification = { id: nextId(w, 'N'), vendorId, kind, title, body, link, createdAt: w.clock, read: false };
  w.notifications.unshift(n);
  return n;
}

/** Demo panel log. Vendor selectors never read this. */
export function logDemo(w: World, text: string) {
  w.demoLog.unshift({ id: nextId(w, 'L'), at: w.clock, text });
}

export function jobEvent(w: World, job: VendorJob, text: string) {
  job.eventLog.unshift({ id: nextId(w, 'E'), at: w.clock, text });
}

/** Idempotency: returns true if this request key was already applied. */
export const alreadyProcessed = (w: World, requestId: string | undefined) =>
  !!requestId && Object.prototype.hasOwnProperty.call(w.processedRequests, requestId);

export function markProcessed(w: World, requestId: string | undefined) {
  if (requestId) w.processedRequests[requestId] = w.clock;
}
