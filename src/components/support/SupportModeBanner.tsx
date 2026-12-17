import { useEffect, useState } from "react";
import { ShieldAlert, LogOut, XCircle, Clock } from "lucide-react";
import { useSupportMode } from "../../app/SupportModeContext";

function formatRemaining(expiresAt: string | null): string {
  if (!expiresAt) return "00:00:00";
  const diffMs = Math.max(0, new Date(expiresAt).getTime() - Date.now());
  const totalSec = Math.floor(diffMs / 1000);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function SupportModeBanner({
  onExit,
}: {
  onExit: () => void;
}) {
  const { activeGrant, isSupportMode, exitSupportMode, closeSupportGrant } = useSupportMode();
  const [remaining, setRemaining] = useState(() => formatRemaining(activeGrant?.expires_at ?? null));
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    if (!activeGrant?.expires_at) return;
    const timer = window.setInterval(() => {
      setRemaining(formatRemaining(activeGrant.expires_at));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeGrant?.expires_at]);

  if (!isSupportMode || !activeGrant) return null;

  const scope = activeGrant.approved_scope ?? activeGrant.requested_scope ?? [];

  const handleExit = async () => {
    await exitSupportMode();
    onExit();
  };

  const handleCloseGrant = async () => {
    setClosing(true);
    try {
      await closeSupportGrant();
      onExit();
    } finally {
      setClosing(false);
    }
  };

  return (
    <div
      role="region"
      aria-label="Support Mode Banner"
      className="sticky top-0 z-40 w-full bg-amber-500/15 border-b border-amber-400/40 backdrop-blur-md px-4 py-2.5 text-ink"
    >
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 border border-amber-400/40 px-2.5 py-0.5 font-semibold text-amber-200">
            <ShieldAlert className="w-3.5 h-3.5" />
            SUPPORT MODE — READ ONLY
          </span>
          <span className="font-semibold text-ink">
            {activeGrant.gyms?.name ?? "Gym"}
          </span>
          <span className="text-ink-muted hidden md:inline">
            Scope: <span className="text-ink">{scope.join(", ")}</span>
          </span>
          <span className="inline-flex items-center gap-1 font-mono text-xs bg-canvas/70 border border-hairline rounded px-2 py-0.5 text-volt">
            <Clock className="w-3 h-3" />
            {remaining}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExit}
            className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-canvas/80 px-3 py-1.5 text-xs font-medium text-ink hover:bg-white/10"
          >
            <LogOut className="w-3.5 h-3.5" />
            Exit Support Mode
          </button>
          <button
            type="button"
            disabled={closing}
            onClick={handleCloseGrant}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-400/40 bg-red-500/15 px-3 py-1.5 text-xs font-medium text-red-200 hover:bg-red-500/25 disabled:opacity-50"
          >
            <XCircle className="w-3.5 h-3.5" />
            {closing ? "Closing..." : "Close Access"}
          </button>
        </div>
      </div>
    </div>
  );
}
