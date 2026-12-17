import { useLocation } from "react-router-dom";
import { useAuth } from "@/app/authContext";
import { useDemoSession } from "@/app/demoSessionContext";
import { Badge } from "@/components/ui/badge";
import { APP_NAV_ROUTES } from "./navigation";
import { ThemeToggle } from "./ThemeToggle";

export function TopHeader() {
  const { pathname } = useLocation();
  const { isAuthenticated, activeGym, signOut } = useAuth();
  const { tenant, exitDemo } = useDemoSession();

  const currentRoute =
    pathname.startsWith("/memberships")
      ? { label: "Members · Plans & renewals" }
      : (APP_NAV_ROUTES.find((route) =>
          route.path === "/" ? pathname === "/" : pathname.startsWith(route.path)
        ) ?? APP_NAV_ROUTES[0]!);

  const brandName = isAuthenticated
    ? (activeGym?.name ?? "No gym assigned")
    : tenant.brandName;
  const shortCode = isAuthenticated
    ? brandName
        .split(" ")
        .map((w) => w[0])
        .join("")
        .slice(0, 3)
        .toUpperCase() || "GYM"
    : tenant.shortCode;

  return (
    <header className="sticky top-0 z-30 border-b border-hairline bg-canvas/90 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-[1160px] items-center justify-between gap-3 px-4 sm:h-16 sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent font-display text-xs font-bold text-accent-ink lg:hidden">
            {shortCode}
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="truncate font-display text-base font-semibold text-ink">
                {currentRoute.label}
              </span>
              {!isAuthenticated && <Badge variant="volt">Demo Mode</Badge>}
            </div>
            <p className="truncate text-xs text-ink-muted lg:hidden">
              {brandName}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <ThemeToggle compact className="sm:hidden" />
          <ThemeToggle className="hidden sm:inline-flex" />

          <button
            type="button"
            onClick={() => {
              if (isAuthenticated) {
                void signOut();
              } else {
                exitDemo();
              }
            }}
            className="hidden sm:inline-flex h-8 items-center rounded-md bg-surface-elevated px-3 text-xs font-medium text-ink hover:bg-surface-muted cursor-pointer"
          >
            {isAuthenticated ? "Sign out" : "Exit demo"}
          </button>
        </div>
      </div>
    </header>
  );
}
