import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase/client';
import type { AdminRole } from '../lib/supabase/schema.types';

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
  authNotice: string | null;
  signIn: (email: string, password: string) => Promise<SignInOutcome>;
  verifyMfa: (code: string) => Promise<{ ok: boolean; error?: string }>;
  signOut: () => Promise<void>;
  sendPasswordReset: (email: string) => Promise<{ ok: boolean; error?: string }>;
  refreshAuth: () => Promise<void>;
}

const AdminAuthContext = createContext<AdminAuthContextValue | undefined>(undefined);

export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [membership, setMembership] = useState<AdminMembershipProfile | null>(null);
  const [mfaRequired, setMfaRequired] = useState(false);
  const [pendingMfaFactorId, setPendingMfaFactorId] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const loadMembershipAndMfa = useCallback(async (activeSession: Session | null) => {
    const supabase = getSupabaseClient();
    if (!supabase || !activeSession?.user) {
      setMembership(null);
      setMfaRequired(false);
      setPendingMfaFactorId(null);
      setLoading(false);
      return;
    }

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
        .eq('is_active', true)
        .maybeSingle();

      if (memberError || !memberRow) {
        setMembership(null);
        setAuthNotice(
          'Your account is signed in, but does not have an active administrator membership.',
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
    } catch {
      setMembership(null);
      setAuthNotice('Unable to verify administrator authorization.');
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshAuth = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const { data } = await supabase.auth.getSession();
    setSession(data.session);
    setUser(data.session?.user ?? null);
    await loadMembershipAndMfa(data.session);
  }, [loadMembershipAndMfa]);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setLoading(false);
      return;
    }

    void refreshAuth();

    const { data: subscription } = supabase.auth.onAuthStateChange(
      (_event, updatedSession) => {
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
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    if (error || !data.session) {
      return {
        status: 'error',
        message: error?.message ?? 'Invalid email or password.',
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

    const { data: memberRow } = await supabase
      .from('admin_memberships')
      .select('id, user_id, email, full_name, role, is_active')
      .eq('user_id', data.user.id)
      .eq('is_active', true)
      .maybeSingle();

    if (!memberRow) {
      await supabase.auth.signOut();
      setSession(null);
      setUser(null);
      setMembership(null);
      return {
        status: 'unauthorized_account',
        message: 'Access denied. This account is not an authorized UAT Navigate administrator.',
      };
    }

    setMembership({
      id: memberRow.id,
      userId: memberRow.user_id,
      email: memberRow.email,
      fullName: memberRow.full_name,
      role: memberRow.role,
      isActive: memberRow.is_active,
    });

    return { status: 'signed_in' };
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

    const redirectTo = `${window.location.origin}/admin-nav/login`;
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo,
    });

    if (error) {
      return { ok: false, error: error.message };
    }
    return { ok: true };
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
        authNotice,
        signIn,
        verifyMfa,
        signOut,
        sendPasswordReset,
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
