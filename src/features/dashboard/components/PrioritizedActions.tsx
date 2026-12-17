import { useEffect, useState } from "react";
import {
  AlertCircle,
  ChevronRight,
  Clock,
  CreditCard,
  Info,
  MessageSquare,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/state-views";
import { formatInrFromPaise } from "@/lib/currency";
import { cn } from "@/lib/utils";
import type { ActionQueueItem } from "../data/demoDashboardData";

export type ActionFilterKey =
  | "all"
  | "overdue"
  | "partial"
  | "unverified"
  | "whatsapp";

interface PrioritizedActionsProps {
  actions: ActionQueueItem[];
  gymBrandName: string;
  gymVpaHandle: string;
  filter: ActionFilterKey;
  onFilterChange: (next: ActionFilterKey) => void;
}

const FILTER_TABS: { key: ActionFilterKey; label: string }[] = [
  { key: "all", label: "All" },
  { key: "overdue", label: "Overdue" },
  { key: "partial", label: "Instalments" },
  { key: "unverified", label: "To verify" },
  { key: "whatsapp", label: "WhatsApp" },
];

function TaskIcon({ category }: { category: ActionQueueItem["category"] }) {
  switch (category) {
    case "overdue":
      return <AlertCircle className="h-4 w-4 text-status-error" />;
    case "partial":
      return <Clock className="h-4 w-4 text-status-pending" />;
    case "unverified":
      return <Info className="h-4 w-4 text-status-warning" />;
    case "whatsapp":
      return <MessageSquare className="h-4 w-4 text-accent-text" />;
  }
}

export function PrioritizedActions({
  actions,
  gymBrandName,
  gymVpaHandle,
  filter,
  onFilterChange,
}: PrioritizedActionsProps) {
  const [selectedItem, setSelectedItem] = useState<ActionQueueItem | null>(
    null
  );

  useEffect(() => {
    if (!selectedItem) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSelectedItem(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedItem]);

  const filteredActions =
    filter === "all"
      ? actions
      : actions.filter((item) => item.category === filter);

  return (
    <>
      <section aria-labelledby="todays-tasks-heading" className="space-y-3">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <h2
            id="todays-tasks-heading"
            className="font-display text-base font-semibold text-ink"
          >
            Today&apos;s tasks
          </h2>

          <div
            role="tablist"
            aria-label="Filter today's tasks"
            className="flex flex-wrap gap-1.5"
          >
            {FILTER_TABS.map((tab) => {
              const active = filter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onFilterChange(tab.key)}
                  className={cn(
                    "rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer",
                    active
                      ? "bg-accent text-accent-ink font-semibold"
                      : "bg-surface text-ink-muted hover:text-ink"
                  )}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {filteredActions.length === 0 ? (
          <EmptyState
            title="No tasks in this view"
            description="Switch back to All to review other member tasks."
            actionLabel="Show all"
            onAction={() => onFilterChange("all")}
          />
        ) : (
          <ul className="divide-y divide-hairline overflow-hidden rounded-xl bg-surface">
            {filteredActions.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => setSelectedItem(item)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-surface-elevated/60 cursor-pointer"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-elevated">
                      <TaskIcon category={item.category} />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-ink">
                        {item.memberName}
                      </p>
                      <p className="truncate text-xs text-ink-muted">
                        {item.headline}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2.5 tabular-nums">
                    <div className="text-right">
                      <p className="text-sm font-semibold text-ink">
                        {item.balancePaise > 0
                          ? formatInrFromPaise(item.balancePaise)
                          : item.agreedPricePaise !== null
                            ? formatInrFromPaise(item.agreedPricePaise)
                            : "Verify"}
                      </p>
                      <p className="text-[11px] text-ink-muted">
                        {item.urgencyLabel}
                      </p>
                    </div>
                    <ChevronRight className="h-4 w-4 text-ink-muted" />
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Member Digital Card Modal */}
      {selectedItem && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="member-card-modal-title"
        >
          <div className="w-full max-w-md rounded-t-2xl border border-hairline bg-surface p-5 shadow-2xl sm:rounded-xl">
            <div className="flex items-start justify-between gap-3 pb-3">
              <div>
                <p className="text-xs text-ink-muted">{gymBrandName}</p>
                <h3
                  id="member-card-modal-title"
                  className="mt-0.5 font-display text-lg font-bold text-ink"
                >
                  {selectedItem.memberName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                aria-label="Close member details"
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-surface-elevated text-ink hover:bg-surface-muted cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-xl bg-surface-elevated p-4 text-xs tabular-nums space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-ink-muted">Plan</span>
                <span className="font-medium text-ink">
                  {selectedItem.planName}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-ink-muted">Expiry</span>
                <span className="font-medium text-ink">
                  {selectedItem.expiryDateLabel ?? "Not recorded"}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-ink-muted">Agreed fee</span>
                <span className="font-medium text-ink">
                  {selectedItem.agreedPricePaise !== null
                    ? formatInrFromPaise(selectedItem.agreedPricePaise)
                    : "Not recorded"}
                </span>
              </div>
              <div className="flex items-center justify-between border-t border-hairline pt-2.5">
                <span className="text-ink-muted">Balance due</span>
                <span className="text-sm font-bold text-accent-text">
                  {formatInrFromPaise(selectedItem.balancePaise)}
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px] text-ink-muted">
                <span>UPI: {gymVpaHandle}</span>
                <span>
                  WhatsApp:{" "}
                  {selectedItem.whatsappOptIn ? "Opted in" : "Not opted in"}
                </span>
              </div>
            </div>

            <p className="mt-3 text-xs text-ink-muted">
              Recording payments and sending WhatsApp messages are unavailable in
              Demo Mode.
            </p>

            <div className="mt-3 grid grid-cols-2 gap-2">
              <Button type="button" variant="secondary" size="sm" disabled>
                <CreditCard className="h-3.5 w-3.5" />
                Record Payment
              </Button>
              <Button type="button" variant="secondary" size="sm" disabled>
                <MessageSquare className="h-3.5 w-3.5" />
                Send WhatsApp
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
