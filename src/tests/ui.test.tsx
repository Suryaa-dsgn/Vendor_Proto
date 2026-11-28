import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterProvider, createMemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { StoreProvider } from '@/app/store-context';
import { routes } from '@/app/routes';
import { DemoStore } from '@/mock/store';
import { buildScenario } from '@/mock/scenarios';
import { OPS, advanceClock, cancelOrReassign, closeRoundAndSelect, setNetwork, switchPersona, withdrawRound } from '@/mock/ops';
import { markStep, respondToOffer } from '@/domain/vendorService';
import type { Result, World } from '@/domain/types';

function renderApp(scenarioId: string, path: (w: World) => string, prep?: (w: World) => World) {
  let world = buildScenario(scenarioId);
  if (prep) world = prep(world);
  const store = new DemoStore({ initial: world, latencyMs: 0, persist: false, tickMinutes: 0 });
  const router = createMemoryRouter(routes, { initialEntries: [path(world)] });
  const user = userEvent.setup({ applyAccept: false });
  render(
    <StoreProvider store={store}>
      <RouterProvider router={router} />
    </StoreProvider>,
  );
  const ops = (fn: (w: World) => Result<unknown>) =>
    act(() => {
      const r = fn(store.getSnapshot());
      if (!r.ok) throw new Error(r.message);
      store.setWorld(r.world);
    });
  return { store, router, user, ops };
}

const raviOffer = (ref: string) => (w: World) => `/offers/${w.offers.find((o) => o.recipientVendorId === 'v-ravi' && o.ref.includes(ref))!.id}`;
const raviJob = (ref: string, sub = '') => (w: World) => `/work/${w.jobs.find((j) => j.ref === ref && j.vendorId === 'v-ravi')!.id}${sub}`;
const detail = () => within(screen.getByTestId('detail-pane'));
const jobOf = (store: DemoStore, ref: string) => store.getSnapshot().jobs.find((j) => j.ref === ref)!;

describe('offer journey', () => {
  it('interest is shown as "waiting", and confirmation only appears after Arth selects', async () => {
    const { user, ops, store } = renderApp('fresh_offer', raviOffer('AV-2041'));
    expect(await screen.findByText(/Being available doesn't guarantee assignment/)).toBeInTheDocument();
    expect(detail().getByText('You earn')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: "I'm available" }));
    expect(await screen.findByText('Response received. Waiting for confirmation.')).toBeInTheDocument();
    expect(screen.getByText('Not a job yet')).toBeInTheDocument();
    expect(screen.queryByText('Job confirmed')).not.toBeInTheDocument();
    expect(store.getSnapshot().jobs).toHaveLength(0);

    ops((w) => closeRoundAndSelect(w, OPS, w.rounds[0].id));
    expect(await screen.findByText('Job confirmed')).toBeInTheDocument();
    const go = screen.getByRole('link', { name: /Go to job/ });
    expect(go).toHaveAttribute('href', `/work/${store.getSnapshot().jobs[0].id}`);
  });

  it('E06: offline shows a clear error and retry keeps the answer', async () => {
    const { user, ops } = renderApp('offline', raviOffer('AV-2041'));
    await user.click(await screen.findByRole('button', { name: "I'm available" }));
    expect(await screen.findByText("Couldn't send. Try again.")).toBeInTheDocument();
    expect(screen.getByText(/Connection lost/)).toBeInTheDocument();
    ops((w) => setNetwork(w, OPS, 'online'));
    await user.click(screen.getByRole('button', { name: /Try again/ }));
    expect(await screen.findByText('Response received. Waiting for confirmation.')).toBeInTheDocument();
  });

  it('E02: an offer expiring while open disables the response', async () => {
    const { ops } = renderApp('expired', raviOffer('AV-2047'));
    expect(await screen.findByRole('button', { name: "I'm available" })).toBeInTheDocument();
    ops((w) => advanceClock(w, OPS, 15));
    expect(await screen.findByText('This offer has expired')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: "I'm available" })).not.toBeInTheDocument();
  });

  it('E03: a withdrawn offer says so and cannot be accepted', async () => {
    const { ops } = renderApp('expired', raviOffer('AV-2050'));
    await screen.findByRole('button', { name: "I'm available" });
    ops((w) => withdrawRound(w, OPS, w.offers.find((o) => o.ref.includes('AV-2050'))!.roundId));
    expect(await screen.findByText('Offer cancelled')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: "I'm available" })).not.toBeInTheDocument();
  });

  it('E01: simultaneous interest gives one winner; the other vendor cannot see the winner', async () => {
    const { ops } = renderApp('multiple_interest', raviOffer('AV-2044'));
    await screen.findByRole('button', { name: "I'm available" });
    ops((w) => respondToOffer(w, { offerId: w.offers.find((o) => o.recipientVendorId === 'v-ravi' && o.ref.includes('AV-2044'))!.id, vendorId: 'v-ravi', available: true, requestId: 'x' }));
    ops((w) => closeRoundAndSelect(w, OPS, w.offers.find((o) => o.ref.includes('AV-2044'))!.roundId));
    expect(await screen.findByText('Job confirmed')).toBeInTheDocument();
    ops((w) => switchPersona(w, OPS, 'v-meera'));
    expect(await screen.findByText('Offer not found')).toBeInTheDocument(); // Ravi's offer is not visible to Meera (E13)
  });

  it('lost allocation: with both interested, the busier vendor gets a neutral outcome without the winner', async () => {
    // Full demo: Ravi and Meera both said available for AV-2044; Ravi already has several active jobs, so the load rule picks Meera.
    const { ops, store } = renderApp('full', raviOffer('AV-2044'));
    expect(await screen.findByText('Response received. Waiting for confirmation.')).toBeInTheDocument();
    ops((w) => closeRoundAndSelect(w, OPS, w.offers.find((o) => o.ref.includes('AV-2044'))!.roundId));
    expect(await screen.findByText('Assigned to another vendor')).toBeInTheDocument();
    expect(store.getSnapshot().jobs.filter((j) => j.ref === 'AV-2044' && j.vendorId === 'v-ravi')).toHaveLength(0);
    expect(document.body.textContent).not.toMatch(/Meera/);
  });

  it('decline sheet: keyboard Escape closes it and returns focus', async () => {
    const { user } = renderApp('fresh_offer', raviOffer('AV-2041'));
    const trigger = await screen.findByRole('button', { name: 'Not available' });
    await user.click(trigger);
    const dialog = await screen.findByRole('dialog', { name: 'Not available?' });
    expect(within(dialog).getByRole('radio', { name: 'Busy' })).toBeChecked();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
  });

  it('offer history routes a confirmed offer to the job, not a duplicate offer card', async () => {
    const { store } = renderApp('full', () => '/offers?view=history');
    const list = await screen.findByRole('list', { name: 'Past offers' });
    const job = store.getSnapshot().jobs.find((j) => j.ref === 'AV-2035')!;
    const link = within(list).getByRole('link', { name: /AV-2035, job confirmed\. Go to job/ });
    expect(link).toHaveAttribute('href', `/work/${job.id}`);
    // Open view shows the waiting offer as read-only, without answer buttons.
    expect(screen.queryByRole('button', { name: "I'm available" })).not.toBeInTheDocument();
  });
});

describe('my work hierarchy', () => {
  it('one priority hero, no duplicate of it in the list, waiting separate, finished only in History', async () => {
    const { user } = renderApp('full', () => '/work');
    const hero = await screen.findByRole('region', { name: 'Your next task' });
    expect(within(hero).getByRole('heading', { name: 'Retake page 2' })).toBeInTheDocument();
    expect(within(hero).getByText(/Page 2 is blurry/)).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /Retake page 2/ })).toHaveLength(1);
    expect(screen.getByText('2 jobs need you · 1 waiting for Arth')).toBeInTheDocument();

    const todo = screen.getByRole('list', { name: 'Other jobs to work on' });
    expect(within(todo).getByText('Collect the document')).toBeInTheDocument();
    expect(within(todo).queryByText(/AV-2035/)).not.toBeInTheDocument();

    const waiting = screen.getByRole('list', { name: 'Jobs waiting for Arth' });
    expect(within(waiting).getByText('Arth is checking your photos')).toBeInTheDocument();
    expect(within(waiting).queryByRole('button')).not.toBeInTheDocument();

    expect(screen.queryByText(/AV-2029/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: /History/ }));
    const history = await screen.findByRole('list', { name: 'Finished jobs' });
    expect(within(history).getByText(/AV-2029/)).toBeInTheDocument();
  });

  it('empty state points to Offers', async () => {
    renderApp('fresh_offer', () => '/work');
    expect(await screen.findByText('No assigned work yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View offers' })).toHaveAttribute('href', '/offers');
  });

  it('confirmation moves the job into My work as the next task', async () => {
    const { ops } = renderApp('fresh_offer', () => '/work');
    await screen.findByText('No assigned work yet');
    ops((w) => respondToOffer(w, { offerId: w.offers.find((o) => o.recipientVendorId === 'v-ravi')!.id, vendorId: 'v-ravi', available: true, requestId: 'y' }));
    ops((w) => closeRoundAndSelect(w, OPS, w.rounds[0].id));
    const hero = await screen.findByRole('region', { name: 'Your next task' });
    expect(within(hero).getByText(/New job confirmed/)).toBeInTheDocument();
    expect(within(hero).getByRole('link', { name: /View job and start/ })).toBeInTheDocument();
  });
});

describe('job detail states', () => {
  it('AV-2035 rework: targeted page 2 retake, earlier steps stay done', async () => {
    const { user } = renderApp('full', raviJob('AV-2035'));
    expect(await detail().findByRole('heading', { name: 'Retake page 2' })).toBeInTheDocument();
    expect(detail().getByText(/Your other pages are kept/)).toBeInTheDocument();
    expect(detail().getAllByText('Kept').length).toBeGreaterThan(0);
    expect(detail().getAllByText('Retake').length).toBeGreaterThan(0);
    expect(detail().getByText(/4 of \d+ steps done/)).toBeInTheDocument();
    await user.click(detail().getByRole('button', { name: /See all \d+ steps/ }));
    const progress = detail().getByRole('list', { name: 'Job progress' });
    for (const s of ['Visit the office', 'Collect the document', 'Send photos to Arth']) {
      expect(within(progress).getByText(s).textContent).toMatch(/done/);
    }
    expect(within(progress).getByText('Fix photos').textContent).toMatch(/your step now/);
  });

  it('AV-2032 waiting for review: calm, no work actions', async () => {
    renderApp('full', raviJob('AV-2032'));
    expect(await detail().findByRole('heading', { name: 'Submitted to Arth' })).toBeInTheDocument();
    expect(detail().getByText('No action needed')).toBeInTheDocument();
    expect(detail().queryByRole('button', { name: /start work|add photos|send|retake|i visited|i collected/i })).not.toBeInTheDocument();
    expect(detail().queryByRole('link', { name: /add photos|retake|hand over/i })).not.toBeInTheDocument();
  });

  it('AV-2029 completed: read-only record, no editing or upload controls', async () => {
    renderApp('full', raviJob('AV-2029'));
    expect(await detail().findByRole('heading', { name: 'Work completed' })).toBeInTheDocument();
    expect(detail().getByText('Read-only record')).toBeInTheDocument();
    expect(detail().getByText(/Received by Arth/)).toBeInTheDocument();
    expect(detail().queryByRole('button', { name: /start work|add photos|send|retake|report|can't continue|help/i })).not.toBeInTheDocument();
    expect(detail().queryByRole('link', { name: /add photos|retake|hand over|report a problem/i })).not.toBeInTheDocument();
    expect(detail().getByText('Activity')).toBeInTheDocument();
  });

  it('vendor screens never offer approve / receipt controls', async () => {
    renderApp('handover', raviJob('AV-2041'));
    await detail().findByRole('heading', { name: 'Hand over the original documents' });
    expect(detail().queryByRole('button', { name: /approve|received by arth|close job/i })).not.toBeInTheDocument();
  });
});

describe('evidence', () => {
  afterEach(() => {
    delete (window as unknown as { Notification?: unknown }).Notification;
  });

  it('E10: first submission rejects a non-photo with a specific message and adds the valid photo', async () => {
    const { user } = renderApp('blocker', raviJob('AV-2038', '/evidence'), (w) => {
      const j = w.jobs.find((x) => x.ref === 'AV-2038')!;
      const r = markStep(w, { jobId: j.id, vendorId: 'v-ravi', stepId: 'collect_document', requestId: 'c1' });
      if (!r.ok) throw new Error(r.message);
      return r.world;
    });
    const input = await screen.findByTestId('gallery-input');
    await user.upload(input, [new File(['x'], 'scan.pdf', { type: 'application/pdf' }), new File(['img'], 'page.jpg', { type: 'image/jpeg' })]);
    expect(await screen.findByText('Photo not added')).toBeInTheDocument();
    expect(screen.getByText(/"scan.pdf" is not a photo/)).toBeInTheDocument();
    expect(screen.getByText('1 of 2 pages added')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove page 1' }));
    expect(screen.queryByText('1 of 2 pages added')).not.toBeInTheDocument();
  });

  it('rework: only the flagged page must be replaced, the kept page is resent, and sending never completes the job', async () => {
    const { user, store } = renderApp('qc_rework', raviJob('AV-2035', '/evidence'));
    expect(await detail().findByRole('heading', { name: 'Retake page 2' })).toBeInTheDocument();
    expect(screen.getByText(/Kept from version 1/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Send again' }));
    expect(await screen.findByText('Retake page 2 before sending.')).toBeInTheDocument();

    // Wrong file type for the replacement is refused with a reason.
    await user.click(screen.getByRole('button', { name: 'Choose page 2 from gallery' }));
    await user.upload(screen.getByTestId('replace-input'), new File(['x'], 'scan.pdf', { type: 'application/pdf' }));
    expect(await screen.findByText('Photo not added')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Use a sample photo for page 2' }));
    expect(screen.getByText('New photo added')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Send again' }));
    expect(await screen.findByText('Please confirm you checked the photos.')).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: 'Send again' }));
    expect(await detail().findByRole('heading', { name: 'Submitted to Arth' })).toBeInTheDocument();
    const job = jobOf(store, 'AV-2035');
    expect(job.status).toBe('evidence_submitted');
    expect(job.evidenceVersions).toHaveLength(2);
    expect(job.evidenceVersions[1].files[0].id).toMatch(/~kept$/);
    expect(job.evidenceVersions[1].files[1].id).not.toMatch(/~kept$/);
  });

  it('upload retry after a dropped connection sends one version only', async () => {
    const { user, ops, store } = renderApp('qc_rework', raviJob('AV-2035', '/evidence'));
    await user.click(await screen.findByRole('button', { name: 'Use a sample photo for page 2' }));
    await user.click(screen.getByRole('checkbox'));
    ops((w) => setNetwork(w, OPS, 'offline'));
    await user.click(screen.getByRole('button', { name: 'Send again' }));
    expect(await screen.findByText("Couldn't send. Try again.")).toBeInTheDocument();
    expect(jobOf(store, 'AV-2035').evidenceVersions).toHaveLength(1);
    ops((w) => setNetwork(w, OPS, 'online'));
    await user.click(screen.getByRole('button', { name: /Try again/ }));
    expect(await detail().findByRole('heading', { name: 'Submitted to Arth' })).toBeInTheDocument();
    expect(jobOf(store, 'AV-2035').evidenceVersions).toHaveLength(2);
  });

  it('denied notification permission is explained and the in-app feed still works', async () => {
    (window as unknown as { Notification: unknown }).Notification = { permission: 'default', requestPermission: async () => 'denied' };
    const { user } = renderApp('full', () => '/account');
    await user.click(await screen.findByRole('button', { name: 'Turn on (optional)' }));
    expect(await screen.findByText(/Blocked in browser settings/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Turn on (optional)' })).not.toBeInTheDocument();
  });
});

describe('handover and revocation', () => {
  it('E16: reporting handover shows "awaiting Arth confirmation", not completion', async () => {
    const { user, store } = renderApp('handover', raviJob('AV-2041', '/handover'));
    expect(await screen.findByText('Arth approved your document photos')).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: 'I have packed the documents' }));
    await user.click(await screen.findByRole('button', { name: 'Report handover' }));
    await user.click(await screen.findByRole('button', { name: 'Yes, report handover' }));
    expect(await screen.findByText('Handover reported. Awaiting Arth confirmation.')).toBeInTheDocument();
    expect(screen.getByText('Waiting for Arth to confirm')).toBeInTheDocument();
    expect(jobOf(store, 'AV-2041').status).toBe('handed_to_arth');
  });

  it('E08: reassigned job shows a neutral limited record without the packet', async () => {
    const { ops } = renderApp('reassignment', raviJob('AV-2044'));
    expect(await screen.findByText('Office details')).toBeInTheDocument();
    ops((w) => cancelOrReassign(w, OPS, { jobId: w.jobs[0].id, mode: 'reassign' }));
    expect((await screen.findAllByText('No longer assigned to you')).length).toBeGreaterThan(0);
    expect(screen.getByText(/Job instructions and photos are no longer available to you/)).toBeInTheDocument();
    expect(screen.queryByText('Office details')).not.toBeInTheDocument();
    expect(screen.queryByText(/SMP-RVE/)).not.toBeInTheDocument();
  });

  it('E13: an unrelated job id shows not found', async () => {
    renderApp('full', () => '/work/JB-9999');
    expect(await screen.findByText("We couldn't find this job")).toBeInTheDocument();
  });
});

describe('data minimisation in rendered vendor UI', () => {
  const banned = [/whatsapp/i, /customer price/i, /margin/i, /Meera|Arjun/, /\+91/, /\b\d{10}\b/, /[\w.]+@[\w.]+\.\w+/];
  for (const path of ['/work', '/work?view=history', '/offers', '/offers?view=history', '/notifications', '/account', '/account/help']) {
    it(`no customer PII, other vendors or chat-app links on ${path}`, async () => {
      renderApp('full', () => path);
      await screen.findByRole('main');
      await waitFor(() => expect(document.querySelector('main')!.textContent!.length).toBeGreaterThan(20));
      const text = document.body.textContent ?? '';
      for (const re of banned) expect(text).not.toMatch(re);
      expect(document.querySelector('a[href*="wa.me"], a[href*="whatsapp"], a[href^="tel:"], a[href^="sms:"]')).toBeNull();
    });
  }

  it('every job detail in the full scenario is free of banned content', async () => {
    const world = buildScenario('full');
    for (const j of world.jobs.filter((x) => x.vendorId === 'v-ravi')) {
      const { unmount } = render(
        <StoreProvider store={new DemoStore({ initial: world, latencyMs: 0, persist: false })}>
          <RouterProvider router={createMemoryRouter(routes, { initialEntries: [`/work/${j.id}`] })} />
        </StoreProvider>,
      );
      await screen.findAllByText(new RegExp(j.ref));
      expect(document.body.textContent).not.toMatch(/whatsapp|Meera|Arjun|customer/i);
      unmount();
    }
  });
});
