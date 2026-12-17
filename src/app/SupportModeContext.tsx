import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import {
  requireSupabase,
  closeSupportAccess as rpcCloseSupportAccess,
  isGrantCurrentlyActive,
  logSupportSessionEvent,
  type SupportAccessGrant,
} from "../lib/supportAccess";

interface SupportModeContextValue {
  activeGrant: SupportAccessGrant | null;
  isSupportMode: boolean;
  supportTerminationReason: string | null;
  clearTerminationReason: () => void;
  enterSupportMode: (grant: SupportAccessGrant) => Promise<boolean>;
  exitSupportMode: () => Promise<void>;
  closeSupportGrant: () => Promise<void>;
  revalidateGrant: () => Promise<boolean>;
  hasModuleAccess: (moduleId: string) => boolean;
}

const SupportModeContext = createContext<SupportModeContextValue | undefined>(undefined);

const SESSION_KEY = "gym_os_support_grant_id";

export function SupportModeProvider({ children }: { children: React.ReactNode }) {
  const [activeGrant, setActiveGrant] = useState<SupportAccessGrant | null>(null);
  const [supportTerminationReason, setSupportTerminationReason] = useState<string | null>(null);

  const clearSession = useCallback((reason?: string) => {
    setActiveGrant(null);
    try {
      sessionStorage.removeItem(SESSION_KEY);
    } catch {
      // ignore
    }
    if (reason) {
      setSupportTerminationReason(reason);
    }
  }, []);

  const revalidateGrant = useCallback(async (): Promise<boolean> => {
    const grantId = activeGrant?.id ?? (() => {
      try {
        return sessionStorage.getItem(SESSION_KEY);
      } catch {
        return null;
      }
    })();

    if (!grantId || !supabase) return false;

    const { data, error } = await supabase
      .from("support_access_grants")
      .select("*, gyms(name, slug)")
      .eq("id", grantId)
      .maybeSingle();

    if (error || !data) {
      clearSession("Support access could not be verified.");
      return false;
    }

    const grant = data as SupportAccessGrant;
    if (!isGrantCurrentlyActive(grant)) {
      const reason =
        grant.status === "revoked" || grant.revoked_at
          ? "Support access was revoked by the gym Owner."
          : grant.status === "closed" || grant.closed_at
          ? "Support access was closed."
          : "Support access has expired.";
      clearSession(reason);
      return false;
    }

    setActiveGrant(grant);
    return true;
  }, [activeGrant?.id, clearSession]);

  // Restore on mount if sessionStorage has a grant id
  useEffect(() => {
    const savedId = (() => {
      try {
        return sessionStorage.getItem(SESSION_KEY);
      } catch {
        return null;
      }
    })();
    if (!savedId || activeGrant || !supabase) return;
    let cancelled = false;
    void supabase
      .from("support_access_grants")
      .select("*, gyms(name, slug)")
      .eq("id", savedId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return;
        if (!error && data && isGrantCurrentlyActive(data as SupportAccessGrant)) {
          setActiveGrant(data as SupportAccessGrant);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activeGrant]);

  // Realtime + polling fallback + focus/visibility revalidation while in Support Mode
  useEffect(() => {
    if (!activeGrant || !supabase) return;
    const client = requireSupabase();

    const channel = client
      .channel(`support-grant-${activeGrant.id}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "support_access_grants",
          filter: `id=eq.${activeGrant.id}`,
        },
        (payload) => {
          const updated = payload.new as SupportAccessGrant;
          if (!isGrantCurrentlyActive(updated)) {
            clearSession(
              updated.status === "revoked"
                ? "Support access was revoked by the gym Owner."
                : "Support access is no longer active."
            );
          }
        }
      )
      .subscribe();

    const interval = window.setInterval(() => {
      if (!isGrantCurrentlyActive(activeGrant)) {
        clearSession("Support access has expired.");
      } else {
        void revalidateGrant();
      }
    }, 15000);

    const handleFocus = () => {
      void revalidateGrant();
    };
    window.addEventListener("focus", handleFocus);

    return () => {
      void client.removeChannel(channel);
      window.clearInterval(interval);
      window.removeEventListener("focus", handleFocus);
    };
  }, [activeGrant, clearSession, revalidateGrant]);

  const enterSupportMode = useCallback(
    async (grant: SupportAccessGrant): Promise<boolean> => {
      const client = requireSupabase();
      const { data, error } = await client
        .from("support_access_grants")
        .select("*, gyms(name, slug)")
        .eq("id", grant.id)
        .maybeSingle();

      if (error || !data || !isGrantCurrentlyActive(data as SupportAccessGrant)) {
        setSupportTerminationReason("This support grant is no longer active.");
        return false;
      }

      const fresh = data as SupportAccessGrant;
      setSupportTerminationReason(null);
      setActiveGrant(fresh);
      try {
        sessionStorage.setItem(SESSION_KEY, fresh.id);
      } catch {
        // ignore
      }
      await logSupportSessionEvent(fresh.id, "entered");
      return true;
    },
    []
  );

  const exitSupportMode = useCallback(async () => {
    if (activeGrant) {
      await logSupportSessionEvent(activeGrant.id, "exited").catch(() => {});
    }
    clearSession();
  }, [activeGrant, clearSession]);

  const closeSupportGrant = useCallback(async () => {
    if (!activeGrant) return;
    await rpcCloseSupportAccess(activeGrant.id);
    clearSession("Support access closed.");
  }, [activeGrant, clearSession]);

  const hasModuleAccess = useCallback(
    (moduleId: string): boolean => {
      if (!activeGrant || !isGrantCurrentlyActive(activeGrant)) return false;
      const scope = activeGrant.approved_scope ?? activeGrant.requested_scope ?? [];
      return scope.includes(moduleId);
    },
    [activeGrant]
  );

  return (
    <SupportModeContext.Provider
      value={{
        activeGrant,
        isSupportMode: Boolean(activeGrant && isGrantCurrentlyActive(activeGrant)),
        supportTerminationReason,
        clearTerminationReason: () => setSupportTerminationReason(null),
        enterSupportMode,
        exitSupportMode,
        closeSupportGrant,
        revalidateGrant,
        hasModuleAccess,
      }}
    >
      {children}
    </SupportModeContext.Provider>
  );
}

export function useSupportMode() {
  const ctx = useContext(SupportModeContext);
  if (!ctx) throw new Error("useSupportMode must be used within SupportModeProvider");
  return ctx;
}
