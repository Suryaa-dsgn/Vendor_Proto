/**
 * /work/:jobId/messages: job-specific conversation with Arth Operations.
 * A message counts as sent only after the (mock) server receives it. Unsent messages stay
 * on the device with "Not sent. Try again"; a retry reuses the same id, so it cannot duplicate.
 */
import * as React from 'react';
import { Link } from 'react-router-dom';
import { Check, Checks, CircleNotch, Info, PaperPlaneRight, Phone, WarningCircle } from '@phosphor-icons/react';
import { useApi, useWorld } from '@/app/store-context';
import { QUICK_REPLIES, QUICK_REPLY_ORDER, MESSAGE_MAX, canMessage, deliveryState, structuredHint } from '@/domain/messaging';
import { isRevokedJob } from '@/domain/transitions';
import { ISSUE_LABELS } from '@/domain/vendorService';
import type { IssueCode, QuickReplyCode, VendorJob } from '@/domain/types';
import { formatDayTime } from '@/lib/format';
import { t } from '@/lib/strings';
import { cn, newRequestKey } from '@/lib/utils';
import { CommandError, NetworkError } from '@/mock/server';
import { Button } from '@/components/ui/button';
import { Card, Label, Textarea } from '@/components/ui/primitives';
import { DetailHeader, Notice } from '@/components/patterns';
import { JobNotFound, useOwnJob } from '../jobs/JobDetailPage';
import { JobHelpSheet } from './ContactArth';

interface Outgoing {
  clientId: string;
  text: string;
  quickReply?: QuickReplyCode;
  status: 'sending' | 'failed';
  error?: string;
}

/** Drafts survive leaving the app (e.g. to the phone dialer) for this browser tab only. */
const draftKey = (jobId: string) => `arth-vendor:msg-draft:${jobId}`;
function readDraft(jobId: string) {
  try {
    return sessionStorage.getItem(draftKey(jobId)) ?? '';
  } catch {
    return '';
  }
}
function writeDraft(jobId: string, text: string) {
  try {
    if (text) sessionStorage.setItem(draftKey(jobId), text);
    else sessionStorage.removeItem(draftKey(jobId));
  } catch {
    /* storage blocked: draft lives in memory only */
  }
}

export function ConversationPage() {
  const job = useOwnJob();
  if (!job) return <JobNotFound />;
  return <Conversation job={job} />;
}

function Conversation({ job }: { job: VendorJob }) {
  const api = useApi();
  const clock = useWorld((w) => w.clock);
  const [text, setText] = React.useState(() => readDraft(job.id));
  const [outbox, setOutbox] = React.useState<Outgoing[]>([]);
  const [rejected, setRejected] = React.useState<string | null>(null);
  const [callOpen, setCallOpen] = React.useState(false);
  const endRef = React.useRef<HTMLDivElement>(null);
  const back = `/work/${job.id}`;
  const messages = job.conversation.messages;
  const writable = canMessage(job);

  React.useEffect(() => writeDraft(job.id, text), [job.id, text]);

  // Opening (and staying on) the conversation marks Arth's messages as read.
  const lastId = messages.at(-1)?.id;
  React.useEffect(() => {
    if (isRevokedJob(job.status)) return;
    api.markConversationRead(job.id).catch(() => {
      /* offline: stays unread, nothing else depends on it */
    });
  }, [api, job.id, job.status, lastId]);

  // A message the server already has (e.g. its acknowledgement was lost) leaves the outbox.
  const serverIds = React.useMemo(() => new Set(messages.map((m) => m.clientId).filter(Boolean)), [messages]);
  const pending = outbox.filter((o) => !serverIds.has(o.clientId));

  React.useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: 'end' });
  }, [messages.length, pending.length]);

  async function deliver(o: Outgoing) {
    setOutbox((list) => list.map((x) => (x.clientId === o.clientId ? { ...x, status: 'sending', error: undefined } : x)));
    try {
      await api.sendJobMessage(o.clientId, job.id, o.text, o.quickReply);
      setOutbox((list) => list.filter((x) => x.clientId !== o.clientId));
    } catch (e) {
      if (e instanceof NetworkError) {
        setOutbox((list) => list.map((x) => (x.clientId === o.clientId ? { ...x, status: 'failed', error: e.message } : x)));
      } else {
        // Rejected (job closed, too long...): it will never be accepted, so take it out and say why.
        setOutbox((list) => list.filter((x) => x.clientId !== o.clientId));
        setRejected(e instanceof CommandError || e instanceof Error ? e.message : 'Message not sent.');
      }
    }
  }

  function send(body: string, quickReply?: QuickReplyCode) {
    const clean = body.trim();
    if (!clean) return;
    setRejected(null);
    const o: Outgoing = { clientId: newRequestKey(), text: clean, quickReply, status: 'sending' };
    setOutbox((list) => [...list, o]);
    if (!quickReply) setText('');
    void deliver(o);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    // Desktop: Enter sends, Shift+Enter adds a line. Touch keyboards keep Enter as a new line.
    const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
    if (e.key === 'Enter' && !e.shiftKey && !coarse) {
      e.preventDefault();
      send(text);
    }
  }

  if (isRevokedJob(job.status)) {
    return (
      <div>
        <DetailHeader title={t('comm.title')} eyebrow={job.ref} backTo="/work" backLabel="Back to My work" />
        <Notice icon={Info}>{t('comm.revoked')}</Notice>
      </div>
    );
  }

  // The newest vendor message that maps to a structured request gets one helpful pointer.
  const lastVendor = [...messages].reverse().find((m) => m.from === 'vendor');
  const recent = !!lastVendor && messages.indexOf(lastVendor) >= messages.length - 2;
  const suggested = writable && lastVendor && recent ? structuredHint(lastVendor.text, lastVendor.quickReply) : undefined;
  // Already reported? Then no pointer.
  const hint: IssueCode | undefined = suggested && !job.issues.some((i) => i.code === suggested && i.status !== 'resolved') ? suggested : undefined;
  const draftHint = writable && text.trim() ? structuredHint(text) : undefined;
  const lastVendorIdx = messages.map((m) => m.from).lastIndexOf('vendor');

  return (
    <div>
      <DetailHeader
        title={t('comm.title')}
        eyebrow={`${job.ref} · ${job.serviceLabel}`}
        backTo={back}
        backLabel="Back to job"
        right={
          <Button variant="ghost" size="sm" className="shrink-0 text-muted-foreground" onClick={() => setCallOpen(true)}>
            <Phone size={18} aria-hidden /> {t('comm.call')}
          </Button>
        }
      />

      <p className="mb-4 flex gap-2 text-label text-muted-foreground">
        <Info size={18} className="mt-px shrink-0" aria-hidden />
        {t('comm.rule')}
      </p>

      <Card>
        {messages.length === 0 && pending.length === 0 ? (
          <p className="py-6 text-center text-body text-muted-foreground">{t('comm.empty')}</p>
        ) : (
          <ol className="space-y-3" role="log" aria-label="Messages" aria-live="polite">
            {messages.map((m, i) => (
              <li key={m.id} className={cn('flex flex-col', m.from === 'vendor' ? 'items-end' : 'items-start')}>
                <div
                  className={cn(
                    'max-w-[85%] break-words rounded-[16px] px-3.5 py-2.5',
                    m.from === 'vendor' ? 'rounded-br-[6px] bg-primary text-primary-foreground' : 'rounded-bl-[6px] bg-surface',
                  )}
                >
                  <p className={cn('text-[12px] font-semibold', m.from === 'vendor' ? 'text-primary-foreground/80' : 'text-muted-foreground')}>
                    {m.author} · <time dateTime={m.at}>{formatDayTime(m.at, clock)}</time>
                  </p>
                  <p className="mt-0.5 whitespace-pre-wrap text-body">{m.text}</p>
                </div>
                {m.from === 'vendor' && i === lastVendorIdx && <Delivery state={deliveryState(job, m)} />}
              </li>
            ))}
            {pending.map((o) => (
              <li key={o.clientId} className="flex flex-col items-end" data-testid="outgoing">
                <div className={cn('max-w-[85%] break-words rounded-[16px] rounded-br-[6px] px-3.5 py-2.5', o.status === 'failed' ? 'border border-destructive/40 bg-background' : 'bg-primary/70 text-primary-foreground')}>
                  <p className="whitespace-pre-wrap text-body">{o.text}</p>
                </div>
                {o.status === 'sending' ? (
                  <Delivery state="sending" />
                ) : (
                  <p className="mt-1 flex flex-wrap items-center justify-end gap-x-2 text-[13px] text-destructive" role="alert">
                    <WarningCircle size={16} aria-hidden /> {t('comm.failed')}
                    <Button variant="link" size="sm" className="min-h-11 text-destructive" onClick={() => deliver(o)}>
                      {t('comm.retry')}
                    </Button>
                  </p>
                )}
              </li>
            ))}
          </ol>
        )}
        <div ref={endRef} />
      </Card>

      {hint && <IssuePointer jobId={job.id} code={hint} text={hint === 'extra_fee_requested' ? t('comm.feeHint') : t('comm.issueHint')} />}

      {rejected && (
        <Notice tone="danger" icon={WarningCircle} className="mt-4" live="assertive">
          {rejected}
        </Notice>
      )}

      {writable ? (
        <Card className="mt-4">
          <p className="mb-2 text-label font-medium text-muted-foreground" id="quick-h">
            {t('comm.quick')}
          </p>
          {/* One scrollable row on phones keeps the text box close; wraps on wider screens. */}
          <div className="-mx-1 mb-4 flex gap-2 overflow-x-auto px-1 pb-1 sm:flex-wrap sm:overflow-visible" role="group" aria-labelledby="quick-h">
            {QUICK_REPLY_ORDER.map((q) => (
              <Button key={q} size="sm" variant="secondary" className="shrink-0" onClick={() => send(QUICK_REPLIES[q].text, q)}>
                {QUICK_REPLIES[q].label}
              </Button>
            ))}
          </div>
          <Label htmlFor="msg">{t('comm.label')}</Label>
          <div className="flex gap-2">
            <Textarea
              id="msg"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder={t('comm.placeholder')}
              className="min-h-12 flex-1"
              rows={2}
              maxLength={MESSAGE_MAX}
            />
            <Button size="icon" className="h-12 w-12 shrink-0 self-end rounded-btn" onClick={() => send(text)} aria-label={t('comm.send')} disabled={!text.trim()}>
              <PaperPlaneRight size={20} />
            </Button>
          </div>
          {draftHint && !hint && <IssuePointer jobId={job.id} code={draftHint} text={t('comm.feeHint')} compact />}
          <p className="mt-3 text-label text-muted-foreground">{t('comm.onlyArth')}</p>
        </Card>
      ) : (
        <Notice icon={Info} className="mt-4">
          {t('comm.closed')}
        </Notice>
      )}

      <JobHelpSheet job={job} open={callOpen} onOpenChange={setCallOpen} initialView="call" />
    </div>
  );
}

function Delivery({ state }: { state: 'sending' | 'sent' | 'seen' }) {
  const I = state === 'sending' ? CircleNotch : state === 'seen' ? Checks : Check;
  return (
    <p className="mt-1 flex items-center gap-1 text-[12px] text-muted-foreground" data-testid="delivery">
      <I size={14} className={cn(state === 'sending' && 'animate-spin', state === 'seen' && 'text-primary')} aria-hidden />
      {state === 'sending' ? t('comm.sending') : state === 'seen' ? t('comm.seen') : t('comm.sent')}
    </p>
  );
}

function IssuePointer({ jobId, code, text, compact }: { jobId: string; code: IssueCode; text: string; compact?: boolean }) {
  const action = (
    <Button asChild size="sm" variant="secondary">
      <Link to={`/work/${jobId}/issue/new?code=${code}`}>Report: {ISSUE_LABELS[code]}</Link>
    </Button>
  );
  if (compact) {
    return (
      <div className="mt-3 flex flex-wrap items-center gap-2 text-label">
        <span className="text-muted-foreground">{text}</span>
        {action}
      </div>
    );
  }
  return (
    <Notice tone="warning" icon={Info} className="mt-4" action={action}>
      {text}
    </Notice>
  );
}
