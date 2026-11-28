import * as React from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Camera, HandWaving, Tray } from '@phosphor-icons/react';
import { useStore, useWorld } from '@/app/store-context';
import { Wordmark } from '@/app/AppShell';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/primitives';
import { cn } from '@/lib/utils';

const SLIDES = [
  { icon: Tray, title: 'Respond to offers', body: 'Arth sends offers only to you. Tap "I\'m available" or "Not available". We confirm here if the job is yours.' },
  { icon: Camera, title: 'Finish work and send photos', body: 'Follow the steps, send clear photos for Arth review, then hand over the originals. No calls needed.' },
];

export function WelcomePage() {
  const store = useStore();
  const navigate = useNavigate();
  const signedIn = useWorld((w) => w.signedIn);
  const [stage, setStage] = React.useState<'signin' | 0 | 1>('signin');
  const [lang, setLang] = React.useState('en');

  if (signedIn && stage === 'signin') return <Navigate to="/work" replace />;

  const finish = () => {
    store.setWorld({ ...store.getSnapshot(), signedIn: true, onboarded: true });
    navigate('/work', { replace: true });
  };

  return (
    <div className="flex min-h-dvh flex-col bg-background px-5 pb-[calc(24px+var(--safe-bottom))] pt-6">
      <div className="mx-auto flex w-full max-w-[420px] flex-1 flex-col">
        <Wordmark />
        {stage === 'signin' ? (
          <>
            <div className="mt-[12vh]">
              <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-primary-soft text-primary">
                <HandWaving size={26} weight="duotone" aria-hidden />
              </span>
              <h1 className="mt-4 text-[30px] font-semibold leading-tight tracking-[-0.02em]">Your work, all in one place.</h1>
              <p className="mt-2 text-[16px] text-muted-foreground">Offers, confirmed jobs, photos for review and handover. All inside this app.</p>
            </div>
            <div className="mt-8">
              <Label htmlFor="lang">Language</Label>
              <select id="lang" value={lang} onChange={(e) => setLang(e.target.value)} className="h-12 w-full rounded-[10px] border border-[var(--border-strong)] bg-background px-3 text-[16px]">
                <option value="en">English</option>
                <option value="kn" disabled>
                  ಕನ್ನಡ Kannada (needs verified translation)
                </option>
              </select>
            </div>
            <div className="mt-auto pt-10">
              <Button size="lg" block onClick={() => setStage(store.getSnapshot().onboarded ? (finish(), 'signin') : 0)}>
                Continue as Ravi (demo vendor)
              </Button>
              <p className="mt-3 text-center text-label text-muted-foreground">
                Demo sign-in with a fictional vendor. Real sign-in (for example OTP) is not part of this prototype.
              </p>
            </div>
          </>
        ) : (
          <>
            <div className="mt-[12vh]">
              {(() => {
                const s = SLIDES[stage];
                return (
                  <div key={stage} className="animate-fade-up">
                    <span className="inline-flex h-14 w-14 items-center justify-center rounded-[16px] bg-primary-soft text-primary">
                      <s.icon size={30} weight="duotone" aria-hidden />
                    </span>
                    <p className="mt-4 text-label text-muted-foreground">
                      Step {stage + 1} of {SLIDES.length}
                    </p>
                    <h1 className="mt-1 text-[28px] font-semibold leading-tight tracking-[-0.02em]">{s.title}</h1>
                    <p className="mt-2 text-[16px] text-muted-foreground">{s.body}</p>
                  </div>
                );
              })()}
              <div className="mt-6 flex gap-1.5" aria-hidden>
                {SLIDES.map((_, i) => (
                  <span key={i} className={cn('h-1.5 rounded-full transition-all', i === stage ? 'w-6 bg-primary' : 'w-1.5 bg-border')} />
                ))}
              </div>
            </div>
            <div className="mt-auto flex gap-3 pt-10">
              <Button variant="ghost" size="lg" onClick={finish}>
                Skip
              </Button>
              <Button size="lg" className="flex-1" onClick={() => (stage === 0 ? setStage(1) : finish())}>
                {stage === 0 ? 'Next' : 'Get started'}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
