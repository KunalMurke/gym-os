import { Link } from "react-router-dom";
import {
  CreditCard,
  MessageSquare,
  RefreshCw,
  UserPlus,
} from "lucide-react";

interface QuickActionsBarProps {
  overdueCount: number;
  unreadCount: number;
}

export function QuickActionsBar({
  overdueCount,
  unreadCount,
}: QuickActionsBarProps) {
  const actions = [
    {
      to: "/members",
      label: "Add Member",
      hint: "New or register entry",
      icon: UserPlus,
      highlight: true,
    },
    {
      to: "/payments",
      label: "Record Payment",
      hint: "Cash or direct UPI",
      icon: CreditCard,
      highlight: false,
    },
    {
      to: "/memberships",
      label: "Review Renewals",
      hint: `${overdueCount} overdue`,
      icon: RefreshCw,
      highlight: false,
    },
    {
      to: "/inbox",
      label: "Open WhatsApp Inbox",
      hint: `${unreadCount} unread`,
      icon: MessageSquare,
      highlight: false,
    },
  ] as const;

  return (
    <nav aria-label="Quick actions" className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
      {actions.map((action) => {
        const Icon = action.icon;
        return (
          <Link
            key={action.label}
            to={action.to}
            className={
              action.highlight
                ? "group flex min-h-[60px] items-center gap-3 rounded-xl bg-accent px-4 py-3 text-accent-ink transition-transform active:scale-[0.99] hover:brightness-95"
                : "group flex min-h-[60px] items-center gap-3 rounded-xl border border-hairline bg-surface px-4 py-3 text-ink transition-colors hover:bg-surface-elevated"
            }
          >
            <div
              className={
                action.highlight
                  ? "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-black/10 text-accent-ink"
                  : "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-surface-elevated text-accent-text"
              }
            >
              <Icon className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="truncate font-display text-sm font-semibold">
                {action.label}
              </p>
              <p
                className={
                  action.highlight
                    ? "truncate text-xs text-accent-ink/75"
                    : "truncate text-xs text-ink-muted"
                }
              >
                {action.hint}
              </p>
            </div>
          </Link>
        );
      })}
    </nav>
  );
}
