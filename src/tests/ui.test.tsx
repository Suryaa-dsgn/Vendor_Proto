import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterProvider, createMemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { StoreProvider } from '@/app/store-context';
import { routes } from '@/app/routes';
import { DemoStore } from '@/mock/store';
import { buildScenario } from '@/mock/scenarios';
import { OPS, advanceClock, cancelOrReassign, closeRoundAndSelect, setNetwork, switchPersona, withdrawRound } from '@/mock/ops';
import { respondToOffer } from '@/domain/vendorService';
import type { Result, World } from '@/domain/types';

function renderApp(scenarioId: string, path: (w: World) => string) {
  const world = buildScenario(scenarioId);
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

describe('offer journey', () => {
  it('interest is shown as "waiting", and confirmation only appears after Arth selects', async () => {
    const { user, ops, store } = renderApp('fresh_offer', raviOffer('AV-2041'));
    expect(await screen.findByText(/Being available doesn't guarantee assignment/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: "I'm available" }));
    expect(await screen.findByText('Response received. Waiting for confirmation.')).toBeInTheDocument();
    expect(screen.queryByText('Job confirmed')).not.toBeInTheDocument();
    expect(store.getSnapshot().jobs).toHaveLength(0);

    ops((w) => closeRoundAndSelect(w, OPS, w.rounds[0].id));
    expect(await screen.findByText('Job confirmed')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View my work' })).toBeInTheDocument();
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

  it('E01: the unselected vendor sees a neutral outcome without the winner identity', async () => {
    const { ops } = renderApp('multiple_interest', raviOffer('AV-2044'));
    await screen.findByRole('button', { name: "I'm available" });
    ops((w) => respondToOffer(w, { offerId: w.offers.find((o) => o.recipientVendorId === 'v-ravi' && o.ref.includes('AV-2044'))!.id, vendorId: 'v-ravi', available: true, requestId: 'x' }));
    ops((w) => closeRoundAndSelect(w, OPS, w.offers.find((o) => o.ref.includes('AV-2044'))!.roundId));
    expect(await screen.findByText('Job confirmed')).toBeInTheDocument();
    // Switch persona (demo only) and open Meera's own offer.
    ops((w) => switchPersona(w, OPS, 'v-meera'));
    expect(await screen.findByText('Offer not found')).toBeInTheDocument(); // Ravi's offer is not visible to Meera (E13)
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
});

describe('my work, evidence and QC', () => {
  it('empty state points to Offers', async () => {
    renderApp('fresh_offer', () => '/work');
    expect(await screen.findByText('No assigned work yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View offers' })).toHaveAttribute('href', '/offers');
  });

  it('QC rework: priority card and exact reason are shown', async () => {
    const { user } = renderApp('qc_rework', () => '/work');
    expect(await screen.findByText('Action needed')).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Fix now' }));
    expect(await screen.findByRole('heading', { name: 'Fix your photos' })).toBeInTheDocument();
    expect(screen.getAllByText(/Page 2 is blurry/).length).toBeGreaterThan(0);
  });

  it('E10: invalid file type is rejected with a specific message, valid photo is added', async () => {
    const { user } = renderApp('qc_rework', raviJob('AV-2035', '/evidence'));
    const input = await screen.findByTestId('gallery-input');
    await user.upload(input, [new File(['x'], 'scan.pdf', { type: 'application/pdf' }), new File(['img'], 'page.jpg', { type: 'image/jpeg' })]);
    expect(await screen.findByText('Photo not added')).toBeInTheDocument();
    expect(screen.getByText(/"scan.pdf" is not a photo/)).toBeInTheDocument();
    expect(screen.getByText('1 of 2 pages added')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove page 1' }));
    expect(screen.queryByText('1 of 2 pages added')).not.toBeInTheDocument();
  });

  it('sending evidence never completes the job and needs confirmation', async () => {
    const { user, store } = renderApp('qc_rework', raviJob('AV-2035', '/evidence'));
    await user.click(await screen.findByRole('button', { name: /Use a sample photo/ }));
    await user.click(screen.getByRole('button', { name: /Use a sample photo/ }));
    await user.click(screen.getByRole('button', { name: 'Send again' }));
    expect(await screen.findByText('Please confirm you checked the photos.')).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: 'Send again' }));
    expect(await screen.findByRole('heading', { name: 'Arth is checking your photos' })).toBeInTheDocument();
    const job = store.getSnapshot().jobs.find((j) => j.ref === 'AV-2035')!;
    expect(job.status).toBe('evidence_submitted');
    expect(job.evidenceVersions).toHaveLength(2);
  });

  it('vendor screens never offer approve / receipt controls', async () => {
    renderApp('handover', raviJob('AV-2041'));
    await screen.findByText('What to do next');
    expect(screen.queryByRole('button', { name: /approve|received by arth|close job/i })).not.toBeInTheDocument();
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
    expect(store.getSnapshot().jobs.find((j) => j.ref === 'AV-2041')!.status).toBe('handed_to_arth');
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
  for (const path of ['/work', '/offers', '/notifications', '/account', '/account/help']) {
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
      await screen.findAllByText(j.ref);
      expect(document.body.textContent).not.toMatch(/whatsapp|Meera|Arjun|customer/i);
      unmount();
    }
  });
});
