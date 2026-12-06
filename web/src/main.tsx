import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import './styles.css';
import { api } from './api';
import { Layout } from './components/Layout';
import { Spinner } from './components/ui';
import { LoginPage } from './pages/Login';
import { OverviewPage } from './pages/Overview';
import { JobsPage } from './pages/Jobs';
import { JobDetailPage } from './pages/JobDetail';
import { ApplicationsPage } from './pages/Applications';
import { ReportsPage } from './pages/Reports';
import { RunsPage } from './pages/Runs';
import { SettingsPage } from './pages/Settings';

const qc = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: (n, e) => (e as { status?: number }).status !== 401 && n < 2, refetchOnWindowFocus: true } },
});

function Protected() {
  const nav = useNavigate();
  const me = useQuery({ queryKey: ['me'], queryFn: () => api<{ username: string }>('/auth/me'), retry: false });
  const [kicked, setKicked] = useState(false);
  useEffect(() => {
    const h = () => setKicked(true);
    window.addEventListener('jp:unauthorized', h);
    return () => window.removeEventListener('jp:unauthorized', h);
  }, []);
  useEffect(() => {
    if (kicked || me.isError) nav('/login', { replace: true });
  }, [kicked, me.isError, nav]);
  if (me.isLoading) return <Spinner label="Checking your session" />;
  if (!me.data) return null;
  return <Layout username={me.data.username} />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={qc}>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route element={<Protected />}>
            <Route index element={<OverviewPage />} />
            <Route path="jobs" element={<JobsPage />} />
            <Route path="jobs/:id" element={<JobDetailPage />} />
            <Route path="applications" element={<ApplicationsPage />} />
            <Route path="reports" element={<ReportsPage />} />
            <Route path="runs" element={<RunsPage />} />
            <Route path="settings" element={<SettingsPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
