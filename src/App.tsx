import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { MotionConfig } from "motion/react";
import { Loader2 } from "lucide-react";
import { AuthProvider } from "@/app/AuthProvider";
import { useAuth } from "@/app/authContext";
import { DemoSessionProvider } from "@/app/DemoSessionProvider";
import { useDemoSession } from "@/app/demoSessionContext";
import { ThemeProvider } from "@/app/ThemeProvider";
import { AppShell } from "@/components/layout/AppShell";
import { AuthPage } from "@/features/auth/AuthPage";
import { MfaGate } from "@/features/auth/MfaGate";
import { AutomationsPage } from "@/features/automations/AutomationsPage";
import { DashboardPage } from "@/features/dashboard/DashboardPage";
import { DemoEntryScreen } from "@/features/demo/DemoEntryScreen";
import { InboxPage } from "@/features/inbox/InboxPage";
import { MembersPage } from "@/features/members/MembersPage";
import { MembershipsPage } from "@/features/memberships/MembershipsPage";
import { PaymentsPage } from "@/features/payments/PaymentsPage";
import { ReportsPage } from "@/features/reports/ReportsPage";
import { SettingsPage } from "@/features/settings/SettingsPage";
import { SuperAdminPage } from "@/pages/SuperAdminPage";
import { SupportWorkspace } from "@/pages/SupportWorkspace";
import { SupportModeProvider } from "@/app/SupportModeContext";
import { StaffPage } from "@/pages/StaffPage";
import { PersonalTrainingPage } from "@/pages/PersonalTrainingPage";
import { PendingPaymentsPage } from "@/pages/PendingPaymentsPage";
import { RenewalsPage } from "@/pages/RenewalsPage";
import { useActiveRole } from "@/app/useActiveRole";

function AppRoutes() {
  const { isAuthenticated, isLoading, isPasswordRecovery, isPlatformAdmin, mfaVerified, activeGym, signOut } = useAuth();
  const { isDemoActive } = useDemoSession();
  const { role, isSuperAdmin } = useActiveRole();

  if (isLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-canvas text-ink">
        <div className="flex items-center gap-2.5 text-sm text-ink-muted">
          <Loader2 className="h-4 w-4 animate-spin text-accent-text" />
          <span>Loading workspace...</span>
        </div>
      </div>
    );
  }

  if (isPasswordRecovery) {
    return <AuthPage />;
  }

  if (!isAuthenticated && !isDemoActive) {
    return (
      <Routes>
        <Route path="/demo" element={<DemoEntryScreen />} />
        <Route path="*" element={<AuthPage />} />
      </Routes>
    );
  }

  if (
    isAuthenticated &&
    !isDemoActive &&
    (role === "owner" || isPlatformAdmin) &&
    !mfaVerified
  ) {
    return <MfaGate />;
  }

  if (role === "super_admin") {
    return (
      <AppShell>
        <Routes>
          <Route path="/" element={<SuperAdminPage key="overview" />} />
          <Route path="/super-admin" element={<SuperAdminPage key="super-admin" />} />
          <Route path="/support-centre" element={<SuperAdminPage key="support" initialTab="support" />} />
          <Route path="/super-admin-settings" element={<SuperAdminPage key="settings" initialTab="settings" />} />
          <Route path="/support/*" element={<SupportWorkspace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AppShell>
    );
  }

  if (isAuthenticated && !isDemoActive && activeGym?.status === "suspended") {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-canvas p-6 text-ink">
        <div className="w-full max-w-md rounded-2xl border border-hairline bg-surface p-6 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-500/15 text-amber-400 font-bold text-lg">
            !
          </div>
          <h1 className="font-display text-xl font-semibold text-ink">
            Gym Access Suspended
          </h1>
          <p className="text-sm text-ink-muted">
            Access to <strong className="text-ink">{activeGym.name}</strong> has been temporarily
            suspended by the platform administrator. Please contact support to restore access.
          </p>
          <button
            type="button"
            onClick={() => void signOut()}
            className="w-full rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-accent-ink hover:brightness-105"
          >
            Sign out
          </button>
        </div>
      </div>
    );
  }

  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/members" element={<MembersPage />} />
        <Route
          path="/plans"
          element={role === "trainer" ? <Navigate to="/" replace /> : <MembershipsPage />}
        />
        <Route
          path="/renewals"
          element={role === "trainer" ? <Navigate to="/" replace /> : <RenewalsPage />}
        />
        <Route path="/memberships" element={<Navigate to="/plans" replace />} />
        <Route
          path="/payments"
          element={role === "trainer" ? <Navigate to="/" replace /> : <PaymentsPage />}
        />
        <Route
          path="/pending-payments"
          element={role === "trainer" ? <Navigate to="/" replace /> : <PendingPaymentsPage />}
        />
        <Route path="/inbox" element={<InboxPage />} />
        <Route path="/automations" element={<AutomationsPage />} />
        <Route
          path="/reports"
          element={role === "trainer" ? <Navigate to="/" replace /> : <ReportsPage />}
        />
        <Route
          path="/trainer/clients"
          element={role === "trainer" ? <DashboardPage /> : <Navigate to="/" replace />}
        />
        <Route
          path="/trainer/sessions"
          element={role === "trainer" ? <DashboardPage /> : <Navigate to="/" replace />}
        />
        <Route
          path="/personal-training"
          element={
            role === "owner" || role === "manager" ? (
              <PersonalTrainingPage />
            ) : (
              <Navigate to="/" replace />
            )
          }
        />
        <Route
          path="/staff"
          element={role === "owner" ? <StaffPage /> : <Navigate to="/" replace />}
        />
        <Route
          path="/super-admin"
          element={isSuperAdmin ? <SuperAdminPage /> : <Navigate to="/" replace />}
        />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppShell>
  );
}

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ThemeProvider>
        <AuthProvider>
          <SupportModeProvider>
            <DemoSessionProvider>
              <BrowserRouter>
                <AppRoutes />
              </BrowserRouter>
            </DemoSessionProvider>
          </SupportModeProvider>
        </AuthProvider>
      </ThemeProvider>
    </MotionConfig>
  );
}

export default App;
