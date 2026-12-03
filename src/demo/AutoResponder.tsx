/**
 * DEMO ONLY. Simulates Arth Operations answering job messages:
 * shortly after a vendor message it is marked "Seen by Arth", then a canned reply arrives.
 * Rendered only when demo controls are enabled; production builds have no simulated replies.
 */
import * as React from 'react';
import { useStore } from '@/app/store-context';
import { OPS, opsMarkConversationRead, opsSendJobMessage, simulatedArthReply } from '@/mock/ops';
import { isTerminalJob } from '@/domain/transitions';

export const AUTO_SEEN_MS = 900;
export const AUTO_REPLY_MS = 2200;

export function AutoResponder() {
  const store = useStore();
  React.useEffect(() => {
    const timers = new Map<string, number[]>();
    const scheduled = new Set<string>();

    function check() {
      const w = store.getSnapshot();
      if (!w.autoReply) return;
      for (const job of w.jobs) {
        const last = job.conversation.messages.at(-1);
        if (!last || last.from !== 'vendor' || isTerminalJob(job.status) || scheduled.has(last.id)) continue;
        scheduled.add(last.id);
        const seen = window.setTimeout(() => {
          const r = opsMarkConversationRead(store.getSnapshot(), OPS, job.id);
          if (r.ok) store.setWorld(r.world);
        }, AUTO_SEEN_MS);
        const reply = window.setTimeout(() => {
          const now = store.getSnapshot();
          const j = now.jobs.find((x) => x.id === job.id);
          // Reply only to the newest vendor message; a newer one has its own timer.
          if (!now.autoReply || !j || j.conversation.messages.at(-1)?.id !== last.id) return;
          const text = simulatedArthReply(j);
          if (!text) return;
          const r = opsSendJobMessage(now, OPS, job.id, text);
          if (r.ok) store.setWorld(r.world);
        }, AUTO_REPLY_MS);
        timers.set(last.id, [seen, reply]);
      }
    }

    check();
    const unsub = store.subscribe(check);
    return () => {
      unsub();
      for (const ids of timers.values()) ids.forEach((t) => window.clearTimeout(t));
    };
  }, [store]);
  return null;
}
