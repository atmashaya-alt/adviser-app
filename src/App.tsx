import { useEffect, useState, lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { supabase } from './lib/supabase';
import type { Session } from '@supabase/supabase-js';
import Login from './pages/Login';
import Layout from './components/Layout';

const Dashboard               = lazy(() => import('./pages/Dashboard'));
const Pipeline                 = lazy(() => import('./pages/Pipeline'));
const ClientList                = lazy(() => import('./pages/ClientList'));
const ClientDetail               = lazy(() => import('./pages/ClientDetail'));
const NewClient                   = lazy(() => import('./pages/NewClient'));
const StageUpdate                  = lazy(() => import('./pages/StageUpdate'));
const ActivityLog                   = lazy(() => import('./pages/ActivityLog'));
const Production                     = lazy(() => import('./pages/Production'));
const Commission                      = lazy(() => import('./pages/Commission'));
const Ops                              = lazy(() => import('./pages/Ops'));
const Inbox                             = lazy(() => import('./pages/Inbox'));
const Leads                              = lazy(() => import('./pages/Leads'));
const GroupSchemes                       = lazy(() => import('./pages/GroupSchemes'));
const AuthRequests                        = lazy(() => import('./pages/AuthRequests'));
const Claims                               = lazy(() => import('./pages/Claims'));
const Compliance                            = lazy(() => import('./pages/Compliance'));
const EstateCosts                            = lazy(() => import('./pages/EstateCosts'));
const CalendarPage                            = lazy(() => import('./pages/Calendar'));
const AdviserProfile                           = lazy(() => import('./pages/AdviserProfile'));
const Consult                                   = lazy(() => import('./pages/Consult'));
const Forum                                      = lazy(() => import('./pages/Forum'));
const Counsel                                     = lazy(() => import('./pages/Counsel'));
const FNACapture                                   = lazy(() => import('./pages/FNACapture'));
const FNAWizard                                     = lazy(() => import('./pages/FNAWizard'));
const RoaBuilder                                     = lazy(() => import('./pages/RoaBuilder'));
const PublicCalc                                     = lazy(() => import('./pages/PublicCalc'));
const AdvisoryCompliance                              = lazy(() => import('./pages/AdvisoryCompliance'));
const AdviserTools                                     = lazy(() => import('./pages/AdviserTools'));
const PostQuote                                         = lazy(() => import('./pages/PostQuote'));
const QuoteAnalysis                                      = lazy(() => import('./pages/QuoteAnalysis'));
const SlotManager                                         = lazy(() => import('./pages/SlotManager'));
const UnderwritingDisclosure                               = lazy(() => import('./pages/UnderwritingDisclosure'));
const SuggestPartner                                         = lazy(() => import('./pages/SuggestPartner'));
const Tasks                                                   = lazy(() => import('./pages/Tasks'));
const Workflows                                                = lazy(() => import('./pages/Workflows'));
const CrmMeetings                                               = lazy(() => import('./pages/CrmMeetings'));
const GenerateDocs                                               = lazy(() => import('./pages/GenerateDocs'));

function RouteFallback() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#0F1E19]">
      <div className="w-8 h-8 border-2 border-[#059669] border-t-transparent rounded-full animate-spin" />
    </div>
  );
}

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));

    // Session passthrough from landing page / Scrap3 via URL hash
    const params = new URLSearchParams(window.location.hash.substring(1));
    const accessToken  = params.get('access_token');
    const refreshToken = params.get('refresh_token');
    if (accessToken && refreshToken) {
      supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken })
        .catch(() => supabase.auth.getSession().then(({ data }) => setSession(data.session)))
        .finally(() => {
          window.history.replaceState(null, '', window.location.pathname + window.location.search);
        });
    } else {
      supabase.auth.getSession().then(({ data }) => setSession(data.session));
    }

    return () => subscription.unsubscribe();
  }, []);

  if (session === undefined) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0F1E19]">
        <div className="w-8 h-8 border-2 border-[#059669] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <BrowserRouter>
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/calc" element={<PublicCalc />} />
          {!session ? (
            <>
              <Route path="/login" element={<Login />} />
              <Route path="*" element={<Navigate to="/login" replace />} />
            </>
          ) : (
            <Route element={<Layout />}>
              <Route path="/" element={<Navigate to="/dashboard" replace />} />
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/pipeline" element={<Pipeline />} />
              <Route path="/clients" element={<ClientList />} />
              <Route path="/clients/new" element={<NewClient />} />
              <Route path="/clients/:saId" element={<ClientDetail />} />
              <Route path="/clients/:saId/stage" element={<StageUpdate />} />
              <Route path="/clients/:saId/fna" element={<FNACapture />} />
              <Route path="/fna/new" element={<FNAWizard />} />
              <Route path="/fna/:id" element={<FNAWizard />} />
              <Route path="/roa/:fnaId" element={<RoaBuilder />} />
              <Route path="/clients/:saId/disclosure/:fnaId" element={<UnderwritingDisclosure />} />
              <Route path="/clients/:saId/post-quote/:fnaId" element={<PostQuote />} />
              <Route path="/clients/:saId/quotes/:fnaId" element={<QuoteAnalysis />} />
              <Route path="/clients/:saId/activity" element={<ActivityLog />} />
              <Route path="/production" element={<Production />} />
              <Route path="/commission" element={<Commission />} />
              <Route path="/ops" element={<Ops />} />
              <Route path="/inbox" element={<Inbox />} />
              <Route path="/leads" element={<Leads />} />
              <Route path="/group-schemes" element={<GroupSchemes />} />
              <Route path="/auth-requests" element={<AuthRequests />} />
              <Route path="/claims" element={<Claims />} />
              <Route path="/compliance" element={<Compliance />} />
              <Route path="/estate-calc" element={<EstateCosts />} />
              <Route path="/calendar" element={<CalendarPage />} />
              <Route path="/slots" element={<SlotManager />} />
              <Route path="/profile" element={<AdviserProfile />} />
              <Route path="/consult" element={<Consult />} />
              <Route path="/forum" element={<Forum />} />
              <Route path="/counsel" element={<Counsel />} />
              <Route path="/advisory-compliance" element={<AdvisoryCompliance />} />
              <Route path="/tools" element={<AdviserTools />} />
              <Route path="/tools/suggest-partner" element={<SuggestPartner />} />
              <Route path="/tasks"         element={<Tasks />} />
              <Route path="/workflows"     element={<Workflows />} />
              <Route path="/crm-meetings"  element={<CrmMeetings />} />
              <Route path="/generate-docs" element={<GenerateDocs />} />
              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Route>
          )}
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
