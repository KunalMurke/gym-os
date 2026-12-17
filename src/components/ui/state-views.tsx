import type { HTMLAttributes } from "react";
import { AlertTriangle, CheckCircle2, Inbox } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "./button";
import { Panel } from "./card";

export function Skeleton({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "animate-pulse rounded-[4px] bg-surface-muted/80 border border-hairline",
        className
      )}
      {...props}
    />
  );
}

interface StateViewProps {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  className?: string;
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
  className,
}: StateViewProps) {
  return (
    <Panel
      className={cn(
        "flex flex-col items-center justify-center p-8 text-center",
        className
      )}
    >
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-[4px] border border-hairline-strong bg-surface-elevated text-ink-muted">
        <Inbox className="h-5 w-5" />
      </div>
      <h3 className="font-display text-sm font-semibold text-ink">{title}</h3>
      <p className="mt-1 max-w-sm text-xs leading-relaxed text-ink-muted">
        {description}
      </p>
      {actionLabel && onAction && (
        <Button variant="secondary" size="sm" onClick={onAction} className="mt-4">
          {actionLabel}
        </Button>
      )}
    </Panel>
  );
}

export function ErrorState({
  title,
  description,
  actionLabel,
  onAction,
  className,
}: StateViewProps) {
  return (
    <Panel
      className={cn(
        "flex flex-col items-center justify-center border-status-error/35 p-8 text-center",
        className
      )}
    >
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-[4px] border border-status-error/30 bg-status-error/12 text-status-error">
        <AlertTriangle className="h-5 w-5" />
      </div>
      <h3 className="font-display text-sm font-semibold text-ink">{title}</h3>
      <p className="mt-1 max-w-sm text-xs leading-relaxed text-ink-muted">
        {description}
      </p>
      {actionLabel && onAction && (
        <Button variant="outline" size="sm" onClick={onAction} className="mt-4">
          {actionLabel}
        </Button>
      )}
    </Panel>
  );
}

export function SuccessNotice({
  title,
  description,
  className,
}: Omit<StateViewProps, "actionLabel" | "onAction">) {
  return (
    <div
      role="status"
      className={cn(
        "flex items-start gap-3 rounded-[4px] border border-status-success/30 bg-status-success/10 p-3.5 text-left",
        className
      )}
    >
      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-status-success" />
      <div>
        <p className="text-xs font-semibold text-ink">{title}</p>
        <p className="mt-0.5 text-xs text-ink-muted">{description}</p>
      </div>
    </div>
  );
}
