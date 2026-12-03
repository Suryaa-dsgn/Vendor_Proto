import * as React from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Camera, CheckCircle, Info, PaperPlaneRight, Trash, WarningCircle } from '@phosphor-icons/react';
import { useApi, useWorld } from '@/app/store-context';
import { ISSUE_LABELS } from '@/domain/vendorService';
import type { EvidenceFileMeta, IssueCode, IssueStatus, StepId } from '@/domain/types';
import { formatDayTime, formatINR } from '@/lib/format';
import { cn } from '@/lib/utils';
import { revokeFile } from '@/mock/previews';
import { Button } from '@/components/ui/button';
import { Badge, Card, Input, Label, Textarea } from '@/components/ui/primitives';
import { CommandErrorNotice, DetailHeader, EmptyState, Notice, PhotoThumb } from '@/components/patterns';
import { useCommand } from '@/components/use-command';
import { ISSUE_STATUS_LABEL, JobNotFound, useOwnJob } from '../jobs/JobDetailPage';
import { FieldCapture, PROBLEM_PHOTO } from '../proof/FieldCapture';

const CODES: IssueCode[] = ['office_closed', 'document_not_found', 'need_more_information', 'extra_fee_requested', 'cannot_finish_on_time', 'other'];

const DRAFTS = new Map<string, { code: IssueCode | null; note: string; fee: string }>();

export function NewIssuePage() {
  const job = useOwnJob();
  const api = useApi();
  const navigate = useNavigate();
  const key = job?.id ?? '';
  const saved = DRAFTS.get(key);
  const [params] = useSearchParams();
  // ?code= preselects the problem type (e.g. from a message about an extra fee).
  const linked = params.get('code') as IssueCode | null;
  const [code, setCode] = React.useState<IssueCode | null>(saved?.code ?? (linked && CODES.includes(linked) ? linked : null));
  const [note, setNote] = React.useState(saved?.note ?? '');
  const [fee, setFee] = React.useState(saved?.fee ?? '');
  const [photo, setPhoto] = React.useState<EvidenceFileMeta | undefined>();
  const [error, setError] = React.useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = React.useState(false);
  const cmd = useCommand(api.raiseIssue);

  React.useEffect(() => {
    if (key) DRAFTS.set(key, { code, note, fee });
  }, [key, code, note, fee]);

  if (!job || !job.approvedInstructionPacket) return <JobNotFound />;
  const back = `/work/${job.id}`;
  const stepParam = params.get('step') as StepId | null;
  const fromStep = stepParam ? job.steps.find((s) => s.id === stepParam) : undefined;
  if (['completed'].includes(job.status)) {
    return (
      <div>
        <DetailHeader title="Report a problem" backTo={back} backLabel="Back to job" />
        <Notice icon={Info}>This job is finished. For questions, use Help in Account.</Notice>
      </div>
    );
  }

  async function send() {
    if (!code) return setError('Choose what happened.');
    const amount = Number(fee);
    if (code === 'extra_fee_requested' && !(amount > 0)) return setError('Enter the fee amount the office asked for.');
    if (code === 'other' && !note.trim()) return setError('Add a short note so Arth understands.');
    setError(null);
    const r = await cmd.run(job!.id, { code, note, feeAmountINR: code === 'extra_fee_requested' ? amount : undefined, photo, stepId: fromStep?.id });
    if (r.ok) {
      DRAFTS.delete(key);
      toast.success('Sent to Arth', { description: 'Arth will reply here. You still own this job.' });
      navigate(typeof r.value === 'string' ? `${back}/issues/${r.value}` : back);
    }
  }

  return (
    <div>
      <DetailHeader title="Report a problem" eyebrow={`${job.ref} · ${job.serviceLabel}`} backTo={back} backLabel="Back to job" />
      {fromStep && <p className="mb-3 px-1 text-body text-muted-foreground">About the step: <span className="font-semibold text-foreground">{fromStep.label}</span></p>}
      <Card>
        <fieldset>
          <legend className="mb-3 text-[16px] font-semibold">What happened?</legend>
          <div className="grid grid-cols-1 gap-2 xs:grid-cols-2">
            {CODES.map((c) => (
              <label
                key={c}
                className={cn(
                  'flex min-h-12 cursor-pointer items-center rounded-btn border px-4 text-[15px] font-medium',
                  code === c ? 'border-primary bg-primary-soft text-primary' : 'border-[var(--border-strong)] hover:bg-surface',
                )}
              >
                <input type="radio" name="issue" className="sr-only" checked={code === c} onChange={() => setCode(c)} />
                {ISSUE_LABELS[c]}
              </label>
            ))}
          </div>
        </fieldset>

        {code === 'extra_fee_requested' && (
          <div className="mt-5">
            <Label htmlFor="fee">Amount the office asked for (₹)</Label>
            <Input id="fee" inputMode="numeric" pattern="[0-9]*" value={fee} onChange={(e) => setFee(e.target.value.replace(/[^0-9]/g, ''))} placeholder="e.g. 120" />
            <Notice tone="warning" icon={WarningCircle} className="mt-3">
              Don't pay yet. Arth must approve the fee first. Approved fees are handled separately from your payout.
            </Notice>
          </div>
        )}

        <div className="mt-5">
          <Label htmlFor="note">Note {code === 'other' ? '' : '(optional)'}</Label>
          <Textarea id="note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="What did the office say?" maxLength={500} />
        </div>

        <div className="mt-4">
          {photo ? (
            <div className="flex items-center gap-3 rounded-[12px] border border-border p-2">
              <PhotoThumb file={photo} className="h-[64px] w-[48px]" />
              <span className="min-w-0 flex-1 truncate text-body">Photo added</span>
              <button type="button" className="inline-flex h-11 w-11 items-center justify-center rounded-full text-destructive hover:bg-destructive-soft" aria-label="Remove photo" onClick={() => { revokeFile(photo.id); setPhoto(undefined); }}>
                <Trash size={18} />
              </button>
            </div>
          ) : (
            <Button variant="secondary" onClick={() => setCameraOpen(true)}>
              <Camera size={18} aria-hidden /> Take a photo (optional)
            </Button>
          )}
        </div>

        {error && (
          <Notice tone="warning" icon={WarningCircle} className="mt-4" live="assertive">
            {error}
          </Notice>
        )}
        <CommandErrorNotice state={cmd.state} onRetry={send} className="mt-4" />
        <Button size="lg" block className="mt-5" onClick={send} loading={cmd.pending}>
          Send to Arth
        </Button>
        <p className="mt-2 text-center text-label text-muted-foreground">Arth usually replies in the app during office hours.</p>
      </Card>
      {cameraOpen && (
        <FieldCapture
          title="Photo of the problem"
          verification={PROBLEM_PHOTO}
          slots={[{ label: 'Photo of the problem' }]}
          submitLabel="Use this photo"
          onSubmit={(c) => {
            setPhoto(c.photos[0]);
            setCameraOpen(false);
            return true;
          }}
          onClose={() => setCameraOpen(false)}
        />
      )}
    </div>
  );
}

const STATUS_STEPS: IssueStatus[] = ['sent', 'under_review', 'response_received', 'resolved'];

export function IssueThreadPage() {
  const job = useOwnJob();
  const { issueId } = useParams();
  const api = useApi();
  const clock = useWorld((w) => w.clock);
  const [text, setText] = React.useState('');
  const cmd = useCommand(api.replyToIssue);
  const lastText = React.useRef('');

  if (!job) return <JobNotFound />;
  const back = `/work/${job.id}`;
  const issue = job.issues.find((i) => i.id === issueId);
  if (!issue) {
    return (
      <div>
        <DetailHeader title="Request not found" backTo={back} backLabel="Back to job" />
        <EmptyState icon={Info} title="We couldn't find this request" action={<Button asChild variant="secondary"><Link to={back}>Back to job</Link></Button>} />
      </div>
    );
  }
  const idx = STATUS_STEPS.indexOf(issue.status);

  async function reply(t: string) {
    if (!t.trim()) return;
    lastText.current = t;
    const r = await cmd.run(job!.id, issue!.id, t);
    if (r.ok) {
      setText('');
      toast.success('Message sent');
    }
  }

  return (
    <div>
      <DetailHeader title={ISSUE_LABELS[issue.code]} eyebrow={`${issue.ref} · ${job.ref}`} backTo={back} backLabel="Back to job" />

      <ol className="mb-4 grid grid-cols-4 gap-1" aria-label="Request status">
        {STATUS_STEPS.map((s, i) => (
          <li key={s} className="min-w-0">
            <span className={cn('block h-1.5 rounded-full', i <= idx ? 'bg-primary' : 'bg-border')} aria-hidden />
            <span className={cn('mt-1.5 block text-[12px] leading-tight sm:text-label', i === idx ? 'font-semibold text-foreground' : 'text-muted-foreground')}>
              {ISSUE_STATUS_LABEL[s].label}
              {i === idx && <span className="sr-only"> (current)</span>}
            </span>
          </li>
        ))}
      </ol>

      {issue.fee && (
        <Card className="mb-4">
          <p className="flex flex-wrap items-center gap-2 font-medium">
            Extra fee: {formatINR(issue.fee.amountINR)}
            <Badge tone={issue.fee.decision === 'approved' ? 'success' : issue.fee.decision === 'declined' ? 'danger' : 'warning'}>
              {issue.fee.decision === 'pending' ? 'Needs Arth approval' : issue.fee.decision === 'approved' ? 'Approved by Arth' : 'Not approved'}
            </Badge>
          </p>
          <p className="mt-1 text-label text-muted-foreground">
            {issue.fee.decision === 'pending' ? "Don't pay until Arth approves." : 'Kept separate from your agreed payout.'}
          </p>
        </Card>
      )}

      <Card>
        <ul className="space-y-3" aria-label="Messages">
          {issue.messages.map((m) => (
            <li key={m.id} className={cn('flex', m.from === 'vendor' ? 'justify-end' : 'justify-start')}>
              <div className={cn('max-w-[85%] rounded-[14px] px-3.5 py-2.5', m.from === 'vendor' ? 'bg-primary text-primary-foreground' : 'bg-surface')}>
                <p className={cn('text-[12px] font-semibold', m.from === 'vendor' ? 'text-primary-foreground/80' : 'text-muted-foreground')}>
                  {m.author} · {formatDayTime(m.at, clock)}
                </p>
                <p className="mt-0.5 whitespace-pre-wrap text-body">{m.text}</p>
              </div>
            </li>
          ))}
        </ul>
        {issue.photo && (
          <div className="mt-3">
            <PhotoThumb file={issue.photo} className="h-[96px] w-[72px]" />
          </div>
        )}
      </Card>

      {issue.status === 'resolved' ? (
        <Notice tone="success" icon={CheckCircle} className="mt-4" title="Resolved">
          Report a new problem from the job page if anything else comes up.
        </Notice>
      ) : (
        <Card className="mt-4">
          <div className="mb-3 flex flex-wrap gap-2">
            {['Okay, thank you', 'I am still at the office', 'I will try again tomorrow'].map((q) => (
              <Button key={q} size="sm" variant="secondary" onClick={() => reply(q)} disabled={cmd.pending}>
                {q}
              </Button>
            ))}
          </div>
          <Label htmlFor="reply">Message to Arth</Label>
          <div className="flex gap-2">
            <Textarea id="reply" value={text} onChange={(e) => setText(e.target.value)} className="min-h-12 flex-1" rows={2} maxLength={500} />
            <Button size="icon" className="h-12 w-12 shrink-0 self-end rounded-btn" onClick={() => reply(text)} loading={cmd.pending} loadingText="" aria-label="Send message" disabled={!text.trim()}>
              <PaperPlaneRight size={20} />
            </Button>
          </div>
          <CommandErrorNotice state={cmd.state} onRetry={() => reply(lastText.current)} className="mt-3" />
        </Card>
      )}
    </div>
  );
}
