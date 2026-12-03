import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterProvider, createMemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StoreProvider } from '@/app/store-context';
import { routes } from '@/app/routes';
import { DemoStore } from '@/mock/store';
import { buildScenario } from '@/mock/scenarios';
import { OPS, cancelOrReassign, opsDecideStepException, opsReviewEvidence, setCaptureSimulation } from '@/mock/ops';
import type { Result, World } from '@/domain/types';

function renderApp(scenarioId: string, path: (w: World) => string, prep?: (w: World) => World) {
  let world = buildScenario(scenarioId);
  if (prep) world = prep(world);
  const store = new DemoStore({ initial: world, latencyMs: 0, persist: false, tickMinutes: 0 });
  const router = createMemoryRouter(routes, { initialEntries: [path(world)] });
  const user = userEvent.setup();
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

const job = (ref: string, sub = '') => (w: World) => `/work/${w.jobs.find((j) => j.ref === ref && j.vendorId === 'v-ravi')!.id}${sub}`;
const jobOf = (store: DemoStore, ref: string) => store.getSnapshot().jobs.find((j) => j.ref === ref)!;
const detail = () => within(screen.getByTestId('detail-pane'));
const shutter = () => screen.getByRole('button', { name: /^Take photo:/ });

describe('field proof: vendor journey (simulation mode)', () => {
  it('arrival -> collection -> 3-page capture, one primary action per step, no typing', async () => {
    const { user, store } = renderApp('proof_arrival', job('AV-2044'));
    // 1-3. Open job, see the current step, tap the primary action.
    expect(await detail().findByRole('heading', { name: 'Visit the office' })).toBeInTheDocument();
    await user.click(detail().getByRole('link', { name: /Take arrival photo/ }));
    // 4. Camera opens full-screen, clearly labelled as simulation.
    const dialog = await screen.findByRole('dialog', { name: 'Arrival photo' });
    expect(within(dialog).getByTestId('sim-banner')).toBeInTheDocument();
    expect(within(dialog).getByText('Show the office entrance and name board')).toBeInTheDocument();
    // 5-7. Capture; location is recorded automatically; review shows a plain-language result.
    await user.click(shutter());
    const result = await screen.findByTestId('location-result');
    expect(result).toHaveAttribute('data-outcome', 'matched');
    expect(result.textContent).toMatch(/You are at Sub-Registrar Office, Riverside Extension/);
    expect(result.textContent).not.toMatch(/0\.03\d+/); // no coordinates on screen
    expect(document.querySelectorAll('input').length).toBe(0); // nothing to type
    // 8-10. Confirm; evidence recorded; workflow advances.
    await user.click(screen.getByRole('button', { name: 'Submit proof' }));
    expect(await detail().findByRole('heading', { name: 'Collect the document' })).toBeInTheDocument();
    expect(jobOf(store, 'AV-2044').stepEvidence).toHaveLength(1);

    await user.click(detail().getByRole('link', { name: /Take collection photo/ }));
    await user.click(await screen.findByRole('button', { name: /^Take photo:/ }));
    await screen.findByTestId('location-result');
    await user.click(screen.getByRole('button', { name: 'Submit proof' }));
    expect(await detail().findByRole('heading', { name: 'Add photos of the document' })).toBeInTheDocument();

    // Multi-page capture: 3 pages, retake page 2, then submit.
    await user.click(detail().getByRole('link', { name: /Add photos/ }));
    await screen.findByRole('dialog', { name: 'Document photos' });
    expect(screen.getByText(/Photo 1 of 3/)).toBeInTheDocument();
    await user.click(shutter());
    expect(screen.getByText(/Photo 2 of 3/)).toBeInTheDocument();
    await user.click(shutter());
    await user.click(shutter());
    expect(await screen.findByText('Your photos (3)')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retake Page 2' }));
    expect(screen.getByRole('button', { name: 'Take photo: Page 2' })).toBeInTheDocument();
    await user.click(shutter());
    await screen.findByText('Location recorded');
    await user.click(screen.getByRole('button', { name: 'Submit for Arth review' }));
    expect(await detail().findByRole('heading', { name: 'Submitted to Arth' })).toBeInTheDocument();
    const j = jobOf(store, 'AV-2044');
    expect(j.status).toBe('evidence_submitted');
    expect(j.evidenceVersions[0].files).toHaveLength(3);
    expect(j.stepEvidence.map((e) => e.stepId)).toEqual(['visit_office', 'collect_document', 'add_proof']);
  });

  it('location mismatch blocks submission until a fresh reading matches', async () => {
    const { user, ops, store } = renderApp('proof_mismatch', job('AV-2041', '/proof/visit_office'));
    await user.click(await screen.findByRole('button', { name: /^Take photo:/ }));
    const result = await screen.findByTestId('location-result');
    expect(result).toHaveAttribute('data-outcome', 'mismatch');
    expect(result.textContent).toMatch(/about 2\.3 km away/);
    expect(screen.getByRole('button', { name: 'Submit proof' })).toBeDisabled();
    await user.click(within(result).getByRole('button', { name: 'Directions' }));
    expect(within(result).getByText(/Old Mill|Civic Block/)).toBeInTheDocument();
    ops((w) => setCaptureSimulation(w, OPS, { location: 'match' }));
    await user.click(within(result).getByRole('button', { name: 'Check location again' }));
    await waitFor(() => expect(screen.getByTestId('location-result')).toHaveAttribute('data-outcome', 'matched'));
    expect(screen.getByRole('button', { name: 'Submit proof' })).toBeEnabled();
    expect(jobOf(store, 'AV-2041').stepEvidence).toHaveLength(0);
  });

  it('poor accuracy does not silently succeed', async () => {
    const { user } = renderApp('proof_mismatch', job('AV-2041', '/proof/visit_office'), (w) => ({ ...w, simulation: { ...w.simulation, location: 'poor_accuracy' } }));
    await user.click(await screen.findByRole('button', { name: /^Take photo:/ }));
    expect(await screen.findByTestId('location-result')).toHaveAttribute('data-outcome', 'poor_accuracy');
    expect(screen.getByText(/not accurate enough/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Submit proof' })).toBeDisabled();
  });

  it('location permission denied explains how to allow it and offers report-problem', async () => {
    const { user } = renderApp('proof_denied', job('AV-2041', '/proof/visit_office'));
    await user.click(await screen.findByRole('button', { name: /^Take photo:/ }));
    expect(await screen.findByText('Location is blocked for this site')).toBeInTheDocument();
    expect(screen.getByText(/Android Chrome/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Submit proof' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Report a problem' }));
    const sheet = await screen.findByRole('dialog', { name: /Problem with "Visit the office"/ });
    expect(within(sheet).getByRole('radio', { name: 'My location is not working' })).toBeInTheDocument();
  });

  it('camera permission denied (simulated) shows a recovery screen, not a dead end', async () => {
    const { user } = renderApp('proof_mismatch', job('AV-2041', '/proof/visit_office'), (w) => ({ ...w, simulation: { ...w.simulation, camera: 'denied' } }));
    expect(await screen.findByText('Camera is blocked')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Report a problem' }));
    expect(await screen.findByRole('radio', { name: 'My camera is not working' })).toBeInTheDocument();
  });

  it('photography restriction: vendor asks, Arth approves, then location-only proof', async () => {
    const { user, ops, store } = renderApp('proof_restricted', job('AV-2038'));
    expect(await detail().findByRole('heading', { name: 'Collect the document' })).toBeInTheDocument();
    await user.click(detail().getByRole('button', { name: "Can't take the photo?" }));
    const sheet = await screen.findByRole('dialog');
    await user.click(within(sheet).getByRole('radio', { name: 'Photos are not allowed here' }));
    await user.click(within(sheet).getByRole('button', { name: 'Send to Arth' }));
    expect((await detail().findAllByText('Waiting for Arth')).length).toBeGreaterThan(0);
    const exId = jobOf(store, 'AV-2038').stepExceptions[0].id;
    ops((w) => opsDecideStepException(w, OPS, { jobId: jobOf(store, 'AV-2038').id, exceptionId: exId, approve: true }));
    await user.click(await detail().findByRole('link', { name: /Record my location/ }));
    expect(await screen.findByText('No photo needed for this step')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('location-result')).toHaveAttribute('data-outcome', 'matched'));
    await user.click(screen.getByRole('button', { name: 'Submit location' }));
    expect(await detail().findByRole('heading', { name: 'Add photos of the document' })).toBeInTheDocument();
    const rec = jobOf(store, 'AV-2038').stepEvidence.find((e) => e.stepId === 'collect_document')!;
    expect(rec.photos).toHaveLength(0);
    expect(rec.exceptionId).toBe(exId);
  });

  it('QC loop: awaiting QC -> clearer photo requested -> retake -> approved -> handover available', async () => {
    const { user, ops, store } = renderApp('proof_qc', job('AV-2041'));
    expect(await detail().findByRole('heading', { name: 'Submitted to Arth' })).toBeInTheDocument();
    const id = jobOf(store, 'AV-2041').id;
    ops((w) => opsReviewEvidence(w, OPS, { jobId: id, approve: false, reason: 'Page 2 is blurry. Please upload a clearer photo.' }));
    await user.click(await detail().findByRole('link', { name: /Retake page 2/ }));
    await user.click(await screen.findByRole('button', { name: 'Take photo: Page 2' }));
    await screen.findByText('Location recorded');
    await user.click(screen.getByRole('button', { name: 'Send again' }));
    await detail().findByRole('heading', { name: 'Submitted to Arth' });
    ops((w) => opsReviewEvidence(w, OPS, { jobId: id, approve: true }));
    expect(await detail().findByRole('link', { name: /Hand over documents/ })).toBeInTheDocument();
    const recs = jobOf(store, 'AV-2041').stepEvidence.filter((e) => e.stepId === 'add_proof');
    expect(recs.map((r) => r.review.status)).toEqual(['changes_requested', 'approved']);
  });

  it('job reassigned while the camera is open: capture stops and nothing can be sent', async () => {
    const { user, ops, store } = renderApp('proof_arrival', job('AV-2044', '/proof/visit_office'));
    await user.click(await screen.findByRole('button', { name: /^Take photo:/ }));
    await screen.findByTestId('location-result');
    ops((w) => cancelOrReassign(w, OPS, { jobId: jobOf(store, 'AV-2044').id, mode: 'reassign' }));
    expect(await screen.findByText('This job is no longer active')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Submit proof' })).not.toBeInTheDocument();
    expect(jobOf(store, 'AV-2044').stepEvidence).toHaveLength(0);
  });

  it('completed job shows read-only proof history with every version and the exception trail', async () => {
    renderApp('proof_history', job('AV-2029'));
    expect(await detail().findByRole('heading', { name: 'Work completed' })).toBeInTheDocument();
    const history = detail().getByText('Proof history').closest('details')!;
    expect(within(history).getAllByTestId('proof-summary').length).toBeGreaterThanOrEqual(5);
    expect(within(history).getByText('Office has moved or is different')).toBeInTheDocument();
    expect(within(history).getByText(/New photo requested/)).toBeInTheDocument();
    expect(within(history).getAllByText('Simulated').length).toBeGreaterThan(0);
    expect(detail().queryByRole('link', { name: /photo|camera|retake/i })).not.toBeInTheDocument();
    expect(detail().queryByRole('button', { name: /take|retake|submit/i })).not.toBeInTheDocument();
  });

  it('notification deep link opens the camera for the step', async () => {
    renderApp('proof_arrival', job('AV-2044', '/proof/visit_office'));
    expect(await screen.findByRole('dialog', { name: 'Arrival photo' })).toBeInTheDocument();
  });

  it('old /evidence links redirect to the camera flow', async () => {
    renderApp('qc_rework', job('AV-2035', '/evidence'));
    expect(await screen.findByRole('dialog', { name: 'Retake photos' })).toBeInTheDocument();
  });
});

describe('field proof: real device camera', () => {
  const stop = vi.fn();
  afterEach(() => {
    stop.mockReset();
    delete (navigator as unknown as { mediaDevices?: unknown }).mediaDevices;
  });

  it('asks only for video, explains first, and stops the camera stream when capture closes', async () => {
    const getUserMedia = vi.fn().mockResolvedValue({
      getTracks: () => [{ stop }],
      getVideoTracks: () => [{ stop, addEventListener: () => {} }],
    });
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true });
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    const { user, router } = renderApp('proof_mismatch', job('AV-2041', '/proof/visit_office'), (w) => ({ ...w, simulation: { ...w.simulation, enabled: false } }));
    expect(await screen.findByText('Before you take the photo')).toBeInTheDocument();
    expect(screen.queryByTestId('sim-banner')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(1));
    expect(getUserMedia.mock.calls[0][0]).toMatchObject({ audio: false, video: { facingMode: { ideal: 'environment' } } });
    await user.click(screen.getByRole('button', { name: 'Close camera' }));
    await waitFor(() => expect(router.state.location.pathname).not.toMatch(/proof/));
    expect(stop).toHaveBeenCalled();
  });

  it('unsupported browser gets a clear message', async () => {
    const { user } = renderApp('proof_mismatch', job('AV-2041', '/proof/visit_office'), (w) => ({ ...w, simulation: { ...w.simulation, enabled: false } }));
    const cont = await screen.findByRole('button', { name: 'Continue' }).catch(() => null);
    if (cont) await user.click(cont);
    expect(await screen.findByText(/This browser cannot open the camera|Camera needs a secure page/)).toBeInTheDocument();
  });
});
