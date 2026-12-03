import { Link, Navigate, Outlet, type RouteObject } from 'react-router-dom';
import { Toaster } from 'sonner';
import { Compass } from '@phosphor-icons/react';
import { AppShell } from './AppShell';
import { DEMO_ENABLED } from './env';
import { useWorld } from './store-context';
import { DemoDock, DemoPage } from '@/demo/DemoPanel';
import { AutoResponder } from '@/demo/AutoResponder';
import { WelcomePage } from '@/features/auth/WelcomePage';
import { WorkLayout, WorkIndexPanel } from '@/features/jobs/MyWorkPage';
import { JobDetailPage } from '@/features/jobs/JobDetailPage';
import { StepProofPage } from '@/features/proof/StepProofPage';
import { IssueThreadPage, NewIssuePage } from '@/features/issues/IssuePages';
import { HandoverPage } from '@/features/handover/HandoverPage';
import { ConversationPage } from '@/features/communication/ConversationPage';
import { OffersIndexPanel, OffersLayout } from '@/features/offers/OffersPage';
import { OfferDetailPage } from '@/features/offers/OfferDetailPage';
import { NotificationsPage } from '@/features/notifications/NotificationsPage';
import { AccountPage, HelpPage } from '@/features/account/AccountPages';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/patterns';

function Root() {
  return (
    <>
      <Outlet />
      {DEMO_ENABLED && <DemoDock />}
      {DEMO_ENABLED && <AutoResponder />}
      <Toaster position="top-center" closeButton toastOptions={{ className: 'font-sans', duration: 3500 }} />
    </>
  );
}

function RequireSignIn() {
  const signedIn = useWorld((w) => w.signedIn);
  return signedIn ? <AppShell /> : <Navigate to="/welcome" replace />;
}

function NotFound() {
  return (
    <EmptyState
      icon={Compass}
      title="Page not found"
      body="This page doesn't exist in the vendor app."
      action={
        <Button asChild variant="secondary">
          <Link to="/work">Go to My work</Link>
        </Button>
      }
    />
  );
}

const detail = { detail: true };

export const routes: RouteObject[] = [
  {
    element: <Root />,
    children: [
      { path: '/welcome', element: <WelcomePage /> },
      ...(DEMO_ENABLED ? [{ path: '/demo', element: <DemoPage /> }] : []),
      {
        path: '/',
        element: <RequireSignIn />,
        children: [
          { index: true, element: <Navigate to="/work" replace /> },
          {
            path: 'work',
            element: <WorkLayout />,
            children: [
              { index: true, element: <WorkIndexPanel /> },
              { path: ':jobId', element: <JobDetailPage />, handle: detail },
              // Old link kept for bookmarks and notifications: document pages are now camera-only proof.
              { path: ':jobId/evidence', element: <Navigate to="../proof/add_proof" relative="path" replace />, handle: detail },
              { path: ':jobId/proof/:stepId', element: <StepProofPage />, handle: detail },
              { path: ':jobId/issue/new', element: <NewIssuePage />, handle: detail },
              { path: ':jobId/issues/:issueId', element: <IssueThreadPage />, handle: detail },
              { path: ':jobId/handover', element: <HandoverPage />, handle: detail },
              { path: ':jobId/messages', element: <ConversationPage />, handle: detail },
            ],
          },
          {
            path: 'offers',
            element: <OffersLayout />,
            children: [
              { index: true, element: <OffersIndexPanel /> },
              { path: ':offerId', element: <OfferDetailPage />, handle: detail },
            ],
          },
          { path: 'notifications', element: <NotificationsPage /> },
          { path: 'account', element: <AccountPage /> },
          { path: 'account/help', element: <HelpPage />, handle: detail },
          { path: '*', element: <NotFound /> },
        ],
      },
    ],
  },
];
