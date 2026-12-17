import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Link, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Upload,
  X,
} from "lucide-react";
import { useAuth } from "@/app/authContext";
import { useActiveRole } from "@/app/useActiveRole";
import { supabase } from "@/lib/supabase";
import { useDemoSession } from "@/app/demoSessionContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/state-views";
import { downloadCsvFile, escapeCsvCell } from "@/lib/csv";
import { formatInrFromPaise } from "@/lib/currency";
import {
  addCalendarDuration,
  computeRenewalStartDate,
  todayIsoDate,
  type DurationUnit,
} from "@/lib/dates";
import { normalizeIndianPhone } from "@/lib/phone";
import { cn } from "@/lib/utils";
import { CsvImportModal } from "./CsvImportModal";
import { FullRegistrationModal } from "./FullRegistrationModal";
import { MemberProfileModal } from "./MemberProfileModal";
import { setMemberWhatsAppConsent } from "@/features/automations/automationRepository";
import { resetDemoTenantStore } from "./demoStore";
import {
  createMembershipAgreement,
  fetchMembersList,
  saveMemberRecord,
  toggleMemberArchiveStatus,
  type MembersRepositoryContext,
} from "./membersRepository";
import type {
  MemberRecord,
  MembershipPlanRecord,
  MembershipRecord,
  VerificationStatus,
} from "./types";

const PAGE_SIZE = 25;

type StatusFilter =
  | "all"
  | "active"
  | "expired"
  | "pending_payment"
  | "unverified"
  | "archived";

export function MembersPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { isAuthenticated, activeGym } = useAuth();
  const { role } = useActiveRole();
  const isTrainer = role === "trainer";
  const navigate = useNavigate();
  const { tenant } = useDemoSession();

  const repoCtx: MembersRepositoryContext = useMemo(
    () => ({
      isLive: isAuthenticated,
      gymId: isAuthenticated ? (activeGym?.id ?? "") : tenant.id,
    }),
    [isAuthenticated, activeGym?.id, tenant.id]
  );

  const gymDisplayName = isAuthenticated
    ? (activeGym?.name ?? "Your gym")
    : tenant.brandName;
  const gymSlug = isAuthenticated ? (activeGym?.slug ?? "gym") : tenant.id;

  const [members, setMembers] = useState<MemberRecord[]>([]);
  const [pageObligations, setPageObligations] = useState<
    Record<string, { paidPaise: number; balancePaise: number; status: string }>
  >({});
  const [showRegChoice, setShowRegChoice] = useState(false);
  const [plans, setPlans] = useState<MembershipPlanRecord[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Modals
  const [formOpen, setFormOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<MemberRecord | null>(null);
  const [selectedMember, setSelectedMember] = useState<MemberRecord | null>(null);
  const [profileMember, setProfileMember] = useState<MemberRecord | null>(null);
  const [importOpen, setImportOpen] = useState(false);

  // Member form state
  const [fullName, setFullName] = useState("");
  const [phoneInput, setPhoneInput] = useState("");
  const [emailInput, setEmailInput] = useState("");
  const [joiningDate, setJoiningDate] = useState("");
  const [notesInput, setNotesInput] = useState("");
  const [verificationStatus, setVerificationStatus] =
    useState<VerificationStatus>("verified");
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Assign / Renew membership form state
  const [assignPlanId, setAssignPlanId] = useState("");
  const [customPlanName, setCustomPlanName] = useState("");
  const [customDurVal, setCustomDurVal] = useState("1");
  const [customDurUnit, setCustomDurUnit] = useState<DurationUnit>("months");
  const [agreedPriceInr, setAgreedPriceInr] = useState("");
  const [overrideReason, setOverrideReason] = useState("");
  const [startDate, setStartDate] = useState(todayIsoDate());
  const [endDate, setEndDate] = useState("");
  const [isRenewalMode, setIsRenewalMode] = useState(false);
  const [renewFromId, setRenewFromId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!repoCtx.gymId) return;
    setLoading(true);
    setErrorMsg(null);

    const res = await fetchMembersList(repoCtx, {
      search,
      statusFilter,
      page,
      pageSize: PAGE_SIZE,
    });

    setLoading(false);
    if (res.error) {
      setErrorMsg(res.error);
      return;
    }

    setMembers(res.rows);
    setPlans(res.plans);
    setTotalCount(res.totalCount);

    if (isAuthenticated && role === "owner" && supabase && res.rows.length > 0) {
      const ids = res.rows.map((m) => m.id);
      const { data: obRows } = await supabase
        .from("payment_obligations")
        .select("member_id, amount_paid_paise, balance_paise, status")
        .eq("gym_id", repoCtx.gymId)
        .in("member_id", ids);
      const map: Record<string, { paidPaise: number; balancePaise: number; status: string }> = {};
      for (const r of (obRows ?? []) as Array<{
        member_id: string;
        amount_paid_paise: number;
        balance_paise: number | null;
        status: string;
      }>) {
        const prev = map[r.member_id] ?? { paidPaise: 0, balancePaise: 0, status: r.status };
        prev.paidPaise += r.amount_paid_paise ?? 0;
        prev.balancePaise += r.balance_paise ?? 0;
        if (r.status === "partial") prev.status = "partial";
        else if (r.status === "pending" && prev.status !== "partial") prev.status = "pending";
        map[r.member_id] = prev;
      }
      setPageObligations(map);
    } else {
      setPageObligations({});
    }

    setSelectedMember((prev) => {
      if (!prev) return null;
      return res.rows.find((r) => r.id === prev.id) ?? null;
    });
  }, [repoCtx, page, search, statusFilter]);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      if (active) void loadData();
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [loadData]);

  // Open Add Member modal automatically when navigated via ?action=add
  useEffect(() => {
    if (searchParams.get("action") === "add") {
      const timer = window.setTimeout(() => {
        setEditingMember(null);
        setFullName("");
        setPhoneInput("");
        setEmailInput("");
        setJoiningDate("");
        setNotesInput("");
        setVerificationStatus("verified");
        setFormError(null);
        setFormOpen(true);
        setSearchParams({}, { replace: true });
      }, 0);
      return () => window.clearTimeout(timer);
    }
  }, [searchParams, setSearchParams]);

  // Escape closes topmost modal (formOpen above selectedMember)
  useEffect(() => {
    if (!formOpen && !selectedMember) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (formOpen) {
          setFormOpen(false);
        } else if (selectedMember) {
          setSelectedMember(null);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [formOpen, selectedMember]);

  const existingPhones = useMemo(() => {
    const set = new Set<string>();
    for (const m of members) {
      if (m.phone_e164) set.add(m.phone_e164);
    }
    return set;
  }, [members]);

  const duplicatePhoneWarning = useMemo(() => {
    const { e164 } = normalizeIndianPhone(phoneInput);
    if (!e164) return null;
    const match = members.find(
      (m) => m.phone_e164 === e164 && m.id !== editingMember?.id
    );
    return match ? `Shared with ${match.full_name} (kept separate)` : null;
  }, [phoneInput, members, editingMember]);

  const openAddForm = () => {
    setEditingMember(null);
    setFullName("");
    setPhoneInput("");
    setEmailInput("");
    setJoiningDate("");
    setNotesInput("");
    setVerificationStatus("verified");
    setFormError(null);
    setFormOpen(true);
  };

  const openEditForm = (m: MemberRecord) => {
    setEditingMember(m);
    setFullName(m.full_name);
    setPhoneInput(m.phone_e164 ?? "");
    setEmailInput(m.email ?? "");
    setJoiningDate(m.joining_date ?? "");
    setNotesInput(m.notes ?? "");
    setVerificationStatus(m.record_verification_status);
    setFormError(null);
    setFormOpen(true);
  };

  const handleSaveMember = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedName = fullName.trim();
    if (!trimmedName) {
      setFormError("Full name is required.");
      return;
    }

    const phoneRes = normalizeIndianPhone(phoneInput);
    if (phoneRes.error) {
      setFormError(phoneRes.error);
      return;
    }

    setSaving(true);
    const { error } = await saveMemberRecord(repoCtx, {
      id: editingMember?.id,
      full_name: trimmedName,
      phone_e164: phoneRes.e164,
      email: emailInput.trim() || null,
      joining_date: joiningDate || null,
      notes: notesInput.trim() || null,
      record_verification_status: verificationStatus,
    });
    setSaving(false);

    if (error) {
      setFormError(error);
      return;
    }

    setFormOpen(false);
    void loadData();
  };

  const handleToggleArchive = async (m: MemberRecord) => {
    await toggleMemberArchiveStatus(repoCtx, m);
    if (selectedMember?.id === m.id) setSelectedMember(null);
    void loadData();
  };

  const prepareMembershipForm = (
    latest: MembershipRecord | undefined,
    renew: boolean
  ) => {
    setIsRenewalMode(renew);
    setRenewFromId(renew && latest ? latest.id : null);
    const defaultPlan = plans[0];
    const chosenPlanId =
      renew && latest?.plan_id
        ? latest.plan_id
        : (defaultPlan?.id ?? "custom");
    setAssignPlanId(chosenPlanId);

    const matchedPlan = plans.find((p) => p.id === chosenPlanId);
    const start = renew
      ? computeRenewalStartDate(latest?.end_date ?? null)
      : todayIsoDate();
    setStartDate(start);

    if (matchedPlan) {
      setEndDate(
        addCalendarDuration(
          start,
          matchedPlan.duration_value,
          matchedPlan.duration_unit
        )
      );
      const defaultPaise =
        renew &&
        latest?.agreed_price_paise !== null &&
        latest?.agreed_price_paise !== undefined
          ? latest.agreed_price_paise
          : matchedPlan.default_price_paise;
      setAgreedPriceInr(String(Math.trunc(defaultPaise / 100)));
    } else {
      setCustomPlanName(latest?.plan_name_snapshot ?? "");
      setEndDate("");
      setAgreedPriceInr(
        renew && latest?.agreed_price_paise != null
          ? String(Math.trunc(latest.agreed_price_paise / 100))
          : ""
      );
    }
    setOverrideReason("");
  };

  const handlePlanChange = (nextPlanId: string) => {
    setAssignPlanId(nextPlanId);
    const plan = plans.find((p) => p.id === nextPlanId);
    if (plan) {
      setEndDate(
        addCalendarDuration(startDate, plan.duration_value, plan.duration_unit)
      );
      if (!isRenewalMode) {
        setAgreedPriceInr(String(Math.trunc(plan.default_price_paise / 100)));
      }
    }
  };

  const handleCreateMembership = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedMember) return;

    const plan = plans.find((p) => p.id === assignPlanId);
    const planName = plan ? plan.name : customPlanName.trim();
    if (!planName) return;

    const priceNum = Number(agreedPriceInr);
    const agreedPaise =
      agreedPriceInr.trim() && Number.isFinite(priceNum) && priceNum >= 0
        ? Math.round(priceNum * 100)
        : null;

    const durVal = plan ? plan.duration_value : Number(customDurVal) || 1;
    const durUnit = plan ? plan.duration_unit : customDurUnit;

    const { error } = await createMembershipAgreement(repoCtx, {
      member_id: selectedMember.id,
      plan_id: plan ? plan.id : null,
      plan_name_snapshot: planName,
      duration_value_snapshot: durVal,
      duration_unit_snapshot: durUnit,
      agreed_price_paise: agreedPaise,
      price_override_reason: overrideReason.trim() || null,
      start_date: startDate || null,
      end_date: endDate || null,
      renewed_from_membership_id: renewFromId,
      status: "pending_payment",
      verification_status: selectedMember.record_verification_status,
    });

    if (!error) {
      void loadData();
    }
  };

  const handleExportCsv = () => {
    const header =
      "full_name,phone_e164,email,verification_status,joining_date,notes";
    const lines = members.map((m) =>
      [
        escapeCsvCell(m.full_name),
        escapeCsvCell(m.phone_e164),
        escapeCsvCell(m.email),
        escapeCsvCell(m.record_verification_status),
        escapeCsvCell(m.joining_date),
        escapeCsvCell(m.notes),
      ].join(",")
    );
    downloadCsvFile(
      `${gymSlug}-members.csv`,
      `${header}\n${lines.join("\n")}\n`
    );
  };

  const handleResetDemo = () => {
    if (isAuthenticated) return;
    if (
      window.confirm(
        `Reset sample data for ${tenant.brandName} back to defaults?`
      )
    ) {
      resetDemoTenantStore(tenant.id);
      setSelectedMember(null);
      setPage(0);
      void loadData();
    }
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  return (
    <div className="space-y-5">
      {/* Header & Actions */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink">
            Members
          </h1>
          <p className="text-xs text-ink-muted">
            {gymDisplayName} · {totalCount} total
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {!isAuthenticated && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleResetDemo}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset demo
            </Button>
          )}
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setImportOpen(true)}
          >
            <Upload className="h-3.5 w-3.5" />
            Import CSV
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleExportCsv}
            disabled={members.length === 0}
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </Button>
          <Button type="button" size="sm" onClick={() => setShowRegChoice(true)}>
            <Plus className="h-3.5 w-3.5" />
            Add Member
          </Button>
        </div>
      </div>

      {/* Search & Status Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-muted" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setPage(0);
              setSearch(e.target.value);
            }}
            placeholder="Search name or phone..."
            className="w-full rounded-lg border border-hairline bg-surface pl-9 pr-3 py-2 text-sm text-ink focus:outline-none focus:ring-1 focus:ring-accent"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ["all", "All"],
              ["active", "Active"],
              ["expired", "Expired"],
              ["pending_payment", "Pending"],
              ["unverified", "To verify"],
              ["archived", "Archived"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setPage(0);
                setStatusFilter(key);
              }}
              className={cn(
                "rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer",
                statusFilter === key
                  ? "bg-accent text-accent-ink font-semibold"
                  : "bg-surface text-ink-muted hover:text-ink"
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Member List */}
      {loading ? (
        <div className="space-y-2">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      ) : errorMsg ? (
        <ErrorState
          title="Unable to load members"
          description={errorMsg}
          actionLabel="Retry"
          onAction={() => void loadData()}
        />
      ) : members.length === 0 ? (
        <EmptyState
          title="No members found"
          description="Add your first member or import a CSV spreadsheet from your register."
          actionLabel="Add Member"
          onAction={openAddForm}
        />
      ) : (
        <>
          {/* Desktop Compact Table */}
          <div className="hidden md:block overflow-x-auto rounded-xl border border-hairline bg-surface">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-hairline bg-surface-elevated/50 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                <tr>
                  <th className="px-4 py-3">Member</th>
                  <th className="px-3 py-3">Plan</th>
                  <th className="px-3 py-3">Membership</th>
                  <th className="px-3 py-3">Payment</th>
                  <th className="px-3 py-3">Expiry</th>
                  {!isTrainer && <th className="px-3 py-3 text-right">Fee</th>}
                  {!isTrainer && <th className="px-3 py-3 text-right">Paid</th>}
                  {!isTrainer && <th className="px-3 py-3 text-right">Outstanding</th>}
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {members.map((m) => {
                  const latest = (m.memberships ?? []).sort((a, b) =>
                    b.created_at.localeCompare(a.created_at)
                  )[0];
                  const expiryLabel = latest?.end_date
                    ? new Date(`${latest.end_date}T00:00:00`).toLocaleDateString("en-IN", {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                      })
                    : "—";
                  const feePaise = latest?.agreed_price_paise ?? null;
                  const msStatusLabel = latest
                    ? latest.status === "active"
                      ? "Active"
                      : latest.status === "expired"
                        ? "Expired"
                        : latest.status === "pending_payment"
                          ? "Pending Payment"
                          : "Cancelled"
                    : "No Plan";
                  return (
                    <tr
                      key={m.id}
                      onClick={() => {
                        setProfileMember(m);
                        prepareMembershipForm(latest, false);
                      }}
                      className="cursor-pointer transition-colors hover:bg-surface-elevated/50"
                    >
                      <td className="px-4 py-3">
                        <p className="font-display text-sm font-semibold text-ink">{m.full_name}</p>
                        <p className="text-[11px] text-ink-muted tabular-nums">{m.phone_e164}</p>
                      </td>
                      <td className="px-3 py-3 text-ink">
                        {latest?.plan_name_snapshot ?? "—"}
                      </td>
                      <td className="px-3 py-3">
                        <Badge
                          variant={
                            latest?.status === "active"
                              ? "success"
                              : latest?.status === "expired"
                                ? "error"
                                : "pending"
                          }
                        >
                          {msStatusLabel}
                        </Badge>
                      </td>
                      <td className="px-3 py-3">
                        {(() => {
                          if (m.record_verification_status !== "verified") {
                            return <Badge variant="warning">Needs Verification</Badge>;
                          }
                          const ob = pageObligations[m.id];
                          if (!ob) {
                            return <Badge variant="pending">—</Badge>;
                          }
                          if (ob.balancePaise === 0) {
                            return <Badge variant="success">Paid</Badge>;
                          }
                          if (ob.paidPaise > 0) {
                            return <Badge variant="warning">Partially Paid</Badge>;
                          }
                          return <Badge variant="error">Unpaid</Badge>;
                        })()}
                      </td>
                      <td className="px-3 py-3 text-ink-muted tabular-nums">{expiryLabel}</td>
                      {!isTrainer && (
                        <td className="px-3 py-3 text-right font-medium text-ink tabular-nums">
                          {feePaise === null ? "—" : formatInrFromPaise(feePaise)}
                        </td>
                      )}
                      {!isTrainer && (
                        <td className="px-3 py-3 text-right text-ink-muted tabular-nums">
                          {pageObligations[m.id]
                            ? formatInrFromPaise(pageObligations[m.id]!.paidPaise)
                            : "—"}
                        </td>
                      )}
                      {!isTrainer && (
                        <td className="px-3 py-3 text-right font-medium text-ink tabular-nums">
                          {pageObligations[m.id]
                            ? formatInrFromPaise(pageObligations[m.id]!.balancePaise)
                            : "—"}
                        </td>
                      )}
                      <td
                        className="px-4 py-3 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                              setProfileMember(m);
                              prepareMembershipForm(latest, false);
                            }}
                          >
                            View
                          </Button>
                          {!isTrainer && (role === "manager" || (pageObligations[m.id]?.balancePaise ?? 0) > 0) && (
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              onClick={() =>
                                navigate(
                                  `/payments?action=record&memberId=${m.id}${latest ? `&membershipId=${latest.id}` : ""}&returnTo=/members`
                                )
                              }
                            >
                              Collect
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Readable Cards */}
          <ul className="md:hidden divide-y divide-hairline overflow-hidden rounded-xl bg-surface">
          {members.map((m) => {
            const latest = (m.memberships ?? []).sort((a, b) =>
              b.created_at.localeCompare(a.created_at)
            )[0];
            return (
              <li key={m.id}>
                <button
                  type="button"
                  onClick={() => {
                    setProfileMember(m);
                    prepareMembershipForm(latest, false);
                  }}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-surface-elevated/60 cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-sm font-semibold text-ink">
                        {m.full_name}
                      </span>
                      {m.record_verification_status !== "verified" && (
                        <Badge variant="warning">To verify</Badge>
                      )}
                      {latest && (
                        <Badge
                          variant={
                            latest.status === "active"
                              ? "success"
                              : latest.status === "expired"
                                ? "error"
                                : "pending"
                          }
                        >
                          {latest.status.replace("_", " ")}
                        </Badge>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-ink-muted tabular-nums">
                      {m.phone_e164 ?? "No phone"}{" "}
                      {latest ? `· ${latest.plan_name_snapshot}` : ""}
                    </p>
                  </div>

                  <div className="text-right text-xs tabular-nums">
                    <p className="font-semibold text-ink">
                      {latest?.agreed_price_paise != null
                        ? formatInrFromPaise(latest.agreed_price_paise)
                        : "—"}
                    </p>
                    <p className="text-ink-muted">
                      {latest?.end_date ? `Exp ${latest.end_date}` : "No expiry"}
                    </p>
                  </div>
                </button>
              </li>
            );
          })}
          </ul>
        </>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-ink-muted">
          <span>
            Page {page + 1} of {totalPages}
          </span>
          <div className="flex gap-1.5">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={page === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={page + 1 >= totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* Add / Edit Member Modal */}
      {formOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-end justify-center bg-black/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveMember}
            className="w-full max-w-md rounded-t-2xl border border-hairline bg-surface p-5 shadow-2xl sm:rounded-xl space-y-3"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-ink">
                {editingMember ? "Edit member" : "Add member"}
              </h2>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-surface-elevated text-ink cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {formError && (
              <div className="rounded-lg bg-status-error/12 px-3 py-2 text-xs text-status-error">
                {formError}
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-ink-muted">
                Full name *
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full rounded-lg border border-hairline bg-surface-elevated px-3 py-2 text-sm text-ink"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-ink-muted">
                Phone number
              </label>
              <input
                type="tel"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="9876543210"
                className="w-full rounded-lg border border-hairline bg-surface-elevated px-3 py-2 text-sm text-ink"
              />
              {duplicatePhoneWarning && (
                <p className="mt-1 flex items-center gap-1 text-[11px] text-status-warning">
                  <AlertTriangle className="h-3 w-3" />
                  {duplicatePhoneWarning}
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-muted">
                  Email (optional)
                </label>
                <input
                  type="email"
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  className="w-full rounded-lg border border-hairline bg-surface-elevated px-3 py-2 text-sm text-ink"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-muted">
                  Joining date
                </label>
                <input
                  type="date"
                  value={joiningDate}
                  onChange={(e) => setJoiningDate(e.target.value)}
                  className="w-full rounded-lg border border-hairline bg-surface-elevated px-3 py-2 text-sm text-ink"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-ink-muted">
                Verification status
              </label>
              <select
                value={verificationStatus}
                onChange={(e) =>
                  setVerificationStatus(e.target.value as VerificationStatus)
                }
                className="w-full rounded-lg border border-hairline bg-surface-elevated px-3 py-2 text-sm text-ink"
              >
                <option value="verified">Verified</option>
                <option value="unverified">
                  Unverified (paused from reminders)
                </option>
                <option value="needs_review">Needs review</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-ink-muted">
                Notes (optional)
              </label>
              <textarea
                rows={2}
                value={notesInput}
                onChange={(e) => setNotesInput(e.target.value)}
                className="w-full rounded-lg border border-hairline bg-surface-elevated px-3 py-2 text-sm text-ink"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setFormOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Saving..." : "Save member"}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Member Detail & Membership History / Renewal Modal */}
      {selectedMember && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90dvh] w-full max-w-xl overflow-y-auto rounded-t-2xl border border-hairline bg-surface p-5 shadow-2xl sm:rounded-xl space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-hairline pb-3">
              <div>
                <h2 className="font-display text-lg font-bold text-ink">
                  {selectedMember.full_name}
                </h2>
                <p className="text-xs text-ink-muted tabular-nums">
                  {selectedMember.phone_e164 ?? "No phone"} ·{" "}
                  {selectedMember.record_verification_status}
                </p>
                <label className="mt-1.5 inline-flex items-center gap-2 text-xs text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedMember.whatsapp_opt_in}
                    onChange={async () => {
                      await setMemberWhatsAppConsent(
                        repoCtx,
                        selectedMember.id,
                        !selectedMember.whatsapp_opt_in
                      );
                      void loadData();
                    }}
                  />
                  <span>WhatsApp reminders consent</span>
                </label>
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => openEditForm(selectedMember)}
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  Edit
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleToggleArchive(selectedMember)}
                >
                  {selectedMember.is_archived ? (
                    <ArchiveRestore className="h-3.5 w-3.5" />
                  ) : (
                    <Archive className="h-3.5 w-3.5" />
                  )}
                </Button>
                <button
                  type="button"
                  onClick={() => setSelectedMember(null)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg bg-surface-elevated text-ink cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Membership History */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-ink">
                  Membership history
                </h3>
                {(selectedMember.memberships?.length ?? 0) > 0 && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      prepareMembershipForm(
                        selectedMember.memberships?.[0],
                        true
                      )
                    }
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Prepare renewal
                  </Button>
                )}
              </div>

              {(selectedMember.memberships ?? []).length === 0 ? (
                <p className="text-xs text-ink-muted">No memberships yet.</p>
              ) : (
                <ul className="space-y-1.5">
                  {(selectedMember.memberships ?? []).map((ms) => (
                    <li
                      key={ms.id}
                      className="flex items-center justify-between rounded-lg bg-surface-elevated p-3 text-xs tabular-nums"
                    >
                      <div>
                        <p className="font-medium text-ink">
                          {ms.plan_name_snapshot}
                        </p>
                        <p className="text-ink-muted">
                          {ms.start_date ?? "—"} to {ms.end_date ?? "—"}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="font-semibold text-ink">
                          {ms.agreed_price_paise != null
                            ? formatInrFromPaise(ms.agreed_price_paise)
                            : "Unknown fee"}
                        </p>
                        <p className="text-ink-muted">
                          {ms.status.replace("_", " ")}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Assign / Renew Agreement Form */}
            <form
              onSubmit={handleCreateMembership}
              className="space-y-3 rounded-xl bg-surface-elevated p-4"
            >
              <p className="text-xs font-semibold text-ink">
                {isRenewalMode
                  ? "New renewal agreement (pending payment)"
                  : "Assign plan or custom membership"}
              </p>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] text-ink-muted">
                    Plan
                  </label>
                  <select
                    value={assignPlanId}
                    onChange={(e) => handlePlanChange(e.target.value)}
                    className="w-full rounded-lg border border-hairline bg-surface px-2.5 py-2 text-xs text-ink"
                  >
                    {plans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({formatInrFromPaise(p.default_price_paise)})
                      </option>
                    ))}
                    <option value="custom">Custom membership</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] text-ink-muted">
                    Agreed price (INR)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={agreedPriceInr}
                    onChange={(e) => setAgreedPriceInr(e.target.value)}
                    placeholder="Leave blank if unknown"
                    className="w-full rounded-lg border border-hairline bg-surface px-2.5 py-2 text-xs text-ink"
                  />
                </div>
              </div>

              {assignPlanId === "custom" && (
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    required
                    placeholder="Custom name"
                    value={customPlanName}
                    onChange={(e) => setCustomPlanName(e.target.value)}
                    className="col-span-1 rounded-lg border border-hairline bg-surface px-2.5 py-2 text-xs text-ink"
                  />
                  <input
                    type="number"
                    min="1"
                    value={customDurVal}
                    onChange={(e) => setCustomDurVal(e.target.value)}
                    className="rounded-lg border border-hairline bg-surface px-2.5 py-2 text-xs text-ink"
                  />
                  <select
                    value={customDurUnit}
                    onChange={(e) =>
                      setCustomDurUnit(e.target.value as DurationUnit)
                    }
                    className="rounded-lg border border-hairline bg-surface px-2.5 py-2 text-xs text-ink"
                  >
                    <option value="days">Days</option>
                    <option value="months">Months</option>
                    <option value="years">Years</option>
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-[11px] text-ink-muted">
                    Start date
                  </label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full rounded-lg border border-hairline bg-surface px-2.5 py-2 text-xs text-ink"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-ink-muted">
                    Expiry date
                  </label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full rounded-lg border border-hairline bg-surface px-2.5 py-2 text-xs text-ink"
                  />
                </div>
              </div>

              <input
                type="text"
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder="Price or date override reason (optional)"
                className="w-full rounded-lg border border-hairline bg-surface px-2.5 py-2 text-xs text-ink"
              />

              <div className="flex items-center justify-between pt-1">
                <Link
                  to={`/payments?memberId=${selectedMember.id}`}
                  className="text-xs font-medium text-accent-text hover:underline"
                >
                  Record payment →
                </Link>
                <Button type="submit" size="sm">
                  Save agreement
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CSV Import Modal */}
      {importOpen && repoCtx.gymId && (
        <CsvImportModal
          repoCtx={repoCtx}
          existingPhones={existingPhones}
          onClose={() => setImportOpen(false)}
          onImported={() => void loadData()}
        />
      )}
      {profileMember && (
        <MemberProfileModal
          member={profileMember}
          memberships={profileMember.memberships ?? []}
          obligations={[]}
          payments={[]}
          onClose={() => setProfileMember(null)}
          onEditDetails={() => {
            const target = profileMember;
            setProfileMember(null);
            openEditForm(target);
          }}
          onCollectPayment={() => {
            setProfileMember(null);
            window.location.href = "/pending-payments";
          }}
          onRenewMembership={() => {
            const target = profileMember;
            setProfileMember(null);
            setSelectedMember(target);
          }}
          onWhatsApp={() => {
            setProfileMember(null);
            navigate("/inbox");
          }}
        />
      )}

      {showRegChoice && (
        <FullRegistrationModal
          repoCtx={repoCtx}
          plans={plans}
          onClose={() => setShowRegChoice(false)}
          onQuickAdd={openAddForm}
          onCompleted={loadData}
        />
      )}
    </div>
  );
}
