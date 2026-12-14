import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, KeyRound, Lock, Mail } from 'lucide-react';
import { BrandLogo } from '../../components/ui/BrandLogo';
import { Button } from '../../components/ui/Button';
import { useAdminAuth } from '../../context/AdminAuthContext';

export function AdminLoginPage() {
  const {
    isConfigured,
    loading,
    session,
    membership,
    mfaRequired,
    authNotice,
    signIn,
    verifyMfa,
    sendPasswordReset,
  } = useAdminAuth();

  const navigate = useNavigate();
  const location = useLocation();
  const fromPath =
    (location.state as { from?: string } | null)?.from ?? '/admin-nav';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resetMode, setResetMode] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  useEffect(() => {
    let robotsMeta = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (!robotsMeta) {
      robotsMeta = document.createElement('meta');
      robotsMeta.name = 'robots';
      document.head.appendChild(robotsMeta);
    }
    robotsMeta.content = 'noindex, nofollow';

    return () => {
      if (robotsMeta) {
        robotsMeta.content = 'index, follow';
      }
    };
  }, []);

  if (!loading && session && membership && !mfaRequired) {
    return <Navigate to={fromPath} replace />;
  }

  const handleLoginSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    setInfoMessage(null);

    if (!email.trim() || !password) {
      setErrorMessage('Enter both your administrator email and password.');
      return;
    }

    setSubmitting(true);
    const outcome = await signIn(email, password);
    setSubmitting(false);

    if (outcome.status === 'signed_in') {
      navigate(fromPath, { replace: true });
      return;
    }

    if (outcome.status === 'mfa_required') {
      setInfoMessage('Enter the 6-digit verification code from your authenticator app.');
      return;
    }

    setErrorMessage(outcome.message ?? 'Sign-in failed.');
  };

  const handleMfaSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);

    if (!mfaCode.trim()) {
      setErrorMessage('Enter your 6-digit authenticator code.');
      return;
    }

    setSubmitting(true);
    const result = await verifyMfa(mfaCode);
    setSubmitting(false);

    if (!result.ok) {
      setErrorMessage(result.error ?? 'Verification code rejected.');
      return;
    }

    navigate(fromPath, { replace: true });
  };

  const handleResetSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    setInfoMessage(null);

    if (!email.trim()) {
      setErrorMessage('Enter your administrator email address.');
      return;
    }

    setSubmitting(true);
    const res = await sendPasswordReset(email);
    setSubmitting(false);

    if (!res.ok) {
      setErrorMessage(res.error ?? 'Could not send reset email.');
      return;
    }

    setInfoMessage(
      'If that email belongs to an administrator account, a password reset link has been sent.',
    );
  };

  return (
    <div className="min-h-screen flex flex-col justify-center bg-[#F3F7F4] px-4 py-12">
      <div className="mx-auto w-full max-w-md">
        <div className="mb-6 flex items-center justify-between">
          <Link to="/" aria-label="UAT Navigate home">
            <BrandLogo variant="dark" />
          </Link>
          <Link
            to="/"
            className="inline-flex items-center gap-1 text-xs font-medium text-[#205A3E] hover:underline underline-offset-4"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Public Site</span>
          </Link>
        </div>

        <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-6 sm:p-8 shadow-[var(--shadow-card)]">
          <h1 className="text-xl font-bold text-[#17231E]">
            {mfaRequired
              ? 'Two-Factor Verification'
              : resetMode
                ? 'Reset Administrator Password'
                : 'Administrator Sign In'}
          </h1>
          <p className="mt-1.5 text-sm text-[#43554D]">
            {mfaRequired
              ? 'Verify your TOTP authenticator code to access the portal.'
              : 'Restricted to authorized UAT Navigate mappers, reviewers, and administrators.'}
          </p>

          {!isConfigured ? (
            <div className="mt-5 rounded-[var(--radius-control)] border border-[#DCE5DF] bg-[#F3F7F4] p-4 text-xs text-[#43554D] leading-relaxed">
              Supabase environment variables (<code className="font-semibold">VITE_SUPABASE_URL</code>{' '}
              and <code className="font-semibold">VITE_SUPABASE_PUBLISHABLE_KEY</code>) are not
              configured yet. Add them before signing in.
            </div>
          ) : null}

          {authNotice ? (
            <div className="mt-4 rounded-[var(--radius-control)] border border-[#ED2637]/30 bg-[#FDECEE] p-3 text-xs text-[#ED2637]">
              {authNotice}
            </div>
          ) : null}

          {errorMessage ? (
            <div
              role="alert"
              className="mt-4 rounded-[var(--radius-control)] border border-[#ED2637]/30 bg-[#FDECEE] p-3 text-xs text-[#ED2637]"
            >
              {errorMessage}
            </div>
          ) : null}

          {infoMessage ? (
            <div className="mt-4 rounded-[var(--radius-control)] border border-[#39865F]/30 bg-[#E6EFE9] p-3 text-xs text-[#205A3E]">
              {infoMessage}
            </div>
          ) : null}

          {mfaRequired ? (
            <form onSubmit={handleMfaSubmit} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="admin-mfa-code"
                  className="block text-xs font-semibold text-[#17231E]"
                >
                  Authenticator Code
                </label>
                <div className="relative mt-1.5">
                  <KeyRound
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#61736B]"
                    aria-hidden="true"
                  />
                  <input
                    id="admin-mfa-code"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value)}
                    placeholder="6-digit code"
                    className="min-h-[44px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] pl-9 pr-3 text-sm text-[#17231E] focus:border-[#205A3E] focus:outline-none"
                  />
                </div>
              </div>

              <Button
                type="submit"
                variant="primary"
                size="md"
                className="w-full"
                disabled={submitting}
              >
                {submitting ? 'Verifying...' : 'Verify Code'}
              </Button>
            </form>
          ) : resetMode ? (
            <form onSubmit={handleResetSubmit} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="admin-reset-email"
                  className="block text-xs font-semibold text-[#17231E]"
                >
                  Administrator Email
                </label>
                <div className="relative mt-1.5">
                  <Mail
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#61736B]"
                    aria-hidden="true"
                  />
                  <input
                    id="admin-reset-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@example.edu.ng"
                    className="min-h-[44px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] pl-9 pr-3 text-sm text-[#17231E] focus:border-[#205A3E] focus:outline-none"
                  />
                </div>
              </div>

              <Button
                type="submit"
                variant="primary"
                size="md"
                className="w-full"
                disabled={submitting || !isConfigured}
              >
                {submitting ? 'Sending...' : 'Send Password Reset Link'}
              </Button>

              <button
                type="button"
                onClick={() => {
                  setResetMode(false);
                  setErrorMessage(null);
                  setInfoMessage(null);
                }}
                className="block w-full text-center text-xs font-medium text-[#205A3E] hover:underline underline-offset-4 cursor-pointer"
              >
                Back to Sign In
              </button>
            </form>
          ) : (
            <form onSubmit={handleLoginSubmit} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="admin-login-email"
                  className="block text-xs font-semibold text-[#17231E]"
                >
                  Email Address
                </label>
                <div className="relative mt-1.5">
                  <Mail
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#61736B]"
                    aria-hidden="true"
                  />
                  <input
                    id="admin-login-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@example.edu.ng"
                    className="min-h-[44px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] pl-9 pr-3 text-sm text-[#17231E] focus:border-[#205A3E] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="admin-login-password"
                  className="block text-xs font-semibold text-[#17231E]"
                >
                  Password
                </label>
                <div className="relative mt-1.5">
                  <Lock
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#61736B]"
                    aria-hidden="true"
                  />
                  <input
                    id="admin-login-password"
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="min-h-[44px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] pl-9 pr-3 text-sm text-[#17231E] focus:border-[#205A3E] focus:outline-none"
                  />
                </div>
              </div>

              <Button
                type="submit"
                variant="primary"
                size="md"
                className="w-full"
                disabled={submitting || !isConfigured}
              >
                {submitting ? 'Signing in...' : 'Sign In to Admin Portal'}
              </Button>

              <div className="pt-1 flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setResetMode(true);
                    setErrorMessage(null);
                    setInfoMessage(null);
                  }}
                  className="font-medium text-[#205A3E] hover:underline underline-offset-4 cursor-pointer"
                >
                  Forgot password?
                </button>
                <span className="text-[#61736B]">Invite-only access</span>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
