import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase/client';
import type { AdminRole } from '../lib/supabase/schema.types';
import { detectRecoveryIntentInUrl } from '../lib/validation/authRedirect';

export interface AdminMembershipProfile {
  id: string;
  userId: string;
  email: string;
  fullName: string | null;
  role: AdminRole;
  isActive: boolean;
}

export interface SignInOutcome {
  status: 'signed_in' | 'mfa_required' | 'unauthorized_account' | 'error';
  message?: string;
  factorId?: string;
}

interface AdminAuthContextValue {
  isConfigured: boolean;
  loading: boolean;
  session: Session | null;
  user: User | null;
  membership: AdminMembershipProfile | null;
  mfaRequired: boolean;
  pendingMfaFactorId: string | null;
  passwordRecoveryActive: boolean;
  authNotice: string | null;
  signIn: (email: string, password: string) => Promise<SignInOutcome>;
  verifyMfa: (code: string) => Promise<{ ok: boolean; error?: string }>;
  signOut: () => Promise<void>;
  sendPasswordReset: (email: string) => Promise<{ ok: boolean; error?: string }>;
  updateRecoveredPassword: (newPassword: string) => Promise<{ ok: boolean; error?: string }>;
  dismissRecoveryMode: () => void;
  refreshAuth: () => Promise<void>;
}

const AdminAuthContext = createContext<AdminAuthContextValue | undefined>(undefined);

function mapSignInErrorMessage(rawMessage?: string): string {
  if (!rawMessage) return 'Invalid email or password.';
  const lower = rawMessage.toLowerCase();
  if (lower.includes('failed to fetch') || lower.includes('network')) {
    return 'Unable to reach Supabase authentication. Check your internet connection and project URL.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Email address has not been confirmed yet. Verify your email or confirm the user in Supabase Auth.';
  }
  if (lower.includes('invalid login credentials')) {
    return 'Incorrect email address or password.';
  }
  if (lower.includes('too many requests') || lower.includes('rate limit')) {
    return 'Too many sign-in attempts. Please wait a moment before trying again.';
  }
  return rawMessage;
}

interface SupabaseQueryErrorLike {
  code?: string | null;
  message?: string | null;
  hint?: string | null;
}

function formatMembershipQueryError(err: SupabaseQueryErrorLike): string {
  const code = err.code?.trim() || null;
  const message = err.message?.trim() || 'Unknown database error.';
  const hint = err.hint?.trim() || null;

  if (import.meta.env.DEV) {
    console.error('[UAT Navigate Auth] admin_memberships lookup failed:', {
      code,
      message,
      hint,
    });
  }

  if (code === '42501' || message.toLowerCase().includes('permission denied')) {
    return `Could not verify administrator permissions (PostgreSQL ${code ?? '42501'}: ${message}). Run migration 0008_phase4_2_schema_table_grants.sql in Supabase SQL Editor and retry.`;
  }

  return `Could not verify administrator permissions${code ? ` (${code})` : ''}: ${message}`;
}

export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [membership, setMembership] = useState<AdminMembershipProfile | null>(null);
  const [mfaRequired, setMfaRequired] = useState(false);
  const [pendingMfaFactorId, setPendingMfaFactorId] = useState<string | null>(null);
  const [passwordRecoveryActive, setPasswordRecoveryActive] = useState<boolean>(() =>
    detectRecoveryIntentInUrl(),
  );
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const initialRecoveryUrlRef = useRef<boolean>(detectRecoveryIntentInUrl());
  const signInInProgressRef = useRef<boolean>(false);
  const lastSignInTokenRef = useRef<string | null>(null);
  const inFlightMembershipCheckRef = useRef<Promise<void> | null>(null);

  const loadMembershipAndMfa = useCallback(async (activeSession: Session | null) => {
    const supabase = getSupabaseClient();
    if (!supabase || !activeSession?.user) {
      setMembership(null);
      setMfaRequired(false);
      setPendingMfaFactorId(null);
      setLoading(false);
      return;
    }

    if (inFlightMembershipCheckRef.current) {
      await inFlightMembershipCheckRef.current;
      return;
    }

    const run = (async () => {
      try {
        const { data: aalData } =
          await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
        if (
          aalData &&
          aalData.nextLevel === 'aal2' &&
          aalData.currentLevel !== 'aal2'
        ) {
          const { data: factorsData } = await supabase.auth.mfa.listFactors();
          const totpFactor = factorsData?.totp?.find((f) => f.status === 'verified');
          if (totpFactor) {
            setMfaRequired(true);
            setPendingMfaFactorId(totpFactor.id);
          }
        } else {
          setMfaRequired(false);
          setPendingMfaFactorId(null);
        }

        const { data: memberRow, error: memberError } = await supabase
          .from('admin_memberships')
          .select('id, user_id, email, full_name, role, is_active')
          .eq('user_id', activeSession.user.id)
          .maybeSingle();

        if (memberError) {
          setMembership(null);
          setAuthNotice(formatMembershipQueryError(memberError));
        } else if (!memberRow) {
          setMembership(null);
          setAuthNotice(
            'Your account is signed in, but does not have an administrator membership record.',
          );
        } else if (!memberRow.is_active) {
          setMembership(null);
          setAuthNotice(
            'Your administrator account is currently suspended. Contact a Super Administrator.',
          );
        } else {
          setMembership({
            id: memberRow.id,
            userId: memberRow.user_id,
            email: memberRow.email,
            fullName: memberRow.full_name,
            role: memberRow.role,
            isActive: memberRow.is_active,
          });
          setAuthNotice(null);
        }
      } catch (err) {
        if (import.meta.env.DEV) {
          console.error('[UAT Navigate Auth] Unexpected membership lookup error:', {
            message: err instanceof Error ? err.message : 'Unknown error',
          });
        }
        setMembership(null);
        setAuthNotice(
          'Unable to verify administrator authorization due to a network or server error.',
        );
      } finally {
        setLoading(false);
        inFlightMembershipCheckRef.current = null;
      }
    })();

    inFlightMembershipCheckRef.current = run;
    await run;
  }, []);

  const refreshAuth = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await supabase.auth.getSession();
      if (error) {
        setSession(null);
        setUser(null);
        setMembership(null);
        setAuthNotice(error.message);
        setLoading(false);
        return;
      }
      setSession(data.session);
      setUser(data.session?.user ?? null);
      if (initialRecoveryUrlRef.current && data.session) {
        setPasswordRecoveryActive(true);
      }
      await loadMembershipAndMfa(data.session);
    } catch {
      setSession(null);
      setUser(null);
      setMembership(null);
      setAuthNotice('Unable to restore administrator session.');
      setLoading(false);
    }
  }, [loadMembershipAndMfa]);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setLoading(false);
      return;
    }

    void refreshAuth();

    const { data: subscription } = supabase.auth.onAuthStateChange(
      (event, updatedSession) => {
        if (event === 'PASSWORD_RECOVERY') {
          setPasswordRecoveryActive(true);
        } else if (event === 'SIGNED_OUT') {
          lastSignInTokenRef.current = null;
          setPasswordRecoveryActive(false);
          setSession(null);
          setUser(null);
          setMembership(null);
          setMfaRequired(false);
          setPendingMfaFactorId(null);
          setAuthNotice(null);
          setLoading(false);
          return;
        }

        // Initial session restoration is already performed deterministically by refreshAuth() on mount.
        if (event === 'INITIAL_SESSION') {
          return;
        }

        // Skip redundant concurrent lookups while signIn() is executing or immediately after it verified this token.
        if (
          signInInProgressRef.current ||
          (event === 'SIGNED_IN' &&
            updatedSession?.access_token &&
            updatedSession.access_token === lastSignInTokenRef.current)
        ) {
          return;
        }

        setSession(updatedSession);
        setUser(updatedSession?.user ?? null);
        void loadMembershipAndMfa(updatedSession);
      },
    );

    return () => {
      subscription.subscription.unsubscribe();
    };
  }, [loadMembershipAndMfa, refreshAuth]);

  const signIn = async (email: string, password: string): Promise<SignInOutcome> => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      return {
        status: 'error',
        message: 'Supabase environment variables are not configured.',
      };
    }

    setAuthNotice(null);
    signInInProgressRef.current = true;
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error || !data.session || !data.user) {
        return {
          status: 'error',
          message: mapSignInErrorMessage(error?.message),
        };
      }

      lastSignInTokenRef.current = data.session.access_token ?? null;

      // Verify admin_memberships BEFORE prompting for MFA or granting access
      const { data: memberRow, error: memberError } = await supabase
        .from('admin_memberships')
        .select('id, user_id, email, full_name, role, is_active')
        .eq('user_id', data.user.id)
        .maybeSingle();

      if (memberError) {
        lastSignInTokenRef.current = null;
        await supabase.auth.signOut();
        setSession(null);
        setUser(null);
        setMembership(null);
        setAuthNotice(null);
        return {
          status: 'error',
          message: formatMembershipQueryError(memberError),
        };
      }

      if (!memberRow) {
        lastSignInTokenRef.current = null;
        await supabase.auth.signOut();
        setSession(null);
        setUser(null);
        setMembership(null);
        setAuthNotice(null);
        return {
          status: 'unauthorized_account',
          message: 'Access denied. This account is not an authorized UAT Navigate administrator.',
        };
      }

      if (!memberRow.is_active) {
        lastSignInTokenRef.current = null;
        await supabase.auth.signOut();
        setSession(null);
        setUser(null);
        setMembership(null);
        setAuthNotice(null);
        return {
          status: 'unauthorized_account',
          message: 'This administrator account is currently suspended. Contact a Super Administrator.',
        };
      }

      setSession(data.session);
      setUser(data.user);

      const { data: aalData } =
        await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (
        aalData &&
        aalData.nextLevel === 'aal2' &&
        aalData.currentLevel !== 'aal2'
      ) {
        const { data: factorsData } = await supabase.auth.mfa.listFactors();
        const totpFactor = factorsData?.totp?.find((f) => f.status === 'verified');
        if (totpFactor) {
          setMfaRequired(true);
          setPendingMfaFactorId(totpFactor.id);
          return {
            status: 'mfa_required',
            factorId: totpFactor.id,
          };
        }
      }

      setMembership({
        id: memberRow.id,
        userId: memberRow.user_id,
        email: memberRow.email,
        fullName: memberRow.full_name,
        role: memberRow.role,
        isActive: memberRow.is_active,
      });
      setAuthNotice(null);
      initialRecoveryUrlRef.current = false;
      setPasswordRecoveryActive(false);

      return { status: 'signed_in' };
    } catch (err) {
      return {
        status: 'error',
        message: mapSignInErrorMessage(err instanceof Error ? err.message : undefined),
      };
    } finally {
      signInInProgressRef.current = false;
    }
  };

  const verifyMfa = async (code: string): Promise<{ ok: boolean; error?: string }> => {
    const supabase = getSupabaseClient();
    if (!supabase || !pendingMfaFactorId) {
      return { ok: false, error: 'No pending MFA verification session found.' };
    }

    const { data: challengeData, error: challengeErr } =
      await supabase.auth.mfa.challenge({ factorId: pendingMfaFactorId });

    if (challengeErr || !challengeData) {
      return {
        ok: false,
        error: challengeErr?.message ?? 'Failed to start MFA challenge.',
      };
    }

    const { error: verifyErr } = await supabase.auth.mfa.verify({
      factorId: pendingMfaFactorId,
      challengeId: challengeData.id,
      code: code.trim(),
    });

    if (verifyErr) {
      return { ok: false, error: verifyErr.message };
    }

    setMfaRequired(false);
    setPendingMfaFactorId(null);
    await refreshAuth();
    return { ok: true };
  };

  const signOut = async () => {
    const supabase = getSupabaseClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    initialRecoveryUrlRef.current = false;
    setPasswordRecoveryActive(false);
    setSession(null);
    setUser(null);
    setMembership(null);
    setMfaRequired(false);
    setPendingMfaFactorId(null);
    setAuthNotice(null);
  };

  const sendPasswordReset = async (
    email: string,
  ): Promise<{ ok: boolean; error?: string }> => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      return { ok: false, error: 'Supabase is not configured.' };
    }

    const redirectTo = `${window.location.origin}/admin-nav/login?type=recovery`;
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo,
    });

    if (error) {
      return { ok: false, error: error.message };
    }
    return { ok: true };
  };

  const updateRecoveredPassword = async (
    newPassword: string,
  ): Promise<{ ok: boolean; error?: string }> => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      return { ok: false, error: 'Supabase is not configured.' };
    }

    if (newPassword.length < 8) {
      return { ok: false, error: 'New password must be at least 8 characters long.' };
    }

    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      return { ok: false, error: error.message };
    }

    initialRecoveryUrlRef.current = false;
    setPasswordRecoveryActive(false);
    await refreshAuth();
    return { ok: true };
  };

  const dismissRecoveryMode = () => {
    initialRecoveryUrlRef.current = false;
    setPasswordRecoveryActive(false);
  };

  return (
    <AdminAuthContext.Provider
      value={{
        isConfigured: isSupabaseConfigured,
        loading,
        session,
        user,
        membership,
        mfaRequired,
        pendingMfaFactorId,
        passwordRecoveryActive,
        authNotice,
        signIn,
        verifyMfa,
        signOut,
        sendPasswordReset,
        updateRecoveredPassword,
        dismissRecoveryMode,
        refreshAuth,
      }}
    >
      {children}
    </AdminAuthContext.Provider>
  );
}

export function useAdminAuth(): AdminAuthContextValue {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) {
    throw new Error('useAdminAuth must be used inside AdminAuthProvider');
  }
  return ctx;
}

