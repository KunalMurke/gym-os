import { createContext, useContext } from "react";
import type { Session, User } from "@supabase/supabase-js";

export type GymRole = "owner" | "manager" | "trainer";
export type AppRole = "super_admin" | GymRole;

export type PermissionKey =
  | "view_members"
  | "manage_members"
  | "view_memberships"
  | "manage_memberships"
  | "record_payments"
  | "allow_direct_payment_confirmation"
  | "approve_payments"
  | "view_financials"
  | "view_inbox"
  | "send_whatsapp"
  | "send_non_financial_whatsapp"
  | "view_reports"
  | "manage_staff"
  | "manage_settings"
  | "view_assigned_members"
  | "view_trainer_member_phones"
  | "view_own_commissions";

export interface AuthorizedGym {
  id: string;
  slug: string;
  name: string;
  locationLabel: string | null;
  tagline: string | null;
  brandAccentHex: string;
  timezone: string;
  currency: string;
  upiVpa: string | null;
  onboardingCompleted: boolean;
  status: "active" | "suspended";
  role: GymRole;
  gymUserId: string;
  permissions: Record<string, boolean>;
}

export interface AuthContextValue {
  session: Session | null;
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  authError: string | null;
  isPlatformAdmin: boolean;
  mfaVerified: boolean;
  refreshMfa: () => Promise<void>;
  gyms: AuthorizedGym[];
  activeGym: AuthorizedGym | null;
  selectGym: (gymId: string) => void;
  hasPermission: (perm: PermissionKey) => boolean;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  sendPasswordReset: (email: string) => Promise<{ error: string | null }>;
  updatePassword: (newPassword: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  refreshGyms: () => Promise<void>;
  isPasswordRecovery: boolean;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}
