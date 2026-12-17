import { Link } from "react-router-dom";
import { CheckCircle2, Circle, ArrowRight } from "lucide-react";

interface SetupChecklistCardProps {
  hasBranding: boolean;
  hasMembers: boolean;
}

export function SetupChecklistCard({
  hasBranding,
  hasMembers,
}: SetupChecklistCardProps) {
  const steps = [
    {
      label: "Configure gym details and branding",
      done: hasBranding,
      to: "/settings",
    },
    {
      label: "Create membership plans",
      done: hasMembers,
      to: "/plans",
    },
    {
      label: "Add or import members",
      done: hasMembers,
      to: "/members",
    },
    {
      label: "Configure payment reminders",
      done: false,
      to: "/automations",
    },
    {
      label: "Set up staff access (optional)",
      done: false,
      to: "/staff",
    },
  ];

  const completed = steps.filter((s) => s.done).length;

  return (
    <div className="rounded-2xl border border-hairline bg-surface p-5 space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-display text-base font-bold text-ink">
            Gym Setup Checklist
          </h2>
          <p className="text-xs text-ink-muted">
            {completed} of {steps.length} steps completed
          </p>
        </div>
      </div>
      <div className="space-y-2">
        {steps.map((step) => (
          <Link
            key={step.label}
            to={step.to}
            className="flex items-center justify-between rounded-xl border border-hairline bg-canvas px-3 py-2.5 text-xs hover:border-accent transition"
          >
            <span className="flex items-center gap-2 text-ink">
              {step.done ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              ) : (
                <Circle className="h-4 w-4 text-ink-muted" />
              )}
              {step.label}
            </span>
            <ArrowRight className="h-3.5 w-3.5 text-ink-muted" />
          </Link>
        ))}
      </div>
    </div>
  );
}
