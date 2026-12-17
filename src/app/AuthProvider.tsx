import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import {
  AuthContext,
  type AuthorizedGym,
  type GymRole,
  type PermissionKey,
} from "./authContext";
import { resolveGymPermission } from "@/lib/permissions";

const ACTIVE_GYM_KEY = "gymos_active_gym_id";

interface GymUserRow {
  id: string;
  role: string;
  permissions: Record<string, boolean> | null;
  invitation_status: string;
  gyms: {
    id: string;
    slug: string;
    name: string;
    location_label: string | null;
    tagline: string | null;
    brand_accent_hex: string;
    timezone: string;
    currency: string;
    upi_vpa: string | null;
    onboarding_completed: boolean;
    status: string;
  } | null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(() => Boolean(supabase));
  const [authError, setAuthError] = useState<string | null>(null);
  const [gyms, setGyms] = useState<AuthorizedGym[]>([]);
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);
  const [mfaVerified, setMfaVerified] = useState(false);
  const [activeGymId, setActiveGymId] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem(ACTIVE_GYM_KEY);
    } catch {
      return null;
    }
  });
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(() => {
    try {
      const h = window.location.hash;
      const s = window.location.search;
      return (
        h.includes("type=invite") ||
        h.includes("type=recovery") ||
        s.includes("type=invite") ||
        s.includes("type=recovery")
      );
    } catch {
      return false;
    }
  });

  const shouldRequirePasswordSetup = useCallback(
    (u: User | null, hasCallbackParams: boolean) => {
      if (!u) return false;
      if (u.user_metadata?.password_set === false) return true;
      if (hasCallbackParams) {
        return true;
      }
      return false;
    },
    []
  );

  const refreshMfa = useCallback(async () => {
    if (!supabase) {
      setMfaVerified(true);
      return;
    }
    const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    // Only require MFA challenge if the user has voluntarily enrolled a factor (nextLevel === 'aal2')
    setMfaVerified(!(data?.nextLevel === "aal2" && data?.currentLevel !== "aal2"));
  }, []);

  const loadAuthorizedGyms = useCallback(async (activeSession: Session | null) => {
    if (!supabase || !activeSession) {
      setGyms([]);
      setIsPlatformAdmin(false);
      setMfaVerified(false);
      return;
    }
    void refreshMfa();

    const [{ data: adminRow }, { data, error }] = await Promise.all([
      supabase
        .from("platform_admins")
        .select("id")
        .eq("auth_user_id", activeSession.user.id)
        .eq("is_active", true)
        .maybeSingle(),
      supabase
        .from("gym_users")
        .select(
          "id, role, permissions, invitation_status, gyms(id, slug, name, location_label, tagline, brand_accent_hex, timezone, currency, upi_vpa, onboarding_completed, status)"
        )
        .eq("auth_user_id", activeSession.user.id)
        .eq("is_active", true)
        .eq("invitation_status", "accepted"),
    ]);

    setIsPlatformAdmin(Boolean(adminRow));
    if (adminRow) {
      setActiveGymId(null);
      if (typeof window !== "undefined") {
        window.localStorage.removeItem(ACTIVE_GYM_KEY);
      }
    }

    if (error) {
      setAuthError("Unable to load your gym workspace.");
      setGyms([]);
      return;
    }

    const mapped: AuthorizedGym[] = ((data ?? []) as unknown as GymUserRow[])
      .filter(
        (row) =>
          row.gyms !== null &&
          (row.role === "owner" || row.role === "manager" || row.role === "trainer")
      )
      .map((row) => ({
        id: row.gyms!.id,
        slug: row.gyms!.slug,
        name: row.gyms!.name,
        locationLabel: row.gyms!.location_label,
        tagline: row.gyms!.tagline,
        brandAccentHex: row.gyms!.brand_accent_hex,
        timezone: row.gyms!.timezone,
        currency: row.gyms!.currency,
        upiVpa: row.gyms!.upi_vpa,
        onboardingCompleted: row.gyms!.onboarding_completed,
        status: row.gyms!.status === "suspended" ? "suspended" : "active",
        role: row.role as GymRole,
        gymUserId: row.id,
        permissions: row.permissions ?? {},
      }));

    setGyms(mapped);
    setAuthError(null);
  }, []);

  useEffect(() => {
    if (!supabase) {
      return;
    }

    let mounted = true;
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const searchParams = new URLSearchParams(window.location.search);
    const hasCallbackParams =
      hashParams.get("type") === "invite" ||
      hashParams.get("type") === "recovery" ||
      hashParams.get("type") === "magiclink" ||
      searchParams.get("type") === "invite" ||
      searchParams.get("type") === "recovery" ||
      searchParams.get("type") === "magiclink" ||
      searchParams.get("setup") === "1" ||
      searchParams.has("code");
    const callbackError =
      hashParams.get("error_description") ?? searchParams.get("error_description");

    supabase.auth.getSession().then(async ({ data, error }) => {
      if (!mounted) return;
      if (callbackError) {
        setAuthError(callbackError);
      } else if (error) {
        setAuthError(error.message);
      }
      const nextSession = data.session ?? null;
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
      if (shouldRequirePasswordSetup(nextSession?.user ?? null, hasCallbackParams)) {
        setIsPasswordRecovery(true);
      }
      await loadAuthorizedGyms(nextSession);
      if (mounted) {
        setIsLoading(false);
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, nextSession) => {
      if (!mounted) return;
      if (event === "SIGNED_IN") {
        setIsLoading(true);
      }
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
      if (
        event === "PASSWORD_RECOVERY" ||
        shouldRequirePasswordSetup(nextSession?.user ?? null, hasCallbackParams)
      ) {
        setIsPasswordRecovery(true);
      } else if (event === "SIGNED_OUT") {
        setIsPasswordRecovery(false);
        setGyms([]);
        setActiveGymId(null);
        try {
          window.localStorage.removeItem(ACTIVE_GYM_KEY);
        } catch {
          // Ignore storage cleanup error
        }
      }
      await loadAuthorizedGyms(nextSession);
      if (mounted) {
        setIsLoading(false);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [loadAuthorizedGyms, shouldRequirePasswordSetup]);

  const activeGym = useMemo(() => {
    if (gyms.length === 0) return null;
    if (activeGymId) {
      const found = gyms.find((g) => g.id === activeGymId);
      if (found) return found;
    }
    return gyms[0] ?? null;
  }, [gyms, activeGymId]);

  const selectGym = useCallback(
    (gymId: string) => {
      if (!gyms.some((g) => g.id === gymId)) return;
      setActiveGymId(gymId);
      try {
        window.localStorage.setItem(ACTIVE_GYM_KEY, gymId);
      } catch {
        // Ignore storage write error
      }
    },
    [gyms]
  );

  const signIn = useCallback(async (email: string, password: string) => {
    if (!supabase) {
      return { error: "Supabase is not configured." };
    }
    setAuthError(null);
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) {
      return { error: error.message };
    }
    return { error: null };
  }, []);

  const sendPasswordReset = useCallback(async (email: string) => {
    if (!supabase) {
      return { error: "Supabase is not configured." };
    }
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/`,
    });
    if (error) {
      return { error: error.message };
    }
    return { error: null };
  }, []);

  const updatePassword = useCallback(async (newPassword: string) => {
    if (!supabase) {
      return { error: "Supabase is not configured." };
    }
    const { error } = await supabase.auth.updateUser({
      password: newPassword,
      data: { password_set: true },
    });
    if (error) {
      return { error: error.message };
    }
    setIsPasswordRecovery(false);
    return { error: null };
  }, []);

  const signOut = useCallback(async () => {
    setActiveGymId(null);
    setGyms([]);
    setIsPlatformAdmin(false);
    setAuthError(null);
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(ACTIVE_GYM_KEY);
      window.history.replaceState(null, "", "/");
    }
    if (!supabase) return;
    await supabase.auth.signOut();
  }, []);

  const refreshGyms = useCallback(async () => {
    await loadAuthorizedGyms(session);
  }, [loadAuthorizedGyms, session]);

  const value = useMemo(
    () => ({
      session,
      user,
      isAuthenticated: Boolean(session && user),
      isLoading,
      authError,
      isPlatformAdmin,
      mfaVerified,
      refreshMfa,
      gyms,
      activeGym,
      selectGym,
      hasPermission: (perm: PermissionKey) =>
        resolveGymPermission(activeGym?.role, activeGym?.permissions, perm),
      signIn,
      sendPasswordReset,
      updatePassword,
      signOut,
      refreshGyms,
      isPasswordRecovery,
    }),
    [
      session,
      user,
      isLoading,
      authError,
      isPlatformAdmin,
      mfaVerified,
      refreshMfa,
      gyms,
      activeGym,
      selectGym,
      signIn,
      sendPasswordReset,
      updatePassword,
      signOut,
      refreshGyms,
      isPasswordRecovery,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
