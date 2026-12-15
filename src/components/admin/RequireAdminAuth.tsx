import type { ReactNode } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useAdminAuth } from '../../context/AdminAuthContext';
import type { AdminRole } from '../../lib/supabase/schema.types';
import { sanitizeAdminRedirectPath } from '../../lib/validation/authRedirect';

interface RequireAdminAuthProps {
  children: ReactNode;
  allowedRoles?: AdminRole[];
}

export function RequireAdminAuth({ children, allowedRoles }: RequireAdminAuthProps) {
  const { isConfigured, loading, session, membership, mfaRequired } = useAdminAuth();
  const location = useLocation();

  if (!isConfigured) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F3F7F4] px-4 py-12">
        <div className="w-full max-w-xl rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-6 sm:p-8 shadow-[var(--shadow-card)]">
          <div className="flex items-center gap-3 text-[#205A3E]">
            <ShieldAlert className="h-6 w-6 shrink-0" aria-hidden="true" />
            <h1 className="text-xl font-bold text-[#17231E]">
              Supabase Connection Required
            </h1>
          </div>

          <p className="mt-3 text-sm text-[#43554D] leading-relaxed">
            The UAT Navigate Administrator Portal requires a live Supabase project for
            authentication, database persistence, Row Level Security, and photograph storage.
          </p>

          <ol className="mt-4 list-decimal pl-5 space-y-2 text-sm text-[#17231E]">
            <li>
              Set <code className="bg-[#F3F7F4] px-1.5 py-0.5 rounded text-xs">VITE_SUPABASE_URL</code>{' '}
              and{' '}
              <code className="bg-[#F3F7F4] px-1.5 py-0.5 rounded text-xs">
                VITE_SUPABASE_PUBLISHABLE_KEY
              </code>{' '}
              in your local <code className="text-xs">.env.local</code> or Vercel environment settings.
            </li>
            <li>
              Run the SQL migrations in <code className="text-xs">supabase/migrations/</code> on
              your Supabase project.
            </li>
            <li>
              Create your first Super Administrator in Supabase Auth and insert their{' '}
              <code className="text-xs">admin_memberships</code> record.
            </li>
          </ol>

          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              to="/"
              className="inline-flex min-h-[42px] items-center justify-center rounded-[var(--radius-control)] bg-[#205A3E] px-4 py-2 text-sm font-medium text-white hover:bg-[#184730]"
            >
              Return to Public Site
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F3F7F4] text-sm text-[#43554D]">
        Verifying administrator session...
      </div>
    );
  }

  if (!session || !membership || mfaRequired) {
    const safeTarget = sanitizeAdminRedirectPath(
      `${location.pathname}${location.search}`,
      '/admin-nav',
    );
    return (
      <Navigate
        to={{ pathname: '/admin-nav/login', hash: '' }}
        replace
        state={{ from: safeTarget }}
      />
    );
  }

  if (allowedRoles && !allowedRoles.includes(membership.role)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F3F7F4] px-4">
        <div className="w-full max-w-md rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-6 text-center shadow-[var(--shadow-card)]">
          <h1 className="text-lg font-bold text-[#17231E]">Insufficient Permissions</h1>
          <p className="mt-2 text-sm text-[#43554D]">
            Your role ({membership.role}) does not have access to this administrative view.
          </p>
          <Link
            to="/admin-nav"
            className="mt-5 inline-flex min-h-[42px] items-center justify-center rounded-[var(--radius-control)] bg-[#205A3E] px-4 py-2 text-sm font-medium text-white"
          >
            Back to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
