import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bell,
  CheckCircle2,
  Clock,
  PauseCircle,
  RotateCcw,
  ShieldAlert,
} from "lucide-react";
import { useAuth } from "@/app/authContext";
import { useDemoSession } from "@/app/demoSessionContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/state-views";
import type { MembersRepositoryContext } from "@/features/members/membersRepository";
import { cn } from "@/lib/utils";
import {
  fetchAutomationWorkspace,
  retryFailedReminderJob,
  saveAutomationSettings,
  setReminderRuleEnabled,
} from "./automationRepository";
import type {
  GymAutomationSettings,
  MessageTemplateRecord,
  ReminderJobRecord,
  ReminderRuleRecord,
} from "./types";

type JobTab = "queued" | "sent" | "skipped" | "failed";

export function AutomationsPage() {
  const { isAuthenticated, activeGym } = useAuth();
  const { tenant } = useDemoSession();

  const repoCtx: MembersRepositoryContext = useMemo(
    () => ({
      isLive: isAuthenticated,
      gymId: isAuthenticated ? (activeGym?.id ?? "") : tenant.id,
    }),
    [isAuthenticated, activeGym?.id, tenant.id]
  );

  const [settings, setSettings] = useState<GymAutomationSettings | null>(null);
  const [rules, setRules] = useState<ReminderRuleRecord[]>([]);
  const [templates, setTemplates] = useState<MessageTemplateRecord[]>([]);
  const [jobs, setJobs] = useState<ReminderJobRecord[]>([]);
  const [jobTab, setJobTab] = useState<JobTab>("queued");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!repoCtx.gymId) return;
    setLoading(true);
    setErrorMsg(null);
    const res = await fetchAutomationWorkspace(repoCtx);
    setLoading(false);
    if (res.error) {
      setErrorMsg(res.error);
      return;
    }
    setSettings(res.settings);
    setRules(res.rules);
    setTemplates(res.templates);
    setJobs(res.jobs);
  }, [repoCtx]);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      if (active) void loadData();
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [loadData]);

  const handleMasterToggle = async () => {
    if (!settings) return;
    await saveAutomationSettings(repoCtx, {
      automation_enabled: !settings.automation_enabled,
    });
    void loadData();
  };

  const handleRuleToggle = async (rule: ReminderRuleRecord) => {
    await setReminderRuleEnabled(repoCtx, rule.id, !rule.is_enabled);
    void loadData();
  };

  const handleRetryJob = async (jobId: string) => {
    await retryFailedReminderJob(repoCtx, jobId);
    void loadData();
  };

  const filteredJobs = jobs.filter((j) => j.status === jobTab);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink">
            Automations
          </h1>
          <p className="text-xs text-ink-muted">
            Automatic renewal &amp; payment reminders (IST · Asia/Kolkata)
          </p>
        </div>

        {settings && (
          <Button
            type="button"
            variant={settings.automation_enabled ? "default" : "secondary"}
            size="sm"
            onClick={() => void handleMasterToggle()}
          >
            <Bell className="h-3.5 w-3.5" />
            {settings.automation_enabled
              ? "Automation On"
              : "Automation Off"}
          </Button>
        )}
      </div>

      {/* Honest WhatsApp Integration Status */}
      <div className="flex items-start gap-3 rounded-xl bg-surface p-4 text-xs">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-accent-text" />
        <div>
          <p className="font-semibold text-ink">
            {isAuthenticated
              ? "WhatsApp Cloud API: Not connected (live sending disabled)"
              : "WhatsApp Cloud API: Demo simulation mode"}
          </p>
          <p className="mt-0.5 text-ink-muted">
            {isAuthenticated
              ? "Configure Meta credentials and approved templates before enabling live sending. You can still configure your rules and preview templates now."
              : "Simulated reminders and delivery states run locally without contacting Meta."}
          </p>
        </div>
      </div>

      {loading ? (
        <div className="space-y-2">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : errorMsg ? (
        <ErrorState
          title="Unable to load automations"
          description={errorMsg}
          actionLabel="Retry"
          onAction={() => void loadData()}
        />
      ) : (
        <>
          {/* Reminder Rules */}
          <section className="space-y-3">
            <h2 className="font-display text-base font-semibold text-ink">
              Reminder schedule
            </h2>
            <ul className="divide-y divide-hairline overflow-hidden rounded-xl bg-surface">
              {rules.map((rule) => (
                <li
                  key={rule.id}
                  className="flex items-center justify-between gap-3 px-4 py-3.5"
                >
                  <div>
                    <p className="text-sm font-medium text-ink">{rule.name}</p>
                    <p className="text-xs text-ink-muted">
                      Sent at {settings?.reminder_send_hour_ist ?? 9}:00 AM IST
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant={rule.is_enabled ? "default" : "secondary"}
                    onClick={() => void handleRuleToggle(rule)}
                  >
                    {rule.is_enabled ? "Enabled" : "Disabled"}
                  </Button>
                </li>
              ))}
            </ul>
          </section>

          {/* Reminder Activity Queue */}
          <section className="space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="font-display text-base font-semibold text-ink">
                Reminder activity
              </h2>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ["queued", "Upcoming"],
                    ["sent", "Sent"],
                    ["skipped", "Skipped"],
                    ["failed", "Failed"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setJobTab(key)}
                    className={cn(
                      "rounded-full px-3 py-1 text-xs font-medium cursor-pointer",
                      jobTab === key
                        ? "bg-accent text-accent-ink font-semibold"
                        : "bg-surface text-ink-muted hover:text-ink"
                    )}
                  >
                    {label} ({jobs.filter((j) => j.status === key).length})
                  </button>
                ))}
              </div>
            </div>

            {filteredJobs.length === 0 ? (
              <EmptyState
                title={`No ${jobTab} reminders`}
                description="Reminder jobs will appear here as memberships approach expiry or due dates."
              />
            ) : (
              <ul className="divide-y divide-hairline overflow-hidden rounded-xl bg-surface">
                {filteredJobs.map((job) => (
                  <li
                    key={job.id}
                    className="flex items-center justify-between gap-3 px-4 py-3.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        {job.status === "sent" ? (
                          <CheckCircle2 className="h-4 w-4 text-status-success" />
                        ) : job.status === "queued" ? (
                          <Clock className="h-4 w-4 text-accent-text" />
                        ) : (
                          <PauseCircle className="h-4 w-4 text-status-warning" />
                        )}
                        <p className="truncate text-sm font-medium text-ink">
                          {job.member_name ?? "Member"} ·{" "}
                          {job.rule_name ?? "Reminder"}
                        </p>
                      </div>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        {job.skip_or_fail_reason ?? `Scheduled ${job.scheduled_for}`}
                      </p>
                    </div>

                    {job.status === "failed" && (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => void handleRetryJob(job.id)}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Retry
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Message Templates */}
          <section className="space-y-3">
            <h2 className="font-display text-base font-semibold text-ink">
              Message templates
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {templates.map((tpl) => (
                <div key={tpl.id} className="rounded-xl bg-surface p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-display text-sm font-semibold text-ink">
                      {tpl.name}
                    </p>
                    <Badge
                      variant={
                        tpl.approval_status === "approved"
                          ? "success"
                          : "neutral"
                      }
                    >
                      {tpl.approval_status === "approved"
                        ? "Meta approved"
                        : "Draft"}
                    </Badge>
                  </div>
                  <p className="text-xs leading-relaxed text-ink-muted">
                    {tpl.body_text}
                  </p>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
