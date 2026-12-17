import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  DEFAULT_DEMO_TENANT,
  DEMO_TENANTS,
} from "@/features/demo/demoTenantConfig";
import { DemoSessionContext } from "./demoSessionContext";
import type { AppRole } from "./authContext";

const DEMO_ACTIVE_KEY = "gymos_demo_active";
const DEMO_TENANT_KEY = "gymos_demo_tenant_id";
const DEMO_ROLE_KEY = "gymos_demo_role";

function readInitialDemoActive(): boolean {
  try {
    return window.localStorage.getItem(DEMO_ACTIVE_KEY) === "true";
  } catch {
    return false;
  }
}

function readInitialTenantId(): string {
  try {
    const stored = window.localStorage.getItem(DEMO_TENANT_KEY);
    if (stored && DEMO_TENANTS.some((item) => item.id === stored)) {
      return stored;
    }
  } catch {
    // Ignore storage read errors
  }
  return DEFAULT_DEMO_TENANT.id;
}

function readInitialDemoRole(): AppRole {
  try {
    const stored = window.localStorage.getItem(DEMO_ROLE_KEY);
    if (
      stored === "super_admin" ||
      stored === "owner" ||
      stored === "manager" ||
      stored === "trainer"
    ) {
      return stored;
    }
  } catch {
    // Ignore storage read errors
  }
  return "owner";
}

export function DemoSessionProvider({ children }: { children: ReactNode }) {
  const [isDemoActive, setIsDemoActive] = useState<boolean>(readInitialDemoActive);
  const [tenantId, setTenantId] = useState<string>(readInitialTenantId);
  const [demoRole, setDemoRole] = useState<AppRole>(readInitialDemoRole);

  useEffect(() => {
    try {
      window.localStorage.setItem(DEMO_ACTIVE_KEY, String(isDemoActive));
      window.localStorage.setItem(DEMO_TENANT_KEY, tenantId);
      window.localStorage.setItem(DEMO_ROLE_KEY, demoRole);
    } catch {
      // Ignore storage write errors
    }
  }, [isDemoActive, tenantId, demoRole]);

  const tenant = useMemo(
    () =>
      DEMO_TENANTS.find((item) => item.id === tenantId) ?? DEFAULT_DEMO_TENANT,
    [tenantId]
  );

  const enterDemo = useCallback((nextTenantId?: string) => {
    if (nextTenantId && DEMO_TENANTS.some((item) => item.id === nextTenantId)) {
      setTenantId(nextTenantId);
    }
    setIsDemoActive(true);
  }, []);

  const exitDemo = useCallback(() => {
    setIsDemoActive(false);
  }, []);

  const selectTenant = useCallback((nextTenantId: string) => {
    if (DEMO_TENANTS.some((item) => item.id === nextTenantId)) {
      setTenantId(nextTenantId);
    }
  }, []);

  const value = useMemo(
    () => ({
      isDemoActive,
      tenant,
      availableTenants: DEMO_TENANTS,
      demoRole,
      setDemoRole,
      enterDemo,
      exitDemo,
      selectTenant,
    }),
    [isDemoActive, tenant, demoRole, enterDemo, exitDemo, selectTenant]
  );

  return (
    <DemoSessionContext.Provider value={value}>
      {children}
    </DemoSessionContext.Provider>
  );
}
