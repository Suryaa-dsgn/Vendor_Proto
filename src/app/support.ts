/**
 * Arth business support line for "Call Arth".
 *
 * The number comes ONLY from build configuration (VITE_ARTH_SUPPORT_PHONE), set by Arth to an
 * approved business support line. It is never taken from job data, never a personal employee
 * number, and never invented: if it is missing or malformed, the app shows a labelled
 * "not set up" state instead of a callable link.
 */
export type SupportLine =
  | { status: 'configured'; tel: string; display: string; hours?: string }
  | { status: 'unconfigured'; reason: 'missing' | 'invalid' };

/** E.164: "+" then 8 to 15 digits, first digit not 0. Spaces, dashes and brackets are allowed in the config. */
const E164 = /^\+[1-9]\d{7,14}$/;

export function parseSupportLine(raw: string | undefined, hours?: string): SupportLine {
  const value = (raw ?? '').trim();
  if (!value) return { status: 'unconfigured', reason: 'missing' };
  const tel = value.replace(/[\s\-().]/g, '');
  if (!E164.test(tel)) return { status: 'unconfigured', reason: 'invalid' };
  return { status: 'configured', tel, display: value, hours: hours?.trim() || undefined };
}

/** Read at call time (not module load) so configuration can be swapped in tests. */
export function supportLine(): SupportLine {
  return parseSupportLine(import.meta.env.VITE_ARTH_SUPPORT_PHONE, import.meta.env.VITE_ARTH_SUPPORT_HOURS);
}

/**
 * Best guess whether a tel: link opens a phone dialer here. Desktop browsers may open a
 * calling app or nothing at all, so they also get the number to copy. This only shapes the
 * wording; the link works the same either way. Opening the dialer is not proof a call happened.
 */
export function likelyHasDialer(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  return coarse && /Android|iPhone|iPod|Mobile/i.test(navigator.userAgent);
}
