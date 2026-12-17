import type { HTMLAttributes } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium tabular-nums",
  {
    variants: {
      variant: {
        neutral: "border-hairline bg-surface-elevated text-ink-muted",
        volt: "border-accent/35 bg-accent/14 text-accent-text",
        success:
          "border-status-success/25 bg-status-success/10 text-status-success",
        pending:
          "border-status-pending/30 bg-status-pending/10 text-status-pending",
        warning:
          "border-status-warning/30 bg-status-warning/10 text-status-warning",
        error: "border-status-error/30 bg-status-error/10 text-status-error",
      },
    },
    defaultVariants: {
      variant: "neutral",
    },
  }
);

export interface BadgeProps
  extends HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}
