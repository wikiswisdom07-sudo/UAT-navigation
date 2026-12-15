import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff, KeyRound, Lock, Mail } from 'lucide-react';
import { BrandLogo } from '../../components/ui/BrandLogo';
import { Button } from '../../components/ui/Button';
import { useAdminAuth } from '../../context/AdminAuthContext';
import {
  detectRecoveryIntentInUrl,
  sanitizeAdminRedirectPath,
} from '../../lib/validation/authRedirect';

export function AdminLoginPage() {
  const {
    isConfigured,
    loading,
    session,
    membership,
    mfaRequired,
    passwordRecoveryActive,
    authNotice,
    signIn,
    verifyMfa,
    sendPasswordReset,
    updateRecoveredPassword,
    dismissRecoveryMode,
    refreshAuth,
    signOut,
  } = useAdminAuth();

  const navigate = useNavigate();
  const location = useLocation();
  const rawFrom = (location.state as { from?: string } | null)?.from;
  const fromPath = sanitizeAdminRedirectPath(rawFrom, '/admin-nav');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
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

    // Strip inherited public-section hashes (e.g., #places) when visiting /admin-nav/login
    if (location.hash && !detectRecoveryIntentInUrl({ hash: location.hash, search: location.search })) {
      window.history.replaceState(
        window.history.state,
        '',
        `${location.pathname}${location.search}`,
      );
    }

    return () => {
      if (robotsMeta) {
        robotsMeta.content = 'index, follow';
      }
    };
  }, [location.hash, location.pathname, location.search]);

  if (
    !loading &&
    session &&
    membership &&
    !mfaRequired &&
    !passwordRecoveryActive
  ) {
    return <Navigate to={fromPath} replace />;
  }

  const handleLoginSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setErrorMessage(null);
    setInfoMessage(null);

    if (!email.trim() || !password) {
      setErrorMessage('Enter both your administrator email and password.');
      return;
    }

    setSubmitting(true);
    try {
      const outcome = await signIn(email, password);

      if (outcome.status === 'signed_in') {
        navigate(fromPath, { replace: true });
        return;
      }

      if (outcome.status === 'mfa_required') {
        setInfoMessage('Enter the 6-digit verification code from your authenticator app.');
        return;
      }

      setErrorMessage(outcome.message ?? 'Sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleMfaSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setErrorMessage(null);

    if (!mfaCode.trim()) {
      setErrorMessage('Enter your 6-digit authenticator code.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await verifyMfa(mfaCode);
      if (!result.ok) {
        setErrorMessage(result.error ?? 'Verification code rejected.');
        return;
      }
      navigate(fromPath, { replace: true });
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setErrorMessage(null);
    setInfoMessage(null);

    if (!email.trim()) {
      setErrorMessage('Enter your administrator email address.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await sendPasswordReset(email);
      if (!res.ok) {
        setErrorMessage(res.error ?? 'Could not send reset email.');
        return;
      }

      setInfoMessage(
        'If that email belongs to an administrator account, a password reset link has been sent.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecoveryPasswordSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setErrorMessage(null);
    setInfoMessage(null);

    if (newPassword.length < 8) {
      setErrorMessage('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMessage('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await updateRecoveredPassword(newPassword);
      if (!res.ok) {
        setErrorMessage(res.error ?? 'Could not update password.');
        return;
      }

      setNewPassword('');
      setConfirmPassword('');
      window.history.replaceState(window.history.state, '', '/admin-nav/login');
      setInfoMessage('Password updated successfully.');
      if (membership && !mfaRequired) {
        navigate(fromPath, { replace: true });
      }
    } finally {
      setSubmitting(false);
    }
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
            {passwordRecoveryActive
              ? 'Set New Administrator Password'
              : mfaRequired
                ? 'Two-Factor Verification'
                : resetMode
                  ? 'Reset Administrator Password'
                  : 'Administrator Sign In'}
          </h1>
          <p className="mt-1.5 text-sm text-[#43554D]">
            {passwordRecoveryActive
              ? 'Choose a strong password for your UAT Navigate administrator account.'
              : mfaRequired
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

          {(() => {
            const activeErrorNotice = errorMessage ?? authNotice;
            if (!activeErrorNotice) return null;
            return (
              <div
                role="alert"
                className="mt-4 rounded-[var(--radius-control)] border border-[#ED2637]/30 bg-[#FDECEE] p-3 text-xs text-[#ED2637] space-y-2"
              >
                <p>{activeErrorNotice}</p>
                {session && !membership ? (
                  <div className="flex flex-wrap gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setErrorMessage(null);
                        void refreshAuth();
                      }}
                      className="font-semibold underline underline-offset-2 text-[#205A3E] cursor-pointer"
                    >
                      Re-check Membership
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setErrorMessage(null);
                        void signOut();
                      }}
                      className="font-semibold underline underline-offset-2 text-[#ED2637] cursor-pointer"
                    >
                      Sign Out
                    </button>
                  </div>
                ) : null}
              </div>
            );
          })()}

          {infoMessage ? (
            <div className="mt-4 rounded-[var(--radius-control)] border border-[#39865F]/30 bg-[#E6EFE9] p-3 text-xs text-[#205A3E]">
              {infoMessage}
            </div>
          ) : null}

          {passwordRecoveryActive ? (
            <form onSubmit={handleRecoveryPasswordSubmit} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="admin-recovery-password"
                  className="block text-xs font-semibold text-[#17231E]"
                >
                  New Password (minimum 8 characters)
                </label>
                <div className="relative mt-1.5">
                  <Lock
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#61736B]"
                    aria-hidden="true"
                  />
                  <input
                    id="admin-recovery-password"
                    type={showNewPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Enter new password"
                    className="min-h-[44px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] pl-9 pr-11 text-sm text-[#17231E] focus:border-[#205A3E] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword((prev) => !prev)}
                    aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded text-[#61736B] hover:text-[#17231E] cursor-pointer"
                  >
                    {showNewPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="admin-recovery-confirm"
                  className="block text-xs font-semibold text-[#17231E]"
                >
                  Confirm New Password
                </label>
                <div className="relative mt-1.5">
                  <Lock
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#61736B]"
                    aria-hidden="true"
                  />
                  <input
                    id="admin-recovery-confirm"
                    type={showNewPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repeat new password"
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
                {submitting ? 'Updating Password...' : 'Save New Password'}
              </Button>

              <button
                type="button"
                onClick={() => {
                  dismissRecoveryMode();
                  window.history.replaceState(window.history.state, '', '/admin-nav/login');
                  void signOut();
                }}
                className="block w-full text-center text-xs font-medium text-[#61736B] hover:text-[#17231E] hover:underline underline-offset-4 cursor-pointer"
              >
                Cancel and return to sign in
              </button>
            </form>
          ) : mfaRequired ? (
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
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="min-h-[44px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] pl-9 pr-11 text-sm text-[#17231E] focus:border-[#205A3E] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded text-[#61736B] hover:text-[#17231E] cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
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

