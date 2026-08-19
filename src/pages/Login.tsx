import { useState } from 'react';
import { supabase } from '../lib/supabase';
import P3Logo from '../components/P3Logo';

export default function Login() {
  const [email, setEmail]     = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState('');

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) setError(error.message);
    setLoading(false);
  }

  return (
    <div className="min-h-screen bg-[#0F1E19] flex flex-col items-center justify-center px-4">
      <div className="mb-8 text-center">
        <P3Logo size={72} className="mx-auto mb-3" />
        <div className="text-white font-bold text-xl tracking-tight">
          PARTRIDG<span className="text-[#059669]">3</span>
        </div>
        <div className="text-[#4A6B5E] text-sm mt-1">Adviser App</div>
      </div>

      <div className="w-full max-w-sm card p-6">
        <div className="label mb-4">Sign In</div>
        <form onSubmit={handleLogin} className="space-y-4">
          <input
            type="email" placeholder="Email address" value={email}
            onChange={e => setEmail(e.target.value)}
            className="input" required
          />
          <input
            type="password" placeholder="Password" value={password}
            onChange={e => setPassword(e.target.value)}
            className="input" required
          />
          {error && <p className="text-red-400 text-xs">{error}</p>}
          <button type="submit" disabled={loading} className="btn-primary">
            {loading ? 'Signing in…' : 'Sign In'}
          </button>
        </form>
      </div>

      <p className="text-[#2D4A3E] text-xs mt-6">Adviser access only · Partridg3</p>
    </div>
  );
}
