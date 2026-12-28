import { useState, type FormEvent } from 'react';
import { api, setUserToken } from '../lib/api';
import type { PublicUser } from '../types';

interface AuthPanelProps {
  title?: string;
  subtitle?: string;
  accent?: 'gold' | 'purple';
  initialMode?: 'login' | 'register';
  onAuthenticated: (user: PublicUser) => void;
}

export function AuthPanel({
  title = 'Member Account',
  subtitle = 'Sign in or create a free account to track Golden (3 months) & Diamond (6 months) memberships and request dramas.',
  accent = 'gold',
  initialMode = 'login',
  onAuthenticated,
}: AuthPanelProps) {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const accentBorder = accent === 'purple' ? 'border-[#A855F7]/30' : 'border-[#D4AF37]/30';
  const accentBtn =
    accent === 'purple'
      ? 'bg-[#A855F7] text-white hover:bg-[#B872F9]'
      : 'bg-[#D4AF37] text-[#090805] hover:bg-[#E5C35A]';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res =
        mode === 'register'
          ? await api.register({
              name,
              email,
              password,
              whatsappNumber: whatsappNumber.trim() || undefined,
            })
          : await api.login({ email, password });
      setUserToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={`mx-auto w-full max-w-md rounded-xl border ${accentBorder} bg-[#0B0B0F] p-6 sm:p-8`}>
      <h2 className="font-display text-3xl font-semibold text-[#F4F2ED]">{title}</h2>
      <p className="mt-2 text-sm leading-relaxed text-zinc-400">{subtitle}</p>

      <div className="mt-6 grid grid-cols-2 gap-1 rounded-lg bg-white/[0.04] p-1">
        <button
          type="button"
          onClick={() => {
            setMode('login');
            setError('');
          }}
          className={`rounded-md py-2 text-xs font-semibold transition-colors cursor-pointer ${
            mode === 'login' ? 'bg-white/10 text-[#F4F2ED]' : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          Sign In
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('register');
            setError('');
          }}
          className={`rounded-md py-2 text-xs font-semibold transition-colors cursor-pointer ${
            mode === 'register' ? 'bg-white/10 text-[#F4F2ED]' : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          Create Account
        </button>
      </div>

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        {mode === 'register' && (
          <>
            <div>
              <label htmlFor="auth-name" className="block text-xs font-medium text-zinc-300">
                Full Name
              </label>
              <input
                id="auth-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Amina Tariq"
                className="mt-1.5 w-full rounded-md border border-white/10 bg-[#060608] px-3.5 py-2.5 text-sm text-[#F4F2ED] placeholder:text-zinc-500 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="auth-whatsapp" className="block text-xs font-medium text-zinc-300">
                WhatsApp Number <span className="text-zinc-500 font-normal">(for membership groups)</span>
              </label>
              <input
                id="auth-whatsapp"
                type="tel"
                value={whatsappNumber}
                onChange={(e) => setWhatsappNumber(e.target.value)}
                placeholder="+923001234567"
                className="mt-1.5 font-mono-tabular w-full rounded-md border border-white/10 bg-[#060608] px-3.5 py-2.5 text-sm text-[#F4F2ED] placeholder:text-zinc-500 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>
          </>
        )}

        <div>
          <label htmlFor="auth-email" className="block text-xs font-medium text-zinc-300">
            Email Address
          </label>
          <input
            id="auth-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="mt-1.5 w-full rounded-md border border-white/10 bg-[#060608] px-3.5 py-2.5 text-sm text-[#F4F2ED] placeholder:text-zinc-500 focus:border-[#D4AF37] focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="auth-password" className="block text-xs font-medium text-zinc-300">
            Password
          </label>
          <input
            id="auth-password"
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Minimum 8 characters"
            className="mt-1.5 w-full rounded-md border border-white/10 bg-[#060608] px-3.5 py-2.5 text-sm text-[#F4F2ED] placeholder:text-zinc-500 focus:border-[#D4AF37] focus:outline-none"
          />
        </div>

        {error && (
          <p role="alert" className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={loading}
          className={`w-full rounded-md py-2.5 text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer ${accentBtn}`}
        >
          {loading
            ? 'Please wait...'
            : mode === 'register'
              ? 'Create Member Account'
              : 'Sign In'}
        </button>
      </form>
    </div>
  );
}
