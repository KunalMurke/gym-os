import { createContext, useContext } from "react";
import type { DemoTenantConfig } from "@/features/demo/demoTenantConfig";
import type { AppRole } from "./authContext";

export interface DemoSessionContextValue {
  isDemoActive: boolean;
  tenant: DemoTenantConfig;
  availableTenants: readonly DemoTenantConfig[];
  demoRole: AppRole;
  setDemoRole: (role: AppRole) => void;
  enterDemo: (tenantId?: string) => void;
  exitDemo: () => void;
  selectTenant: (tenantId: string) => void;
}

export const DemoSessionContext =
  createContext<DemoSessionContextValue | null>(null);

export function useDemoSession(): DemoSessionContextValue {
  const ctx = useContext(DemoSessionContext);
  if (!ctx) {
    throw new Error("useDemoSession must be used within a DemoSessionProvider");
  }
  return ctx;
}
