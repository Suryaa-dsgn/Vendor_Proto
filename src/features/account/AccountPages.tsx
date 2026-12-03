import * as React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BellRinging, CaretRight, ChatCircleText, ChatsCircle, Globe, Lifebuoy, MapPin, Phone, PhoneSlash, Question, SignOut, Wrench } from '@phosphor-icons/react';
import { useStore, useWorld } from '@/app/store-context';
import { selectJobsForVendor, selectVendorProfile } from '@/domain/selectors';
import { ISSUE_LABELS } from '@/domain/vendorService';
import { formatDayTime } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { Badge, Card } from '@/components/ui/primitives';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { DetailHeader, EmptyState, Notice } from '@/components/patterns';
import { ISSUE_STATUS_LABEL } from '../jobs/JobDetailPage';
import { PageTitle } from '../shared/SplitView';
import { CallArthSheet } from '../communication/ContactArth';
import { conversationVisible, unreadCount } from '@/domain/messaging';
import { supportLine } from '@/app/support';
import { t } from '@/lib/strings';

type PushState = 'unknown' | 'unsupported' | 'granted' | 'denied' | 'default';

function usePushState(): [PushState, () => void] {
  const supported = typeof window !== 'undefined' && 'Notification' in window;
  const [state, setState] = React.useState<PushState>(supported ? (Notification.permission as PushState) : 'unsupported');
  const request = async () => {
    if (!supported) return setState('unsupported');
    try {
      setState((await Notification.requestPermission()) as PushState);
    } catch {
      setState('denied');
    }
  };
  return [state, request];
}

function Row({ icon: I, label, value, to }: { icon: React.ElementType; label: string; value?: React.ReactNode; to?: string }) {
  const inner = (
    <>
      <I size={22} className="shrink-0 text-muted-foreground" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{label}</span>
        {value && <span className="block break-words text-label text-muted-foreground">{value}</span>}
      </span>
      {to && <CaretRight size={18} className="shrink-0 text-muted-foreground" aria-hidden />}
    </>
  );
  return to ? (
    <Link to={to} className="flex min-h-14 items-center gap-3 py-3 hover:text-primary">
      {inner}
    </Link>
  ) : (
    <div className="flex min-h-14 items-center gap-3 py-3">{inner}</div>
  );
}

export function AccountPage() {
  const store = useStore();
  const navigate = useNavigate();
  const profile = useWorld((w) => selectVendorProfile(w, w.activeVendorId));
  const [push, requestPush] = usePushState();
  const [signOutOpen, setSignOutOpen] = React.useState(false);
  if (!profile) return null;

  const pushText: Record<PushState, string> = {
    unknown: '',
    unsupported: "This browser doesn't support phone notifications. Everything still shows in Notifications.",
    granted: 'On. You will also see everything in Notifications.',
    denied: 'Blocked in browser settings. That is fine: everything still shows in Notifications.',
    default: 'Optional. Everything always shows in Notifications too.',
  };

  return (
    <div className="max-w-[720px]">
      <PageTitle title="Account" />
      <Card className="flex items-center gap-4">
        <span aria-hidden className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-primary-soft text-[22px] font-semibold text-primary">
          {profile.name[0]}
        </span>
        <div className="min-w-0">
          <p className="text-[19px] font-semibold">{profile.name}</p>
          <p className="text-body text-muted-foreground">{profile.displayRole} · fictional demo profile</p>
        </div>
      </Card>

      <Card className="mt-4 py-1 sm:py-1">
        <div className="divide-y divide-border">
          <Row icon={Wrench} label="Services" value={profile.specialties.join(', ')} />
          <Row icon={MapPin} label="Areas" value={profile.areas.join(', ')} />
          <Row icon={Globe} label="App language" value="English. Kannada needs human-verified translation and is not in this prototype." />
        </div>
      </Card>

      <Card className="mt-4">
        <div className="flex items-start gap-3">
          <BellRinging size={22} className="mt-0.5 shrink-0 text-muted-foreground" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="font-medium">Phone notifications</p>
            <p className="text-label text-muted-foreground" aria-live="polite">
              {pushText[push]}
            </p>
            {(push === 'default' || push === 'unknown') && (
              <Button variant="secondary" size="sm" className="mt-3" onClick={requestPush}>
                Turn on (optional)
              </Button>
            )}
          </div>
        </div>
      </Card>

      <Card className="mt-4 py-1 sm:py-1">
        <div className="divide-y divide-border">
          <Row icon={Lifebuoy} label="Help and my requests" value="Messages, calling Arth, problems you reported" to="/account/help" />
        </div>
      </Card>

      <Notice className="mt-4" icon={Question}>
        Payouts and settlement history are not part of this prototype. Each job shows only its agreed sample payout.
      </Notice>

      <Button variant="secondary" size="lg" block className="mt-6" onClick={() => setSignOutOpen(true)}>
        <SignOut size={20} aria-hidden /> Sign out
      </Button>

      <Sheet open={signOutOpen} onOpenChange={setSignOutOpen}>
        <SheetContent title="Sign out?" description="This is a demo sign-out. Your demo data stays on this device.">
          <div className="flex flex-col gap-2 sm:flex-row-reverse">
            <Button
              size="lg"
              className="flex-1"
              onClick={() => {
                store.setWorld({ ...store.getSnapshot(), signedIn: false });
                navigate('/welcome');
              }}
            >
              Sign out
            </Button>
            <Button size="lg" variant="secondary" className="flex-1" onClick={() => setSignOutOpen(false)}>
              Cancel
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

const FAQ = [
  {
    q: "I said I'm available. Is the job mine?",
    a: 'Not yet. Arth confirms one vendor per job. You will see "Job confirmed" in Offers, My work and Notifications if it is yours.',
  },
  { q: 'The office is closed or the record is missing.', a: 'Open the job and tap Report a problem. You keep the job while Arth decides the next step.' },
  { q: 'The office asked for an extra fee.', a: 'Report "Extra fee requested" with the amount. Do not pay until Arth approves it in the app.' },
  { q: 'Arth asked me to change my photos.', a: 'Open the job and tap Fix now. The reason tells you exactly which page to retake.' },
  { q: 'When is the job finished?', a: 'After Arth receives the original documents and closes the job. Reporting the handover is not the last step.' },
];

export function HelpPage() {
  const clock = useWorld((w) => w.clock);
  const requests = useWorld((w) =>
    selectJobsForVendor(w, w.activeVendorId)
      .flatMap((j) => j.issues.map((i) => ({ job: j, issue: i })))
      .sort((a, b) => b.issue.createdAt.localeCompare(a.issue.createdAt)),
  );
  const conversations = useWorld((w) =>
    selectJobsForVendor(w, w.activeVendorId)
      .filter((j) => conversationVisible(j) && j.conversation.messages.length > 0)
      .sort((a, b) => (b.conversation.messages.at(-1)!.at).localeCompare(a.conversation.messages.at(-1)!.at)),
  );
  const [callOpen, setCallOpen] = React.useState(false);
  const line = supportLine();
  return (
    <div className="max-w-[720px]">
      <DetailHeader title="Help" backTo="/account" backLabel="Back to account" />
      <h2 className="mb-3 text-[16px] font-semibold">Messages with Arth</h2>
      {conversations.length === 0 ? (
        <EmptyState icon={ChatsCircle} title="No messages yet" body="To message Arth about a job, open the job and tap Help." />
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-card border border-border">
          {conversations.map((j) => {
            const last = j.conversation.messages.at(-1)!;
            const n = unreadCount(j);
            return (
              <li key={j.id}>
                <Link to={`/work/${j.id}/messages`} className="flex min-h-14 items-center gap-3 p-4 hover:bg-surface">
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">
                      {j.ref} · {j.serviceLabel}
                    </span>
                    <span className="block truncate text-label text-muted-foreground">
                      {last.from === 'arth' ? 'Arth: ' : 'You: '}
                      {last.text}
                    </span>
                  </span>
                  {n > 0 ? <Badge tone="primary">{n} new</Badge> : <span className="text-label text-muted-foreground">{formatDayTime(last.at, clock)}</span>}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <button
        type="button"
        onClick={() => setCallOpen(true)}
        className="mt-3 flex min-h-14 w-full items-center gap-3 rounded-card border border-border p-4 text-left hover:bg-surface"
      >
        {line.status === 'configured' ? <Phone size={22} className="text-primary" aria-hidden /> : <PhoneSlash size={22} className="text-muted-foreground" aria-hidden />}
        <span className="min-w-0 flex-1">
          <span className="block font-medium">{t('comm.call')}</span>
          <span className="text-label text-muted-foreground">{line.status === 'configured' ? t('comm.callMeta') : t('comm.callMetaOff')}</span>
        </span>
        <CaretRight size={18} className="text-muted-foreground" aria-hidden />
      </button>
      <CallArthSheet open={callOpen} onOpenChange={setCallOpen} />

      <h2 className="mb-3 mt-8 text-[16px] font-semibold">My requests to Arth</h2>
      {requests.length === 0 ? (
        <EmptyState icon={ChatCircleText} title="No requests yet" body="If something goes wrong in a job, use Report a problem inside that job." />
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-card border border-border">
          {requests.map(({ job, issue }) => (
            <li key={issue.id}>
              <Link to={`/work/${job.id}/issues/${issue.id}`} className="flex min-h-14 items-center gap-3 p-4 hover:bg-surface">
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{ISSUE_LABELS[issue.code]}</span>
                  <span className="text-label text-muted-foreground">
                    {job.ref} · {formatDayTime(issue.createdAt, clock)}
                  </span>
                </span>
                <Badge tone={ISSUE_STATUS_LABEL[issue.status].tone}>{ISSUE_STATUS_LABEL[issue.status].label}</Badge>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <h2 className="mb-3 mt-8 text-[16px] font-semibold">Common questions</h2>
      <div className="divide-y divide-border rounded-card border border-border">
        {FAQ.map((f) => (
          <details key={f.q} className="group px-4">
            <summary className="flex min-h-14 cursor-pointer items-center gap-3 font-medium">
              <span className="flex-1">{f.q}</span>
              <CaretRight size={18} className="shrink-0 transition-transform group-open:rotate-90" aria-hidden />
            </summary>
            <p className="pb-4 text-body text-muted-foreground">{f.a}</p>
          </details>
        ))}
      </div>
      <p className="mt-6 text-label text-muted-foreground">Support happens inside this app: messages, problem reports and approvals. Call Arth only opens your phone's dialer. There are no chat-app or text-message channels.</p>
    </div>
  );
}
