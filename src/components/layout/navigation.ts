import {
  Dumbbell,
  BarChart3,
  Bot,
  Building2,
  Clock,
  CreditCard,
  Home,
  IdCard,
  MessageSquare,
  RefreshCw,
  Settings,
  ShieldCheck,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { AppRole } from "@/app/authContext";

export interface NavRouteItem {
  path: string;
  label: string;
  shortLabel: string;
  icon: LucideIcon;
  section: "main" | "membership" | "finance" | "training" | "tools";
  badge?: string;
  roles?: readonly AppRole[];
}

export const APP_NAV_ROUTES: readonly NavRouteItem[] = [
  {
    path: "/",
    label: "Dashboard",
    shortLabel: "Dashboard",
    icon: Home,
    section: "main",
    roles: ["owner", "manager", "trainer"],
  },
  {
    path: "/super-admin",
    label: "Platform Console",
    shortLabel: "Platform",
    icon: Building2,
    section: "main",
    roles: ["super_admin"],
  },
  {
    path: "/support-centre",
    label: "Support Centre",
    shortLabel: "Support",
    icon: ShieldCheck,
    section: "main",
    roles: ["super_admin"],
  },
  {
    path: "/super-admin-settings",
    label: "Settings",
    shortLabel: "Settings",
    icon: Settings,
    section: "main",
    roles: ["super_admin"],
  },
  {
    path: "/members",
    label: "Members",
    shortLabel: "Members",
    icon: Users,
    section: "membership",
    roles: ["owner", "manager", "trainer"],
  },
  {
    path: "/plans",
    label: "Membership Plans",
    shortLabel: "Plans",
    icon: IdCard,
    section: "membership",
    roles: ["owner", "manager"],
  },
  {
    path: "/renewals",
    label: "Renewals",
    shortLabel: "Renewals",
    icon: RefreshCw,
    section: "membership",
    roles: ["owner", "manager"],
  },
  {
    path: "/payments",
    label: "Payments",
    shortLabel: "Payments",
    icon: CreditCard,
    section: "finance",
    roles: ["owner", "manager"],
  },
  {
    path: "/pending-payments",
    label: "Pending Payments",
    shortLabel: "Pending",
    icon: Clock,
    section: "finance",
    roles: ["owner", "manager"],
  },
  {
    path: "/inbox",
    label: "WhatsApp",
    shortLabel: "WhatsApp",
    icon: MessageSquare,
    section: "tools",
    badge: "3",
    roles: ["owner", "manager", "trainer"],
  },
  {
    path: "/automations",
    label: "Automations",
    shortLabel: "Automations",
    icon: Bot,
    section: "tools",
    roles: ["owner", "manager"],
  },
  {
    path: "/trainer/clients",
    label: "My Clients",
    shortLabel: "Clients",
    icon: Users,
    section: "training",
    roles: ["trainer"],
  },
  {
    path: "/trainer/sessions",
    label: "PT Sessions",
    shortLabel: "Sessions",
    icon: Dumbbell,
    section: "training",
    roles: ["trainer"],
  },
  {
    path: "/personal-training",
    label: "Personal Training",
    shortLabel: "Training",
    icon: Dumbbell,
    section: "training",
    roles: ["owner", "manager"],
  },
  {
    path: "/staff",
    label: "Staff",
    shortLabel: "Staff",
    icon: ShieldCheck,
    section: "tools",
    roles: ["owner"],
  },
  {
    path: "/reports",
    label: "Reports",
    shortLabel: "Reports",
    icon: BarChart3,
    section: "finance",
    roles: ["owner", "manager"],
  },
  {
    path: "/settings",
    label: "Settings",
    shortLabel: "Settings",
    icon: Settings,
    section: "tools",
    roles: ["owner", "manager"],
  },
] as const;

export const MOBILE_PRIMARY_PATHS = new Set([
  "/",
  "/members",
  "/pending-payments",
  "/payments",
]);
