import { ArrowRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Panel, PanelContent, PanelHeader, PanelTitle } from "@/components/ui/card";
import { formatInrFromPaise } from "@/lib/currency";
import { cn } from "@/lib/utils";
import type { OpportunityTrack } from "../data/demoDashboardData";

interface RevenueOpportunitiesProps {
  opportunities: OpportunityTrack[];
  activeCategoryFilter: "all" | "overdue" | "partial" | "unverified" | "whatsapp";
  onSelectTrack: (trackId: OpportunityTrack["id"]) => void;
}

export function RevenueOpportunities({
  opportunities,
  activeCategoryFilter,
  onSelectTrack,
}: RevenueOpportunitiesProps) {
  return (
    <Panel className="flex h-full flex-col">
      <PanelHeader>
        <div>
          <PanelTitle>Pending &amp; at-risk</PanelTitle>
          <p className="mt-0.5 text-xs text-ink-muted">
            Tap a category to filter the list next to it
          </p>
        </div>
      </PanelHeader>

      <PanelContent className="flex flex-1 flex-col gap-2.5">
        {opportunities.map((track) => {
          const isSelected = activeCategoryFilter === track.id;
          return (
            <button
              key={track.id}
              type="button"
              onClick={() => onSelectTrack(track.id)}
              aria-pressed={isSelected}
              className={cn(
                "group flex w-full items-center justify-between gap-3 rounded-xl border p-3.5 text-left transition-colors cursor-pointer",
                isSelected
                  ? "border-accent/55 bg-accent/12"
                  : "border-transparent bg-surface-elevated hover:bg-surface-muted"
              )}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Badge variant={track.urgency}>
                    {track.count} members
                  </Badge>
                  <p className="truncate font-display text-sm font-semibold text-ink">
                    {track.title}
                  </p>
                </div>
                <p className="mt-1 text-xs text-ink-muted">{track.subtitle}</p>
              </div>

              <div className="flex shrink-0 items-center gap-2 tabular-nums">
                <div className="text-right">
                  <p className="font-display text-sm font-bold text-ink">
                    {track.potentialPaise !== null
                      ? formatInrFromPaise(track.potentialPaise)
                      : "Needs check"}
                  </p>
                </div>
                <ArrowRight
                  className={cn(
                    "h-4 w-4 transition-transform",
                    isSelected
                      ? "translate-x-0.5 text-accent-text"
                      : "text-ink-muted group-hover:translate-x-0.5"
                  )}
                />
              </div>
            </button>
          );
        })}
      </PanelContent>
    </Panel>
  );
}
