import { Link } from "react-router-dom";
import { ArrowRight, CheckCircle2, Clock, PauseCircle, ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Panel, PanelContent, PanelHeader, PanelTitle } from "@/components/ui/card";
import type { AutomationJobItem } from "../data/demoDashboardData";

interface AutomationRadarProps {
  totalMembers: number;
  verifiedEligible: number;
  unverifiedBlocked: number;
  optedOut: number;
  jobs: AutomationJobItem[];
}

const JOB_BADGE_MAP: Record<
  AutomationJobItem["state"],
  "volt" | "warning" | "success" | "neutral"
> = {
  scheduled: "volt",
  paused: "warning",
  active: "success",
  unavailable: "neutral",
};

function JobIcon({ state }: { state: AutomationJobItem["state"] }) {
  switch (state) {
    case "scheduled":
      return <Clock className="h-3.5 w-3.5 shrink-0 text-accent-text" />;
    case "paused":
      return <PauseCircle className="h-3.5 w-3.5 shrink-0 text-status-warning" />;
    case "active":
      return <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-status-success" />;
    case "unavailable":
      return <PauseCircle className="h-3.5 w-3.5 shrink-0 text-ink-muted" />;
  }
}

export function AutomationRadar({
  totalMembers,
  verifiedEligible,
  unverifiedBlocked,
  optedOut,
  jobs,
}: AutomationRadarProps) {
  const verifiedPct =
    totalMembers > 0 ? Math.round((verifiedEligible / totalMembers) * 100) : 0;
  const unverifiedPct =
    totalMembers > 0 ? Math.round((unverifiedBlocked / totalMembers) * 100) : 0;
  const optedOutPct = Math.max(0, 100 - verifiedPct - unverifiedPct);

  return (
    <Panel className="flex h-full flex-col">
      <PanelHeader className="items-center">
        <div>
          <PanelTitle>Automation assistant</PanelTitle>
          <p className="mt-0.5 text-xs text-ink-muted">
            Reminders, paused members, and replies
          </p>
        </div>
        <Link
          to="/automations"
          className="inline-flex items-center gap-1 text-xs font-medium text-accent-text hover:underline"
        >
          <span>Manage</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </PanelHeader>

      <PanelContent className="flex flex-1 flex-col justify-between gap-4">
        {/* Member Eligibility Summary */}
        <div className="rounded-lg bg-surface-elevated p-3.5">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-medium text-ink">Reminder reach</span>
            <span className="font-semibold text-ink tabular-nums">
              {verifiedEligible} of {totalMembers} members
            </span>
          </div>

          <div
            aria-label="Member reminder eligibility breakdown"
            className="flex h-2 w-full overflow-hidden rounded-full bg-surface-muted"
          >
            <div
              className="h-full bg-status-success"
              style={{ width: `${verifiedPct}%` }}
              title={`Ready for reminders: ${verifiedEligible}`}
            />
            <div
              className="h-full bg-status-warning"
              style={{ width: `${unverifiedPct}%` }}
              title={`To verify: ${unverifiedBlocked}`}
            />
            <div
              className="h-full bg-status-error"
              style={{ width: `${optedOutPct}%` }}
              title={`Opted out: ${optedOut}`}
            />
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted tabular-nums">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-status-success" />
              Ready {verifiedEligible}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-status-warning" />
              To verify {unverifiedBlocked}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-status-error" />
              Opted out {optedOut}
            </span>
          </div>
        </div>

        {/* Simple Safety Note */}
        <div className="flex items-start gap-2.5 rounded-lg bg-status-warning/10 px-3.5 py-2.5">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-status-warning" />
          <p className="text-xs leading-relaxed text-ink">
            <strong className="font-semibold tabular-nums">
              {unverifiedBlocked} members to verify
            </strong>{" "}
            are paused from automated reminders until you confirm their details.
          </p>
        </div>

        {/* Clean Assistant Task Rows */}
        <ul className="space-y-2">
          {jobs.map((job) => (
            <li
              key={job.id}
              className="rounded-lg bg-surface-elevated/75 p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <JobIcon state={job.state} />
                  <p className="truncate text-xs font-semibold text-ink">
                    {job.name}
                  </p>
                </div>
                <Badge variant={JOB_BADGE_MAP[job.state]}>
                  {job.stateLabel}
                </Badge>
              </div>
              <p className="mt-1 text-xs text-ink-muted">
                {job.scheduleLabel} · {job.detail}
              </p>
            </li>
          ))}
        </ul>
      </PanelContent>
    </Panel>
  );
}
