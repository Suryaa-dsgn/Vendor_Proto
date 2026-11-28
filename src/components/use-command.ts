import * as React from 'react';
import { CommandError, NetworkError } from '@/mock/server';
import { newRequestKey } from '@/lib/utils';

export type CommandState =
  | { status: 'idle' }
  | { status: 'pending' }
  | { status: 'success' }
  | { status: 'error'; kind: 'network' | 'rejected'; message: string; code?: string };

/**
 * Runs one vendor intent against the mock server.
 * - Ignores taps while a request is in flight (duplicate-tap guard).
 * - Keeps the same idempotency key across retries after a network failure, so
 *   "Try again" can never double-submit; a new key is made after success or a rejection.
 */
export function useCommand<A extends unknown[], T>(fn: (requestId: string, ...args: A) => Promise<T>) {
  const [state, setState] = React.useState<CommandState>({ status: 'idle' });
  const inFlight = React.useRef(false);
  const key = React.useRef<string | null>(null);
  const fnRef = React.useRef(fn);
  fnRef.current = fn;

  const run = React.useCallback(async (...args: A): Promise<{ ok: true; value: T } | { ok: false }> => {
    if (inFlight.current) return { ok: false };
    inFlight.current = true;
    key.current ??= newRequestKey();
    setState({ status: 'pending' });
    try {
      const value = await fnRef.current(key.current, ...args);
      key.current = null;
      setState({ status: 'success' });
      return { ok: true, value };
    } catch (e) {
      if (e instanceof NetworkError) {
        setState({ status: 'error', kind: 'network', message: e.message });
      } else {
        key.current = null;
        setState({
          status: 'error',
          kind: 'rejected',
          message: e instanceof Error ? e.message : 'Something went wrong. Please try again.',
          code: e instanceof CommandError ? e.code : undefined,
        });
      }
      return { ok: false };
    } finally {
      inFlight.current = false;
    }
  }, []);

  const reset = React.useCallback(() => setState({ status: 'idle' }), []);
  return { run, state, pending: state.status === 'pending', reset };
}
