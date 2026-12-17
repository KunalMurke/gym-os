import { useAuth, type AppRole, type PermissionKey } from "./authContext";
import { useDemoSession } from "./demoSessionContext";
import { resolveGymPermission } from "@/lib/permissions";

export function useActiveRole() {
  const { isAuthenticated, isPlatformAdmin, activeGym, hasPermission } = useAuth();
  const { isDemoActive, demoRole, tenant } = useDemoSession();

  const isLive = isAuthenticated && !isDemoActive;
  const role: AppRole = isLive
    ? isPlatformAdmin && !activeGym
      ? "super_admin"
      : (activeGym?.role ?? "owner")
    : demoRole;

  const checkPermission = (perm: PermissionKey): boolean => {
    if (role === "super_admin") return false; // Super admin uses platform console, not gym ops
    if (isLive) return hasPermission(perm);
    return resolveGymPermission(role, undefined, perm);
  };

  return {
    isLive,
    isDemoActive,
    role,
    isSuperAdmin: role === "super_admin" || (isLive && isPlatformAdmin),
    activeGymId: isLive ? (activeGym?.id ?? "") : tenant.id,
    activeGymName: isLive ? (activeGym?.name ?? "GYM OS") : tenant.brandName,
    hasPermission: checkPermission,
  };
}
