import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Archive, ArchiveRestore, Edit3, Plus, X } from "lucide-react";
import { useAuth } from "@/app/authContext";
import { useDemoSession } from "@/app/demoSessionContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/state-views";
import {
  fetchPlansList,
  savePlanRecord,
  togglePlanArchiveStatus,
  type MembersRepositoryContext,
} from "@/features/members/membersRepository";
import type { MembershipPlanRecord } from "@/features/members/types";
import { formatInrFromPaise } from "@/lib/currency";
import type { DurationUnit } from "@/lib/dates";

export function MembershipsPage() {
  const { isAuthenticated, activeGym } = useAuth();
  const { tenant } = useDemoSession();

  const repoCtx: MembersRepositoryContext = useMemo(
    () => ({
      isLive: isAuthenticated,
      gymId: isAuthenticated ? (activeGym?.id ?? "") : tenant.id,
    }),
    [isAuthenticated, activeGym?.id, tenant.id]
  );

  const [plans, setPlans] = useState<MembershipPlanRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<MembershipPlanRecord | null>(
    null
  );
  const [name, setName] = useState("");
  const [durationValue, setDurationValue] = useState("1");
  const [durationUnit, setDurationUnit] = useState<DurationUnit>("months");
  const [priceInr, setPriceInr] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadPlans = useCallback(async () => {
    if (!repoCtx.gymId) return;
    setLoading(true);
    setErrorMsg(null);

    const res = await fetchPlansList(repoCtx, showArchived);
    setLoading(false);
    if (res.error) {
      setErrorMsg(res.error);
      return;
    }
    setPlans(res.plans);
  }, [repoCtx, showArchived]);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      if (active) void loadPlans();
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [loadPlans]);

  const openAdd = () => {
    setEditingPlan(null);
    setName("");
    setDurationValue("1");
    setDurationUnit("months");
    setPriceInr("");
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (plan: MembershipPlanRecord) => {
    setEditingPlan(plan);
    setName(plan.name);
    setDurationValue(String(plan.duration_value));
    setDurationUnit(plan.duration_unit);
    setPriceInr(String(Math.trunc(plan.default_price_paise / 100)));
    setFormError(null);
    setFormOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const dur = Number(durationValue);
    const price = Number(priceInr);
    if (!name.trim() || !Number.isFinite(dur) || dur <= 0) {
      setFormError("Enter a valid plan name and positive duration.");
      return;
    }
    if (!Number.isFinite(price) || price < 0) {
      setFormError("Enter a valid non-negative price.");
      return;
    }

    setSaving(true);
    const { error } = await savePlanRecord(repoCtx, {
      id: editingPlan?.id,
      name: name.trim(),
      duration_value: Math.trunc(dur),
      duration_unit: durationUnit,
      default_price_paise: Math.round(price * 100),
    });
    setSaving(false);

    if (error) {
      setFormError(error);
      return;
    }
    setFormOpen(false);
    void loadPlans();
  };

  const handleToggleArchive = async (plan: MembershipPlanRecord) => {
    await togglePlanArchiveStatus(repoCtx, plan);
    void loadPlans();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink">
            Plans &amp; Renewals
          </h1>
          <p className="text-xs text-ink-muted">
            Editing a plan does not change existing member agreements.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setShowArchived((s) => !s)}
          >
            {showArchived ? "Hide archived" : "Show archived"}
          </Button>
          <Button type="button" size="sm" onClick={openAdd}>
            <Plus className="h-3.5 w-3.5" />
            Add Plan
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="space-y-2">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : errorMsg ? (
        <ErrorState
          title="Unable to load plans"
          description={errorMsg}
          actionLabel="Retry"
          onAction={() => void loadPlans()}
        />
      ) : plans.length === 0 ? (
        <EmptyState
          title="No membership plans yet"
          description="Create your monthly, quarterly, half-yearly, or annual plans."
          actionLabel="Add Plan"
          onAction={openAdd}
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {plans.map((p) => (
            <div
              key={p.id}
              className="flex flex-col justify-between rounded-xl bg-surface p-4"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-base font-semibold text-ink">
                    {p.name}
                  </h2>
                  {p.is_archived && <Badge variant="neutral">Archived</Badge>}
                </div>
                <p className="mt-1 text-xs text-ink-muted">
                  {p.duration_value} {p.duration_unit}
                </p>
                <p className="mt-3 font-display text-2xl font-bold text-ink tabular-nums">
                  {formatInrFromPaise(p.default_price_paise)}
                </p>
              </div>

              <div className="mt-4 flex gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => openEdit(p)}
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  Edit
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleToggleArchive(p)}
                >
                  {p.is_archived ? (
                    <ArchiveRestore className="h-3.5 w-3.5" />
                  ) : (
                    <Archive className="h-3.5 w-3.5" />
                  )}
                  {p.is_archived ? "Restore" : "Archive"}
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {formOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSave}
            className="w-full max-w-md rounded-t-2xl border border-hairline bg-surface p-5 shadow-2xl sm:rounded-xl space-y-3"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-ink">
                {editingPlan ? "Edit plan" : "Add plan"}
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
                Plan name *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Quarterly Strength"
                className="w-full rounded-lg border border-hairline bg-surface-elevated px-3 py-2 text-sm text-ink"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-muted">
                  Duration
                </label>
                <input
                  type="number"
                  min="1"
                  required
                  value={durationValue}
                  onChange={(e) => setDurationValue(e.target.value)}
                  className="w-full rounded-lg border border-hairline bg-surface-elevated px-3 py-2 text-sm text-ink"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-muted">
                  Unit
                </label>
                <select
                  value={durationUnit}
                  onChange={(e) =>
                    setDurationUnit(e.target.value as DurationUnit)
                  }
                  className="w-full rounded-lg border border-hairline bg-surface-elevated px-3 py-2 text-sm text-ink"
                >
                  <option value="days">Days</option>
                  <option value="months">Months</option>
                  <option value="years">Years</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-ink-muted">
                Standard price (INR) *
              </label>
              <input
                type="number"
                min="0"
                required
                value={priceInr}
                onChange={(e) => setPriceInr(e.target.value)}
                placeholder="6500"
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
                {saving ? "Saving..." : "Save plan"}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
