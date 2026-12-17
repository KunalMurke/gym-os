import { NavLink, useLocation } from "react-router-dom";
import { ChevronLeft, ChevronRight, LogOut } from "lucide-react";
import { useAuth } from "@/app/authContext";
import { useDemoSession } from "@/app/demoSessionContext";
import { useActiveRole } from "@/app/useActiveRole";
import { cn } from "@/lib/utils";
import { APP_NAV_ROUTES, type NavRouteItem } from "./navigation";

interface DesktopSidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
}

export function DesktopSidebar({
  collapsed,
  onToggleCollapse,
}: DesktopSidebarProps) {
  const { pathname } = useLocation();
  const { isAuthenticated, gyms, activeGym, selectGym, signOut } = useAuth();
  const { tenant, availableTenants, selectTenant, exitDemo } = useDemoSession();
  const { role } = useActiveRole();
  const sections: NavRouteItem["section"][] = [
    "main",
    "membership",
    "finance",
    "training",
    "tools",
  ];

  const brandName =
    role === "super_admin"
      ? "GYM OS"
      : isAuthenticated
        ? (activeGym?.name ?? "GYM OS")
        : tenant.brandName;
  const locationLabel =
    role === "super_admin"
      ? "Platform Super Admin"
      : isAuthenticated
        ? (activeGym?.locationLabel ?? `${role.charAt(0).toUpperCase() + role.slice(1)}`)
        : tenant.locationLabel;
  const shortCode =
    role === "super_admin"
      ? "SA"
      : isAuthenticated
        ? brandName
            .split(" ")
            .map((w) => w[0])
            .join("")
            .slice(0, 3)
            .toUpperCase() || "GYM"
        : tenant.shortCode;

  return (
    <aside
      aria-label="Primary navigation"
      className={cn(
        "hidden lg:flex lg:flex-col lg:shrink-0 border-r border-hairline bg-surface transition-[width] duration-200",
        collapsed ? "w-[74px]" : "w-60"
      )}
    >
      {/* Brand / Tenant Header */}
      <div className="flex h-16 items-center justify-between px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent font-display text-xs font-bold tracking-tight text-accent-ink">
            {shortCode}
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <p className="truncate font-display text-sm font-semibold text-ink">
                {brandName}
              </p>
              <p className="truncate text-xs text-ink-muted">{locationLabel}</p>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-ink-muted hover:bg-surface-elevated hover:text-ink cursor-pointer"
        >
          {collapsed ? (
            <ChevronRight className="h-4 w-4" />
          ) : (
            <ChevronLeft className="h-4 w-4" />
          )}
        </button>
      </div>

      {/* Gym Switcher (Authenticated multi-gym or Demo profiles) */}
      {!collapsed && !isAuthenticated && (
        <div className="px-4 pb-3">
          <label
            htmlFor="desktop-tenant-select"
            className="mb-1 block text-[11px] font-medium text-ink-muted"
          >
            Sample gym
          </label>
          <select
            id="desktop-tenant-select"
            value={tenant.id}
            onChange={(e) => selectTenant(e.target.value)}
            className="w-full rounded-lg border border-hairline bg-surface-elevated px-2.5 py-2 text-xs font-medium text-ink focus:outline-none focus:ring-1 focus:ring-accent"
          >
            {availableTenants.map((item) => (
              <option key={item.id} value={item.id}>
                {item.brandName}
              </option>
            ))}
          </select>
        </div>
      )}

      {!collapsed && isAuthenticated && gyms.length > 1 && (
        <div className="px-4 pb-3">
          <label
            htmlFor="desktop-auth-gym-select"
            className="mb-1 block text-[11px] font-medium text-ink-muted"
          >
            Authorized gym
          </label>
          <select
            id="desktop-auth-gym-select"
            value={activeGym?.id ?? ""}
            onChange={(e) => selectGym(e.target.value)}
            className="w-full rounded-lg border border-hairline bg-surface-elevated px-2.5 py-2 text-xs font-medium text-ink focus:outline-none focus:ring-1 focus:ring-accent"
          >
            {gyms.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto px-3 py-2 space-y-5">
        {sections.map((section) => {
          const items = APP_NAV_ROUTES.filter(
            (r) => r.section === section && (!r.roles || r.roles.includes(role))
          );
          if (items.length === 0) return null;
          const sectionTitle =
            section === "membership"
              ? "MEMBERSHIP"
              : section === "finance"
                ? "FINANCE"
                : section === "tools"
                  ? "MANAGEMENT"
                  : null;
          return (
            <div key={section} className="space-y-1">
              {!collapsed && sectionTitle && (
                <p className="px-2.5 pb-1 text-[10px] font-semibold tracking-wider text-ink-muted/80 uppercase">
                  {sectionTitle}
                </p>
              )}
              <ul className="space-y-0.5">
              {items.map((item) => {
                const Icon = item.icon;
                const isMembersGroup =
                  item.path === "/members" &&
                  (pathname.startsWith("/members") ||
                    pathname.startsWith("/memberships"));

                return (
                  <li key={item.path}>
                    <NavLink
                      to={item.path}
                      end={item.path === "/"}
                      title={collapsed ? item.label : undefined}
                      className={({ isActive }) => {
                        const active = isActive || isMembersGroup;
                        return cn(
                          "group relative flex items-center gap-3 rounded-lg px-2.5 py-2.5 text-sm transition-colors",
                          collapsed && "justify-center px-0",
                          active
                            ? "bg-surface-elevated text-ink font-medium"
                            : "text-ink-muted hover:bg-surface-elevated/60 hover:text-ink"
                        );
                      }}
                    >
                      {({ isActive }) => {
                        const active = isActive || isMembersGroup;
                        return (
                          <>
                            {active && (
                              <span
                                aria-hidden="true"
                                className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r bg-accent"
                              />
                            )}
                            <Icon
                              className={cn(
                                "h-4 w-4 shrink-0",
                                active
                                  ? "text-accent-text"
                                  : "text-ink-muted group-hover:text-ink"
                              )}
                            />
                            {!collapsed && (
                              <>
                                <span className="truncate">{item.label}</span>
                                {!isAuthenticated && item.badge && (
                                  <span className="ml-auto rounded-full bg-surface-muted px-2 py-0.5 text-[11px] font-medium tabular-nums text-ink-muted">
                                    {item.badge}
                                  </span>
                                )}
                              </>
                            )}
                          </>
                        );
                      }}
                    </NavLink>
                  </li>
                );
              })}
              </ul>
            </div>
          );
        })}
      </nav>

      {/* Sign out / Exit demo */}
      <div className="border-t border-hairline p-3">
        <button
          type="button"
          onClick={() => {
            if (isAuthenticated) {
              void signOut();
            } else {
              exitDemo();
            }
          }}
          title={collapsed ? (isAuthenticated ? "Sign out" : "Exit demo") : undefined}
          aria-label={isAuthenticated ? "Sign out" : "Exit demo"}
          className={cn(
            "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-ink-muted hover:bg-surface-elevated hover:text-ink cursor-pointer",
            collapsed && "justify-center px-0"
          )}
        >
          <LogOut className="h-4 w-4 shrink-0" />
          {!collapsed && (
            <span>{isAuthenticated ? "Sign out" : "Exit demo"}</span>
          )}
        </button>
      </div>
    </aside>
  );
}
