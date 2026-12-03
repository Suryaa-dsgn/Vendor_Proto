import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterProvider, createMemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StoreProvider } from '@/app/store-context';
import { routes } from '@/app/routes';
import { DemoStore } from '@/mock/store';
import { buildScenario } from '@/mock/scenarios';
import { OPS, cancelOrReassign, setNetwork } from '@/mock/ops';
import type { World } from '@/domain/types';

/** A number from a range reserved for drama/fiction, used only to exercise the configured state. */
const TEST_LINE = '+44 20 7946 0000';

function renderApp(scenarioId: string, path: (w: World) => string, prep?: (w: World) => World) {
  let world = buildScenario(scenarioId);
  if (prep) world = prep(world);
  const store = new DemoStore({ initial: world, latencyMs: 0, persist: false, tickMinutes: 0 });
  const router = createMemoryRouter(routes, { initialEntries: [path(world)] });
  const user = userEvent.setup();
  const view = render(
    <StoreProvider store={store}>
      <RouterProvider router={router} />
    </StoreProvider>,
  );
  return { store, router, user, view };
}

const jobId = (w: World, ref: string) => w.jobs.find((j) => j.ref === ref && j.vendorId === 'v-ravi')!.id;
const job = (ref: string, sub = '') => (w: World) => `/work/${jobId(w, ref)}${sub}`;
const detail = () => within(screen.getByTestId('detail-pane'));
const noAutoReply = (w: World) => ({ ...w, autoReply: false });

afterEach(() => {
  vi.unstubAllEnvs();
  try {
    sessionStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('in-app messaging', () => {
  it('unread message shows on the job, opens the conversation, and is marked read', async () => {
    const { user, store } = renderApp('messages', job('AV-2041'));
    expect(await detail().findByText('New message from Arth')).toBeInTheDocument();
    expect(detail().getByTestId('help-unread')).toBeInTheDocument();
    // The primary job action is still the main thing on the page.
    expect(detail().getByRole('link', { name: /Take collection photo/ })).toBeInTheDocument();
    await user.click(detail().getByRole('link', { name: 'Open messages' }));
    expect(await detail().findByRole('heading', { name: 'Messages with Arth' })).toBeInTheDocument();
    const log = detail().getByRole('log', { name: 'Messages' });
    expect(within(log).getAllByText(/Arth Operations/).length).toBe(2);
    expect(within(log).getByText('I have reached the office.')).toBeInTheDocument();
    await waitFor(() => expect(store.getSnapshot().jobs.find((j) => j.ref === 'AV-2041')!.conversation.vendorReadAt).toBe(store.getSnapshot().clock));
    expect(store.getSnapshot().notifications.filter((n) => n.kind === 'arth_message' && !n.read)).toHaveLength(0);
  });

  it('typing and sending: Sending -> Sent -> Seen by Arth -> simulated reply; the job is unchanged', async () => {
    const { user, store } = renderApp('messages', job('AV-2041', '/messages'));
    const before = store.getSnapshot().jobs.find((j) => j.ref === 'AV-2041')!;
    await user.type(await screen.findByLabelText('Message to Arth'), 'Counter says come back after lunch');
    await user.click(screen.getByRole('button', { name: 'Send message' }));
    expect(await screen.findByText('Counter says come back after lunch')).toBeInTheDocument();
    expect(await screen.findByText('Sent')).toBeInTheDocument();
    expect(await screen.findByText('Seen by Arth', {}, { timeout: 3000 })).toBeInTheDocument();
    expect(await screen.findByText(/we've got your message/, {}, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.getByLabelText('Message to Arth')).toHaveValue('');
    const after = store.getSnapshot().jobs.find((j) => j.ref === 'AV-2041')!;
    expect(after.status).toBe(before.status);
    expect(after.steps).toEqual(before.steps);
    expect(after.stepEvidence).toEqual(before.stepEvidence);
  });

  it('quick reply about a fee points to the structured extra-fee request (not an approval)', async () => {
    const { user, router } = renderApp('messages', job('AV-2041', '/messages'));
    await user.click(await screen.findByRole('button', { name: 'Fee asked' }));
    expect(await screen.findByText('The counter is asking for an extra fee.')).toBeInTheDocument();
    expect(await screen.findByText(/Only an approval in the app counts/, {}, { timeout: 4000 })).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Report: Extra fee requested' }));
    await waitFor(() => expect(router.state.location.pathname).toMatch(/issue\/new$/));
    expect(screen.getByRole('radio', { name: 'Extra fee requested' })).toBeChecked();
  });

  it('offline: message stays "Not sent" on the device, retry sends it exactly once', async () => {
    const { user, store } = renderApp('messages', job('AV-2041', '/messages'), (w) => ({ ...noAutoReply(w), network: 'offline' }));
    await user.type(await screen.findByLabelText('Message to Arth'), 'Reached second floor');
    await user.click(screen.getByRole('button', { name: 'Send message' }));
    expect(await screen.findByText('Not sent.')).toBeInTheDocument();
    const count = () => store.getSnapshot().jobs.find((j) => j.ref === 'AV-2041')!.conversation.messages.length;
    const n0 = count();
    act(() => {
      const r = setNetwork(store.getSnapshot(), OPS, 'online');
      if (r.ok) store.setWorld(r.world);
    });
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByText('Sent');
    expect(count()).toBe(n0 + 1);
    expect(screen.queryByText('Not sent.')).not.toBeInTheDocument();
  });

  it('flaky connection (acknowledgement lost): retry does not post twice', async () => {
    const { user, store } = renderApp('messages', job('AV-2041', '/messages'), (w) => ({ ...noAutoReply(w), network: 'flaky' }));
    const count = () => store.getSnapshot().jobs.find((j) => j.ref === 'AV-2041')!.conversation.messages.length;
    const n0 = count();
    await user.click(await screen.findByRole('button', { name: 'Running late' }));
    // The server stored it even though the acknowledgement was lost: it shows once, as sent.
    await waitFor(() => expect(count()).toBe(n0 + 1));
    expect(await screen.findAllByText('I am running late. I will update you soon.')).toHaveLength(1);
    expect(screen.queryByText('Not sent.')).not.toBeInTheDocument();
  });

  it('notification opens the conversation directly', async () => {
    const { user, router } = renderApp('messages', () => '/notifications');
    await user.click((await screen.findAllByRole('link', { name: /New message from Arth/ }))[0]);
    await waitFor(() => expect(router.state.location.pathname).toMatch(/\/messages$/));
    expect(await screen.findByRole('heading', { name: 'Messages with Arth' })).toBeInTheDocument();
  });

  it('completed job: history is read-only', async () => {
    renderApp('proof_history', job('AV-2029', '/messages'));
    expect(await screen.findByText(/This job is closed/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Message to Arth')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Send message' })).not.toBeInTheDocument();
  });

  it('reassigned job: previous vendor cannot read the conversation', async () => {
    renderApp('messages', job('AV-2041', '/messages'), (w) => {
      const r = cancelOrReassign(w, OPS, { jobId: jobId(w, 'AV-2041'), mode: 'reassign' });
      if (!r.ok) throw new Error(r.message);
      return r.world;
    });
    expect(await screen.findByText(/no longer assigned to you/)).toBeInTheDocument();
    expect(screen.queryByRole('log')).not.toBeInTheDocument();
  });
});

describe('Help entry point and Call Arth', () => {
  it('Help offers Message Arth, Call Arth and Report a problem; no number configured shows a prototype-only state', async () => {
    const { user } = renderApp('messages', job('AV-2041'));
    await user.click(await detail().findByRole('button', { name: /^Help/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Help with AV-2041' });
    expect(within(sheet).getByRole('link', { name: /Message Arth/ })).toBeInTheDocument();
    expect(within(sheet).getByRole('link', { name: /Report a problem/ })).toBeInTheDocument();
    await user.click(within(sheet).getByRole('button', { name: /Call Arth/ }));
    const call = await screen.findByRole('dialog', { name: 'Call Arth support' });
    expect(within(call).getByText('Calling is not set up')).toBeInTheDocument();
    expect(within(call).getByText('Prototype only')).toBeInTheDocument();
    expect(document.querySelector('a[href^="tel:"]')).toBeNull();
  });

  it('configured number: a plain tel: link the vendor taps; no microphone, no auto-dial', async () => {
    vi.stubEnv('VITE_ARTH_SUPPORT_PHONE', TEST_LINE);
    const getUserMedia = vi.fn();
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true });
    const { user, store, router } = renderApp('messages', job('AV-2041'));
    const before = store.getSnapshot();
    await user.click(await detail().findByRole('button', { name: /^Help/ }));
    // Nothing is dialled by opening Help.
    expect(document.querySelector('a[href^="tel:"]')).toBeNull();
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /Call Arth/ }));
    const link = await screen.findByTestId('call-link');
    expect(link).toHaveAttribute('href', 'tel:+442079460000');
    expect(link.tagName).toBe('A');
    // jsdom is a desktop: the number is shown to read or copy.
    expect(screen.getByText(TEST_LINE)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copy number' })).toBeInTheDocument();
    expect(screen.getByText(/A call doesn't update the job/)).toBeInTheDocument();
    expect(getUserMedia).not.toHaveBeenCalled();
    expect(store.getSnapshot()).toBe(before);
    expect(router.state.location.pathname).toBe(`/work/${jobId(before, 'AV-2041')}`);
    delete (navigator as unknown as { mediaDevices?: unknown }).mediaDevices;
  });

  it('returning from the phone dialer keeps the job state and an unsent message draft', async () => {
    vi.stubEnv('VITE_ARTH_SUPPORT_PHONE', TEST_LINE);
    const first = renderApp('messages', job('AV-2041', '/messages'), noAutoReply);
    await first.user.type(await screen.findByLabelText('Message to Arth'), 'Will call about the counter');
    await first.user.click(screen.getByRole('button', { name: /Call Arth/ }));
    expect(await screen.findByTestId('call-link')).toBeInTheDocument();
    // The dialer takes over: page hidden, maybe discarded by the OS.
    act(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('pagehide'));
    });
    const saved = first.store.getSnapshot();
    first.view.unmount();
    // Back in the browser: the app reloads from its saved state.
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    const store = new DemoStore({ initial: saved, latencyMs: 0, persist: false, tickMinutes: 0 });
    const router = createMemoryRouter(routes, { initialEntries: [`/work/${jobId(saved, 'AV-2041')}/messages`] });
    render(
      <StoreProvider store={store}>
        <RouterProvider router={router} />
      </StoreProvider>,
    );
    expect(await screen.findByLabelText('Message to Arth')).toHaveValue('Will call about the counter');
    const j = store.getSnapshot().jobs.find((x) => x.ref === 'AV-2041')!;
    expect(j.status).toBe('in_progress');
    expect(j.steps.find((s) => s.id === 'visit_office')!.doneAt).toBeTruthy();
    expect(j.steps.find((s) => s.id === 'collect_document')!.doneAt).toBeUndefined();
  });

  it('Account Help lists conversations and Call Arth', async () => {
    const { user } = renderApp('messages', () => '/account/help');
    expect(await screen.findByRole('heading', { name: 'Messages with Arth' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /AV-2041/ })).toHaveTextContent('1 new');
    await user.click(screen.getByRole('button', { name: /Call Arth/ }));
    expect(await screen.findByText('Calling is not set up')).toBeInTheDocument();
  });
});
