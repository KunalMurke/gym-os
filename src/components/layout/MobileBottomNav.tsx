import { useState } from "react";
import { NavLink } from "react-router-dom";
import { LogOut, Menu, X } from "lucide-react";
import { useAuth } from "@/app/authContext";
import { useDemoSession } from "@/app/demoSessionContext";
import { useActiveRole } from "@/app/useActiveRole";
import { cn } from "@/lib/utils";
import { APP_NAV_ROUTES, MOBILE_PRIMARY_PATHS } from "./navigation";
import { ThemeToggle } from "./ThemeToggle";

export function MobileBottomNav() {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { isAuthenticated, gyms, activeGym, selectGym, signOut } = useAuth();
  const { tenant, availableTenants, selectTenant, exitDemo } = useDemoSession();
  const { role } = useActiveRole();

  const brandName = isAuthenticated
    ? (activeGym?.name ?? "No gym assigned")
    : tenant.brandName;
  const locationLabel = isAuthenticated
    ? (activeGym?.locationLabel ?? "Owner account")
    : tenant.locationLabel;

  const primaryRoutes = APP_NAV_ROUTES.filter(
    (r) =>
      MOBILE_PRIMARY_PATHS.has(r.path) && (!r.roles || r.roles.includes(role))
  );

  const moreRoutes = [
    ...APP_NAV_ROUTES.filter(
      (r) =>
        !MOBILE_PRIMARY_PATHS.has(r.path) && (!r.roles || r.roles.includes(role))
    ),
  ];

  return (
    <>
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="More options"
        >
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setDrawerOpen(false)}
            className="absolute inset-0 bg-black/55 backdrop-blur-xs"
          />
          <div className="absolute inset-x-0 bottom-0 max-h-[85dvh] overflow-y-auto rounded-t-2xl border-t border-hairline bg-surface p-5 pb-7 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <p className="font-display text-base font-semibold text-ink">
                  {brandName}
                </p>
                <p className="text-xs text-ink-muted">{locationLabel}</p>
              </div>
              <div className="flex items-center gap-2">
                <ThemeToggle />
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Close menu"
                  className="flex h-9 w-9 items-center justify-center rounded-lg bg-surface-elevated text-ink cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {!isAuthenticated && (
              <div className="mb-4">
                <label
                  htmlFor="mobile-tenant-select"
                  className="mb-1.5 block text-xs font-medium text-ink-muted"
                >
                  Sample gym
                </label>
                <select
                  id="mobile-tenant-select"
                  value={tenant.id}
                  onChange={(e) => selectTenant(e.target.value)}
                  className="w-full rounded-lg border border-hairline bg-surface-elevated px-3 py-2.5 text-sm font-medium text-ink"
                >
                  {availableTenants.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.brandName} · {item.locationLabel}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {isAuthenticated && gyms.length > 1 && (
              <div className="mb-4">
                <label
                  htmlFor="mobile-auth-gym-select"
                  className="mb-1.5 block text-xs font-medium text-ink-muted"
                >
                  Authorized gym
                </label>
                <select
                  id="mobile-auth-gym-select"
                  value={activeGym?.id ?? ""}
                  onChange={(e) => selectGym(e.target.value)}
                  className="w-full rounded-lg border border-hairline bg-surface-elevated px-3 py-2.5 text-sm font-medium text-ink"
                >
                  {gyms.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              {moreRoutes.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    onClick={() => setDrawerOpen(false)}
                    className={({ isActive }) =>
                      cn(
                        "flex min-h-[46px] items-center gap-2.5 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors",
                        isActive
                          ? "bg-accent/16 text-ink"
                          : "bg-surface-elevated text-ink-muted hover:text-ink"
                      )
                    }
                  >
                    <Icon className="h-4 w-4 shrink-0 text-accent-text" />
                    <span className="truncate">{item.label}</span>
                  </NavLink>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => {
                setDrawerOpen(false);
                if (isAuthenticated) {
                  void signOut();
                } else {
                  exitDemo();
                }
              }}
              className="mt-4 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-surface-elevated py-2.5 text-sm font-medium text-ink cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              <span>{isAuthenticated ? "Sign out" : "Exit demo"}</span>
            </button>
          </div>
        </div>
      )}

      <nav
        aria-label="Mobile bottom navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-hairline bg-surface/95 backdrop-blur-md lg:hidden"
      >
        <div className="grid grid-cols-5 items-center px-1.5 py-1.5">
          {primaryRoutes.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.path === "/"}
                className={({ isActive }) =>
                  cn(
                    "relative flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-lg py-1 text-[11px] font-medium transition-colors",
                    isActive ? "text-accent-text" : "text-ink-muted"
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="absolute top-0.5 h-[2px] w-6 rounded-full bg-accent"
                      />
                    )}
                    <Icon className="h-4 w-4" />
                    <span className="truncate">{item.shortLabel}</span>
                  </>
                )}
              </NavLink>
            );
          })}

          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-expanded={drawerOpen}
            aria-label="More pages"
            className="flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-lg py-1 text-[11px] font-medium text-ink-muted hover:text-ink cursor-pointer"
          >
            <Menu className="h-4 w-4" />
            <span>More</span>
          </button>
        </div>
      </nav>
    </>
  );
}
