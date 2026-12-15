import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const authMock = vi.hoisted(() => ({
  getSession: vi.fn(),
  signInWithPassword: vi.fn(),
  signOut: vi.fn(),
  onAuthStateChange: vi.fn(),
  getAuthenticatorAssuranceLevel: vi.fn(),
  listFactors: vi.fn(),
  fromMock: vi.fn(),
  authStateCallback: null as null | ((event: string, session: unknown) => void),
}));

vi.mock('../lib/supabase/client', () => {
  const client = {
    auth: {
      getSession: authMock.getSession,
      signInWithPassword: authMock.signInWithPassword,
      signOut: authMock.signOut,
      onAuthStateChange: authMock.onAuthStateChange,
      mfa: {
        getAuthenticatorAssuranceLevel: authMock.getAuthenticatorAssuranceLevel,
        listFactors: authMock.listFactors,
      },
    },
    from: authMock.fromMock,
  };

  return {
    isSupabaseConfigured: true,
    SUPABASE_CONFIG_STATUS: {
      hasUrl: true,
      hasPublishableKey: true,
      isConfigured: true,
      usingLegacyAnonKeyFallback: false,
      keyConflictWarning: null,
      hostLabel: 'example.supabase.co',
      googleMapsConfigured: false,
      appEnv: 'test',
    },
    getSupabaseClient: () => client,
    runSupabaseConnectionDiagnostics: vi.fn(),
  };
});

import { AdminAuthProvider, useAdminAuth } from '../context/AdminAuthContext';
import { AdminLoginPage } from '../pages/admin/AdminLoginPage';
import {
  fetchPublicDirectory,
  fetchPublicNavigationGraph,
} from '../lib/services/campusDataService';

function createMembershipQueryMock(result: { data: unknown; error: unknown }) {
  const maybeSingle = vi.fn().mockResolvedValue(result);
  const eq = vi.fn().mockReturnValue({ maybeSingle });
  const select = vi.fn().mockReturnValue({ eq });
  return { select, eq, maybeSingle };
}

function AuthStatusProbe() {
  const { loading, membership, session } = useAdminAuth();
  return (
    <div>
      <span data-testid="probe-loading">{String(loading)}</span>
      <span data-testid="probe-session">{session?.user?.id ?? 'none'}</span>
      <span data-testid="probe-role">{membership?.role ?? 'none'}</span>
    </div>
  );
}

describe('Phase 4.2 Auth Permissions, Race Elimination & Error Consolidation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authMock.authStateCallback = null;
    authMock.getSession.mockResolvedValue({ data: { session: null }, error: null });
    authMock.signOut.mockResolvedValue({ error: null });
    authMock.getAuthenticatorAssuranceLevel.mockResolvedValue({
      data: { currentLevel: 'aal1', nextLevel: 'aal1' },
      error: null,
    });
    authMock.listFactors.mockResolvedValue({ data: { totp: [] }, error: null });
    authMock.onAuthStateChange.mockImplementation((cb) => {
      authMock.authStateCallback = cb;
      cb('INITIAL_SESSION', null);
      return {
        data: {
          subscription: {
            unsubscribe: vi.fn(),
          },
        },
      };
    });
  });

  it('shows a single consolidated PostgreSQL 42501 alert and queries admin_memberships only once during signIn race', async () => {
    const queryChain = createMembershipQueryMock({
      data: null,
      error: {
        code: '42501',
        message: 'permission denied for table admin_memberships',
        hint: null,
      },
    });
    authMock.fromMock.mockReturnValue(queryChain);

    authMock.signInWithPassword.mockImplementation(async () => {
      const nextSession = {
        access_token: 'tok-42501',
        user: {
          id: '3fec0445-dacc-44fa-ab47-71fd8704ff55',
          email: 'wikistech07@gmail.com',
        },
      };
      // Simulate real Supabase JS dispatching SIGNED_IN synchronously before signInWithPassword returns
      authMock.authStateCallback?.('SIGNED_IN', nextSession);
      return { data: { session: nextSession, user: nextSession.user }, error: null };
    });

    render(
      <MemoryRouter initialEntries={['/admin-nav/login']}>
        <AdminAuthProvider>
          <AdminLoginPage />
        </AdminAuthProvider>
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText('Email Address'), {
      target: { value: 'wikistech07@gmail.com' },
    });
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'ValidPass123!' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign In to Admin Portal' }));

    await waitFor(() => {
      const alerts = screen.getAllByRole('alert');
      expect(alerts).toHaveLength(1);
      expect(alerts[0]).toHaveTextContent(/42501/i);
      expect(alerts[0]).toHaveTextContent(/0008_phase4_2_schema_table_grants\.sql/i);
    });

    expect(queryChain.maybeSingle).toHaveBeenCalledTimes(1);
    expect(authMock.signOut).toHaveBeenCalledTimes(1);
  });

  it('grants active super_admin session cleanly after table grants are in place', async () => {
    const queryChain = createMembershipQueryMock({
      data: {
        id: 'mem-1',
        user_id: '3fec0445-dacc-44fa-ab47-71fd8704ff55',
        email: 'wikistech07@gmail.com',
        full_name: 'UAT Super Administrator',
        role: 'super_admin',
        is_active: true,
      },
      error: null,
    });
    authMock.fromMock.mockReturnValue(queryChain);

    authMock.signInWithPassword.mockImplementation(async () => {
      const nextSession = {
        access_token: 'tok-ok',
        user: {
          id: '3fec0445-dacc-44fa-ab47-71fd8704ff55',
          email: 'wikistech07@gmail.com',
        },
      };
      authMock.authStateCallback?.('SIGNED_IN', nextSession);
      return { data: { session: nextSession, user: nextSession.user }, error: null };
    });

    render(
      <MemoryRouter initialEntries={['/admin-nav/login']}>
        <AdminAuthProvider>
          <AdminLoginPage />
          <AuthStatusProbe />
        </AdminAuthProvider>
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText('Email Address'), {
      target: { value: 'wikistech07@gmail.com' },
    });
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'ValidPass123!' },
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Sign In to Admin Portal' }));
    });

    await waitFor(() => {
      expect(screen.getByTestId('probe-role')).toHaveTextContent('super_admin');
      expect(screen.getByTestId('probe-session')).toHaveTextContent(
        '3fec0445-dacc-44fa-ab47-71fd8704ff55',
      );
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(queryChain.maybeSingle).toHaveBeenCalledTimes(1);
  });

  it('rejects inactive administrator accounts and signs them out cleanly', async () => {
    const queryChain = createMembershipQueryMock({
      data: {
        id: 'mem-inactive',
        user_id: 'uid-inactive',
        email: 'suspended@uat.edu.ng',
        full_name: 'Suspended User',
        role: 'campus_mapper',
        is_active: false,
      },
      error: null,
    });
    authMock.fromMock.mockReturnValue(queryChain);

    authMock.signInWithPassword.mockResolvedValue({
      data: {
        session: { access_token: 'tok-inact', user: { id: 'uid-inactive' } },
        user: { id: 'uid-inactive' },
      },
      error: null,
    });

    render(
      <MemoryRouter initialEntries={['/admin-nav/login']}>
        <AdminAuthProvider>
          <AdminLoginPage />
        </AdminAuthProvider>
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText('Email Address'), {
      target: { value: 'suspended@uat.edu.ng' },
    });
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'ValidPass123!' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign In to Admin Portal' }));

    await waitFor(() => {
      const alerts = screen.getAllByRole('alert');
      expect(alerts).toHaveLength(1);
      expect(alerts[0]).toHaveTextContent(/suspended/i);
    });
    expect(authMock.signOut).toHaveBeenCalledTimes(1);
  });

  it('surfaces public 42501 permission errors clearly instead of returning silent empty success', async () => {
    const errorChain = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({
        data: null,
        error: { code: '42501', message: 'permission denied for table campuses' },
      }),
      then: (resolve: (value: unknown) => void) =>
        resolve({
          data: null,
          error: { code: '42501', message: 'permission denied for table campus_locations' },
        }),
    };
    authMock.fromMock.mockReturnValue(errorChain);

    const directory = await fetchPublicDirectory();
    expect(directory.error).toContain('42501');
    expect(directory.error).toContain('permission denied');

    const graph = await fetchPublicNavigationGraph();
    expect(graph.error).toContain('42501');
    expect(graph.error).toContain('permission denied');
  });
});
