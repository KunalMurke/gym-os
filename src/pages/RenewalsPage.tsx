import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { MessageSquare, RefreshCw, Search } from "lucide-react";
import { useActiveRole } from "@/app/useActiveRole";
import { fetchPaymentsWorkspace } from "@/features/payments/paymentsRepository";
import type { MemberRecord, MembershipRecord } from "@/features/members/types";
import { formatInrFromPaise } from "@/lib/currency";
import { todayIsoDate } from "@/lib/dates";
import { WhatsAppTemplateModal } from "@/components/whatsapp/WhatsAppTemplateModal";

type RenewalFilter =
  | "all"
  | "expired"
  | "today"
  | "within_7"
  | "within_30"
  | "needs_verification";

function diffDays(targetIso: string, baseIso: string): number {
  const t = new Date(`${targetIso}T00:00:00Z`).getTime();
  const b = new Date(`${baseIso}T00:00:00Z`).getTime();
  return Math.round((t - b) / (1000 * 60 * 60 * 24));
}

export function RenewalsPage() {
  const navigate = useNavigate();
  const { isLive, activeGymId } = useActiveRole();
  const [members, setMembers] = useState<MemberRecord[]>([]);
  const [memberships, setMemberships] = useState<MembershipRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<RenewalFilter>("all");
  const [page, setPage] = useState(0);
  const [waTarget, setWaTarget] = useState<MemberRecord | null>(null);

  const loadData = useCallback(async () => {
    if (!activeGymId) return;
    setLoading(true);
    try {
      const data = await fetchPaymentsWorkspace({ isLive, gymId: activeGymId });
      setMembers(data.members);
      setMemberships(data.memberships);
    } finally {
      setLoading(false);
    }
  }, [isLive, activeGymId]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadData();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadData]);

  const today = todayIsoDate();
  const memberById = useMemo(
    () => new Map(members.map((m) => [m.id, m])),
    [members]
  );

  // Latest membership per member
  const latestByMember = useMemo(() => {
    const map = new Map<string, MembershipRecord>();
    for (const ms of memberships) {
      const prev = map.get(ms.member_id);
      if (!prev || (ms.end_date ?? "") > (prev.end_date ?? "")) {
        map.set(ms.member_id, ms);
      }
    }
    return Array.from(map.values());
  }, [memberships]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return latestByMember
      .filter((ms) => {
        const m = memberById.get(ms.member_id);
        if (!m || m.is_archived) return false;
        if (q && !(m.full_name.toLowerCase().includes(q) || (m.phone_e164 ?? "").includes(q))) {
          return false;
        }
        if (filter === "needs_verification") {
          return !ms.end_date || ms.verification_status === "needs_review";
        }
        if (!ms.end_date) return false;
        const days = diffDays(ms.end_date, today);
        if (filter === "expired") return days < 0;
        if (filter === "today") return days === 0;
        if (filter === "within_7") return days >= 0 && days <= 7;
        if (filter === "within_30") return days >= 0 && days <= 30;
        return days <= 30;
      })
      .sort((a, b) => (a.end_date ?? "9999-12-31").localeCompare(b.end_date ?? "9999-12-31"));
  }, [latestByMember, memberById, search, filter, today]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink">
          Renewals
        </h1>
        <p className="text-xs text-ink-muted">
          Track expired, expiring today, and upcoming renewals with preserved agreed membership fees.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-ink-muted" />
          <input
            type="text"
            placeholder="Search member name or phone..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-xl border border-hairline bg-surface pl-9 pr-3 py-2 text-xs text-ink"
          />
        </div>
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value as RenewalFilter)}
          className="rounded-xl border border-hairline bg-surface px-3 py-2 text-xs text-ink"
        >
          <option value="all">Expired &amp; Next 30 Days</option>
          <option value="expired">Expired</option>
          <option value="today">Expiring Today</option>
          <option value="within_7">Expiring Within 7 Days</option>
          <option value="within_30">Expiring Within 30 Days</option>
          <option value="needs_verification">Needs Verification</option>
        </select>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-hairline bg-surface p-6 text-xs text-ink-muted">
          Loading renewals...
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-hairline bg-surface p-6 text-xs text-ink-muted">
          No memberships match this renewal window.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.slice(page * 25, (page + 1) * 25).map((ms) => {
            const member = memberById.get(ms.member_id);
            if (!member) return null;
            const days = ms.end_date ? diffDays(ms.end_date, today) : null;
            return (
              <div
                key={ms.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-hairline bg-surface p-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm text-ink">
                      {member.full_name}
                    </span>
                    {days !== null && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          days < 0
                            ? "bg-amber-500/15 text-amber-500"
                            : days <= 7
                              ? "bg-accent/20 text-ink"
                              : "bg-canvas text-ink-muted border border-hairline"
                        }`}
                      >
                        {days < 0
                          ? `${Math.abs(days)}d overdue`
                          : days === 0
                            ? "Expires today"
                            : `${days}d left`}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-ink-muted">
                    {ms.plan_name_snapshot} • Expiry: {ms.end_date ?? "Unknown"} • Previous Fee:{" "}
                    {ms.agreed_price_paise !== null
                      ? formatInrFromPaise(ms.agreed_price_paise)
                      : "Unknown"}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setWaTarget(member)}
                    className="inline-flex items-center gap-1 rounded-xl border border-hairline px-3 py-1.5 text-xs font-medium text-ink hover:bg-canvas"
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    Remind
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate(`/members?renew=${member.id}`)}
                    className="inline-flex items-center gap-1 rounded-xl bg-accent px-3 py-1.5 text-xs font-semibold text-accent-ink"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Renew Now
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {filtered.length > 25 && (
        <div className="flex items-center justify-between rounded-xl bg-surface px-4 py-2.5 text-xs text-ink-muted">
          <span>
            Page {page + 1} / {Math.max(1, Math.ceil(filtered.length / 25))} ({filtered.length} total)
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="rounded-lg border border-hairline px-3 py-1 disabled:opacity-40"
            >
              Prev
            </button>
            <button
              type="button"
              disabled={(page + 1) * 25 >= filtered.length}
              onClick={() => setPage((p) => p + 1)}
              className="rounded-lg border border-hairline px-3 py-1 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {waTarget && (
        <WhatsAppTemplateModal
          memberName={waTarget.full_name}
          phoneE164={waTarget.phone_e164}
          onClose={() => setWaTarget(null)}
        />
      )}
    </div>
  );
}
