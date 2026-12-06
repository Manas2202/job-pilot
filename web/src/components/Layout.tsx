import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { BarChart3, Briefcase, Gauge, KanbanSquare, LogOut, Settings, Zap, Activity } from 'lucide-react';
import { post } from '../api';

const NAV = [
  { to: '/', label: 'Today', icon: Gauge, end: true },
  { to: '/jobs', label: 'Jobs', icon: Briefcase },
  { to: '/applications', label: 'Applications', icon: KanbanSquare },
  { to: '/reports', label: 'Reports', icon: BarChart3 },
  { to: '/runs', label: 'Runs', icon: Activity },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export function Layout({ username }: { username: string }) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const logout = async () => {
    await post('/auth/logout');
    qc.clear();
    nav('/login');
  };
  return (
    <div className="min-h-screen md:flex">
      <aside className="hidden md:flex md:w-56 shrink-0 flex-col border-r border-frost bg-paper sticky top-0 h-screen">
        <div className="flex items-center gap-2 px-5 h-16">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-ink">
            <Zap className="h-4 w-4" style={{ color: '#7fd3df' }} fill="#7fd3df" aria-hidden />
          </span>
          <div className="leading-tight">
            <div className="font-semibold tracking-tight">Flash</div>
            <div className="t-tiny text-mist">job pilot</div>
          </div>
        </div>
        <nav className="flex-1 px-3 py-2 space-y-0.5" aria-label="Main">
          {NAV.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.end}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-md px-3 py-2 text-[0.9rem] font-medium ${isActive ? 'bg-glacier-soft text-glacier-ink' : 'text-slate hover:bg-frost-2 hover:text-ink'}`
              }
            >
              <n.icon className="h-[18px] w-[18px]" aria-hidden />
              {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-frost px-4 py-3 flex items-center justify-between">
          <span className="t-small text-slate truncate">Signed in as {username}</span>
          <button className="btn btn-quiet btn-sm" onClick={logout} aria-label="Sign out" title="Sign out">
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </aside>

      {/* Mobile top bar + bottom nav */}
      <header className="md:hidden sticky top-0 z-20 flex items-center justify-between bg-paper border-b border-frost px-4 h-14">
        <div className="flex items-center gap-2 font-semibold">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-ink">
            <Zap className="h-3.5 w-3.5" style={{ color: '#7fd3df' }} fill="#7fd3df" aria-hidden />
          </span>
          Flash
        </div>
        <button className="btn btn-quiet btn-sm" onClick={logout}>
          Sign out
        </button>
      </header>

      <main className="flex-1 min-w-0 px-4 md:px-8 py-6 pb-24 md:pb-10 max-w-[1320px]">
        <Outlet />
      </main>

      <nav className="md:hidden fixed bottom-0 inset-x-0 z-20 bg-paper border-t border-frost grid grid-cols-6" aria-label="Main">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `flex flex-col items-center gap-0.5 py-2 t-tiny ${isActive ? 'text-glacier-ink' : 'text-slate'}`}>
            <n.icon className="h-5 w-5" aria-hidden />
            {n.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

export function PageHeader({ title, children, sub }: { title: string; sub?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
      <div>
        <h1 className="t-display">{title}</h1>
        {sub && <p className="text-slate mt-1">{sub}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}
