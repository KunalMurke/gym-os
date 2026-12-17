import { Eye, EyeOff } from "lucide-react";
import { useState, type FormEvent } from "react";
import { ArrowRight, KeyRound, Loader2, Lock } from "lucide-react";
import { useAuth } from "@/app/authContext";
import { useDemoSession } from "@/app/demoSessionContext";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { Button } from "@/components/ui/button";
import { Panel, PanelContent, PanelHeader, PanelTitle } from "@/components/ui/card";

export function AuthPage() {
  const { user, signIn, signOut, sendPasswordReset, updatePassword, isPasswordRecovery } =
    useAuth();
  const { enterDemo } = useDemoSession();
  const isFirstTimeInvite = Boolean(user?.invited_at && user?.user_metadata?.password_set !== true);

  const [mode, setMode] = useState<"signin" | "reset">(
    isPasswordRecovery ? "reset" : "signin"
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const handleSignIn = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    setSubmitting(true);
    const { error } = await signIn(email, password);
    setSubmitting(false);
    if (error) {
      setErrorMsg(error);
    }
  };

  const handleSendReset = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    setSubmitting(true);
    const { error } = await sendPasswordReset(email);
    setSubmitting(false);
    if (error) {
      const lower = error.toLowerCase();
      setErrorMsg(
        lower.includes("rate limit") || lower.includes("rate_limit")
          ? "Too many email requests right now. Please wait a few minutes and try again, or contact your administrator."
          : error
      );
    } else {
      setStatusMsg(
        "If an account exists for that email, a recovery link has been sent."
      );
    }
  };

  const handleUpdatePassword = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    if (newPassword.length < 8) {
      setErrorMsg("Password must be at least 8 characters.");
      return;
    }
    setSubmitting(true);
    const { error } = await updatePassword(newPassword);
    if (error) {
      setSubmitting(false);
      setErrorMsg(error);
    } else {
      await signOut();
      setNewPassword("");
      setMode("signin");
      setSubmitting(false);
      setStatusMsg("Password updated. Please sign in with your new password.");
    }
  };

  return (
    <div className="flex min-h-dvh flex-col justify-between bg-canvas text-ink">
      <header className="mx-auto flex h-16 w-full max-w-5xl items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent font-display text-xs font-bold text-accent-ink">
            G
          </div>
          <span className="font-display text-sm font-bold tracking-tight text-ink">
            GYM OS
          </span>
        </div>
        <ThemeToggle />
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 items-center px-4 py-8">
        <Panel elevated className="w-full">
          <PanelHeader>
            <div>
              <PanelTitle>
                {isPasswordRecovery
                  ? isFirstTimeInvite
                    ? "Create your password"
                    : "Set new password"
                  : mode === "signin"
                    ? "Welcome back"
                    : "Reset password"}
              </PanelTitle>
              <p className="mt-1 text-xs text-ink-muted">
                {isPasswordRecovery
                  ? isFirstTimeInvite
                    ? "Welcome to GYM OS. Set a password for your account to finish activating access."
                    : "Choose a new password for your account."
                  : mode === "signin"
                    ? "Sign in to your GYM OS account."
                    : "Enter your email address to receive a password reset link."}
              </p>
            </div>
            {isPasswordRecovery ? (
              <KeyRound className="h-5 w-5 text-accent-text" />
            ) : (
              <Lock className="h-5 w-5 text-accent-text" />
            )}
          </PanelHeader>

          <PanelContent className="space-y-4">
            {errorMsg && (
              <div
                role="alert"
                className="rounded-lg bg-status-error/12 px-3.5 py-2.5 text-xs text-status-error"
              >
                {errorMsg}
              </div>
            )}
            {statusMsg && (
              <div
                role="status"
                className="rounded-lg bg-status-success/12 px-3.5 py-2.5 text-xs text-status-success"
              >
                {statusMsg}
              </div>
            )}

            {isPasswordRecovery ? (
              <form onSubmit={handleUpdatePassword} className="space-y-3">
                <div>
                  <label
                    htmlFor="new-password"
                    className="mb-1.5 block text-xs font-medium text-ink-muted"
                  >
                    New password
                  </label>
                  <div className="relative">
                    <input
                      id="new-password"
                      type={showPassword ? "text" : "password"}
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="w-full rounded-lg border border-hairline bg-surface-elevated px-3 py-2.5 pr-10 text-sm text-ink focus:outline-none focus:ring-1 focus:ring-accent"
                    />
                    <button
                      type="button"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <Button type="submit" className="w-full" disabled={submitting}>
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    "Save new password"
                  )}
                </Button>
              </form>
            ) : mode === "signin" ? (
              <form onSubmit={handleSignIn} className="space-y-3">
                <div>
                  <label
                    htmlFor="owner-email"
                    className="mb-1.5 block text-xs font-medium text-ink-muted"
                  >
                    Email
                  </label>
                  <input
                    id="owner-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="owner@yourgym.in"
                    className="w-full rounded-lg border border-hairline bg-surface-elevated px-3 py-2.5 text-sm text-ink focus:outline-none focus:ring-1 focus:ring-accent"
                  />
                </div>
                <div>
                  <label
                    htmlFor="owner-password"
                    className="mb-1.5 block text-xs font-medium text-ink-muted"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="owner-password"
                      type={showPassword ? "text" : "password"}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full rounded-lg border border-hairline bg-surface-elevated px-3 py-2.5 pr-10 text-sm text-ink focus:outline-none focus:ring-1 focus:ring-accent"
                    />
                    <button
                      type="button"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <Button
                  type="submit"
                  size="lg"
                  className="w-full"
                  disabled={submitting}
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <>
                      <span>Sign in</span>
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </Button>

                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setStatusMsg(null);
                    setMode("reset");
                  }}
                  className="w-full pt-1 text-center text-xs text-ink-muted hover:text-ink cursor-pointer"
                >
                  Forgot password?
                </button>
              </form>
            ) : (
              <form onSubmit={handleSendReset} className="space-y-3">
                <div>
                  <label
                    htmlFor="reset-email"
                    className="mb-1.5 block text-xs font-medium text-ink-muted"
                  >
                    Email address
                  </label>
                  <input
                    id="reset-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="owner@yourgym.in"
                    className="w-full rounded-lg border border-hairline bg-surface-elevated px-3 py-2.5 text-sm text-ink focus:outline-none focus:ring-1 focus:ring-accent"
                  />
                </div>

                <Button
                  type="submit"
                  size="lg"
                  className="w-full"
                  disabled={submitting}
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    "Send recovery email"
                  )}
                </Button>

                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setStatusMsg(null);
                    setMode("signin");
                  }}
                  className="w-full pt-1 text-center text-xs text-ink-muted hover:text-ink cursor-pointer"
                >
                  Back to sign in
                </button>
              </form>
            )}

            <div className="border-t border-hairline pt-4">
              <Button
                type="button"
                variant="secondary"
                className="w-full"
                onClick={() => enterDemo()}
              >
                Explore Demo
              </Button>
              <p className="mt-2 text-center text-[11px] text-ink-muted">
                Demo Mode uses local fictional data only and never touches live
                gym accounts.
              </p>
            </div>
          </PanelContent>
        </Panel>
      </main>

      <footer className="mx-auto w-full max-w-5xl px-4 py-4 text-xs text-ink-muted sm:px-6">
        Owner accounts are provisioned by an administrator.
      </footer>
    </div>
  );
}
