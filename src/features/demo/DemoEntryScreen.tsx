import { ArrowRight, CheckCircle2, Info } from "lucide-react";
import { useDemoSession } from "@/app/demoSessionContext";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Panel, PanelContent, PanelHeader, PanelTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export function DemoEntryScreen() {
  const { availableTenants, tenant, selectTenant, enterDemo } = useDemoSession();

  return (
    <div className="flex min-h-dvh flex-col justify-between bg-canvas text-ink">
      <header className="mx-auto flex h-16 w-full max-w-5xl items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent font-display text-xs font-bold text-accent-ink">
            G
          </div>
          <span className="font-display text-sm font-bold tracking-tight text-ink">
            GYM OS
          </span>
          <Badge variant="volt">Demo Mode</Badge>
        </div>
        <ThemeToggle />
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 items-center px-4 py-8 sm:px-6">
        <div className="grid w-full grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
          <div className="space-y-4 lg:col-span-6">
            <h1 className="font-display text-3xl font-bold tracking-tight text-ink sm:text-4xl">
              Run your gym floor with{" "}
              <span className="text-accent-text">clearer collections.</span>
            </h1>

            <p className="text-sm leading-relaxed text-ink-muted">
              Track membership renewals, cash and UPI payments, and automated
              WhatsApp follow-ups from one place. Choose a sample gym below to
              explore the interactive preview.
            </p>

            <div className="flex items-start gap-2.5 rounded-xl bg-surface p-4 text-xs text-ink-muted">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-accent-text" />
              <p className="leading-relaxed">
                This preview runs locally with fictional member data. Owner
                sign-in, live payments, and WhatsApp messaging are not connected
                in Demo Mode.
              </p>
            </div>
          </div>

          <div className="lg:col-span-6">
            <Panel elevated>
              <PanelHeader>
                <div>
                  <PanelTitle>Choose a sample gym</PanelTitle>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    Switch between two fictional gyms anytime from the sidebar.
                  </p>
                </div>
              </PanelHeader>

              <PanelContent className="space-y-3">
                {availableTenants.map((item) => {
                  const selected = item.id === tenant.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => selectTenant(item.id)}
                      aria-pressed={selected}
                      className={cn(
                        "flex w-full items-start justify-between gap-3 rounded-xl border p-4 text-left transition-colors cursor-pointer",
                        selected
                          ? "border-accent/55 bg-accent/12"
                          : "border-hairline bg-surface-elevated hover:bg-surface-muted"
                      )}
                    >
                      <div className="flex items-start gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-surface font-display text-xs font-bold text-ink">
                          {item.shortCode}
                        </div>
                        <div>
                          <p className="font-display text-sm font-semibold text-ink">
                            {item.brandName}
                          </p>
                          <p className="text-xs text-ink-muted">
                            {item.locationLabel} · {item.memberCount} sample
                            members
                          </p>
                          <p className="mt-1 text-xs text-ink-muted">
                            UPI: {item.vpaHandle}
                          </p>
                        </div>
                      </div>
                      {selected && (
                        <CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-accent-text" />
                      )}
                    </button>
                  );
                })}

                <Button
                  type="button"
                  size="lg"
                  className="mt-2 w-full"
                  onClick={() => enterDemo(tenant.id)}
                >
                  <span>Open Demo Dashboard</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </PanelContent>
            </Panel>
          </div>
        </div>
      </main>

      <footer className="mx-auto w-full max-w-5xl px-4 py-4 text-xs text-ink-muted sm:px-6">
        GYM OS · Sample gym preview
      </footer>
    </div>
  );
}
