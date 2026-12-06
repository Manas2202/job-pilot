import { FormEvent, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Zap } from 'lucide-react';
import { post } from '../api';
import { ErrorNote } from '../components/ui';

export function LoginPage() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await post('/auth/login', { username, password });
      await qc.invalidateQueries({ queryKey: ['me'] });
      nav('/', { replace: true });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen grid place-items-center px-4">
      <form onSubmit={submit} className="panel w-full max-w-sm p-6 space-y-4">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-ink">
            <Zap className="h-5 w-5" style={{ color: '#7fd3df' }} fill="#7fd3df" aria-hidden />
          </span>
          <div>
            <h1 className="t-title">Flash</h1>
            <p className="t-small text-slate">Your job search, one screen a day.</p>
          </div>
        </div>
        {error ? <ErrorNote error={error} /> : null}
        <label className="block">
          <span className="t-small font-medium">Username</span>
          <input className="input w-full mt-1" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required />
        </label>
        <label className="block">
          <span className="t-small font-medium">Password</span>
          <input className="input w-full mt-1" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        <button className="btn btn-primary w-full justify-center h-10" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </div>
  );
}
