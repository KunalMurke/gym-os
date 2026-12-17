import { useState, type ReactNode } from "react";
import { DesktopSidebar } from "./DesktopSidebar";
import { MobileBottomNav } from "./MobileBottomNav";
import { TopHeader } from "./TopHeader";
import { useDemoSession } from "@/app/demoSessionContext";
import type { AppRole } from "@/app/authContext";

export function AppShell({ children }: { children: ReactNode }) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const { isDemoActive, demoRole, setDemoRole } = useDemoSession();

  return (
    <div className="flex min-h-dvh w-full bg-canvas text-ink">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-accent focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-accent-ink"
      >
        Skip to main content
      </a>

      <DesktopSidebar
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopHeader />
        {isDemoActive && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#121613] px-4 py-2 text-xs">
            <span className="font-medium text-[#8C968D]">
              Demo Role Switcher:
            </span>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ["owner", "Gym Owner"],
                  ["manager", "Manager"],
                  ["trainer", "Trainer"],
                  ["super_admin", "Super Admin"],
                ] as [AppRole, string][]
              ).map(([r, label]) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setDemoRole(r)}
                  className={`rounded-lg px-2.5 py-1 font-medium transition ${
                    demoRole === r
                      ? "bg-[#C6FF38] text-[#090B0A]"
                      : "border border-white/10 bg-[#090B0A] text-[#8C968D] hover:text-[#F4F6F1]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
        <main
          id="main-content"
          className="mx-auto w-full max-w-[1160px] flex-1 px-4 pb-24 pt-5 sm:px-6 sm:pb-12 sm:pt-7"
        >
          {children}
        </main>
      </div>

      <MobileBottomNav />
    </div>
  );
}
