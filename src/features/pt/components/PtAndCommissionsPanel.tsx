import { useEffect, useState } from "react";
import { Award, Dumbbell, IndianRupee, Plus } from "lucide-react";
import {
  createPtPackage,
  fetchPtCommissions,
  fetchPtPackages,
  fetchTrainerCommissionPayouts,
  fetchTrainerCommissionRates,
  recordCommissionPayout,
  upsertTrainerCommissionRate,
  type PtCommission,
  type PtPackage,
  type TrainerCommissionPayout,
  type TrainerCommissionRate,
} from "@/repositories/ptRepository";
const formatINR = (paise: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(paise / 100);

interface TrainerOption {
  id: string;
  display_name: string | null;
  invited_email: string | null;
}

interface PtAndCommissionsPanelProps {
  gymId: string;
  isLive: boolean;
  isOwner: boolean;
  trainers: TrainerOption[];
}

export function PtAndCommissionsPanel({
  gymId,
  isLive,
  isOwner,
  trainers,
}: PtAndCommissionsPanelProps) {
  const [packages, setPackages] = useState<PtPackage[]>([]);
  const [rates, setRates] = useState<TrainerCommissionRate[]>([]);
  const [commissions, setCommissions] = useState<PtCommission[]>([]);
  const [payouts, setPayouts] = useState<TrainerCommissionPayout[]>([]);
  const [showNewPkg, setShowNewPkg] = useState(false);
  const [pkgName, setPkgName] = useState("");
  const [pkgType, setPkgType] = useState<"duration" | "session">("session");
  const [pkgSessions, setPkgSessions] = useState("12");
  const [pkgDuration, setPkgDuration] = useState("30");
  const [pkgFee, setPkgFee] = useState("6000");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Payout form
  const [payoutTrainerId, setPayoutTrainerId] = useState("");
  const [payoutAmount, setPayoutAmount] = useState("");
  const [payoutMethod, setPayoutMethod] = useState<"cash" | "direct_upi">("cash");
  const [payoutRef, setPayoutRef] = useState("");

  useEffect(() => {
    if (!isLive || !gymId) return;
    let active = true;
    void (async () => {
      try {
        const [pkgs, rts, comms, pays] = await Promise.all([
          fetchPtPackages(gymId),
          isOwner ? fetchTrainerCommissionRates(gymId) : Promise.resolve([]),
          isOwner ? fetchPtCommissions(gymId) : Promise.resolve([]),
          isOwner ? fetchTrainerCommissionPayouts(gymId) : Promise.resolve([]),
        ]);
        if (!active) return;
        setPackages(pkgs);
        setRates(rts);
        setCommissions(comms);
        setPayouts(pays);
      } catch {
        // Handled gracefully
      }
    })();
    return () => {
      active = false;
    };
  }, [gymId, isLive, isOwner]);

  const handleCreatePackage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pkgName.trim()) return;
    setSaving(true);
    setFeedback(null);
    try {
      const feePaise = Math.round(Number(pkgFee || 0) * 100);
      const created = await createPtPackage(gymId, {
        name: pkgName.trim(),
        package_type: pkgType,
        duration_days: pkgType === "duration" ? Number(pkgDuration || 30) : null,
        session_count: pkgType === "session" ? Number(pkgSessions || 12) : null,
        validity_days: pkgType === "session" ? Number(pkgDuration || 60) : null,
        fee_paise: feePaise,
        description: null,
      });
      setPackages((prev) => [...prev, created]);
      setPkgName("");
      setShowNewPkg(false);
      setFeedback("PT package created.");
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Failed to create package");
    } finally {
      setSaving(false);
    }
  };

  const handleRateChange = async (trainerId: string, pct: number) => {
    if (Number.isNaN(pct) || pct < 0 || pct > 100) return;
    try {
      await upsertTrainerCommissionRate(gymId, trainerId, pct);
      setRates((prev) => {
        const exists = prev.some((r) => r.trainer_user_id === trainerId);
        if (exists) {
          return prev.map((r) =>
            r.trainer_user_id === trainerId ? { ...r, default_rate_pct: pct } : r,
          );
        }
        return [
          ...prev,
          { id: trainerId, gym_id: gymId, trainer_user_id: trainerId, default_rate_pct: pct },
        ];
      });
      setFeedback("Trainer commission rate updated.");
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Failed to update rate");
    }
  };

  const handleRecordPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payoutTrainerId || !payoutAmount) return;
    setSaving(true);
    setFeedback(null);
    try {
      const amountPaise = Math.round(Number(payoutAmount) * 100);
      const created = await recordCommissionPayout({
        gymId,
        trainerUserId: payoutTrainerId,
        amountPaise,
        paymentMethod: payoutMethod,
        payoutDate: new Date().toISOString().slice(0, 10),
        reference: payoutRef.trim() || undefined,
        idempotencyKey: `payout-${payoutTrainerId}-${Date.now()}`,
      });
      setPayouts((prev) => [created, ...prev]);
      setPayoutAmount("");
      setPayoutRef("");
      setFeedback("Commission payout recorded.");
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Failed to record payout");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {feedback && (
        <div className="rounded-xl border border-[#C6FF38]/40 bg-[#C6FF38]/10 px-4 py-2 text-xs text-[#F4F6F1]">
          {feedback}
        </div>
      )}

      {/* PT Packages */}
      <div className="rounded-2xl border border-[#232A24] bg-[#171C18] p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Dumbbell className="h-4 w-4 text-[#C6FF38]" />
            <h2 className="text-base font-semibold text-[#F4F6F1]">
              Personal Training Packages
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setShowNewPkg((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#C6FF38] px-3 py-1.5 text-xs font-semibold text-[#090B0A]"
          >
            <Plus className="h-3.5 w-3.5" />
            New PT Package
          </button>
        </div>

        {showNewPkg && (
          <form onSubmit={handleCreatePackage} className="grid grid-cols-1 gap-3 rounded-xl border border-[#2A332B] bg-[#0F1310] p-4 sm:grid-cols-5">
            <input
              type="text"
              required
              placeholder="Package name (e.g. 12 Sessions PT)"
              value={pkgName}
              onChange={(e) => setPkgName(e.target.value)}
              className="rounded-lg border border-[#2A332B] bg-[#171C18] px-3 py-2 text-xs text-[#F4F6F1] sm:col-span-2"
            />
            <select
              value={pkgType}
              onChange={(e) => setPkgType(e.target.value as "duration" | "session")}
              className="rounded-lg border border-[#2A332B] bg-[#171C18] px-3 py-2 text-xs text-[#F4F6F1]"
            >
              <option value="session">Session-based</option>
              <option value="duration">Duration-based</option>
            </select>
            {pkgType === "session" ? (
              <input
                type="number"
                min={1}
                placeholder="Sessions"
                value={pkgSessions}
                onChange={(e) => setPkgSessions(e.target.value)}
                className="rounded-lg border border-[#2A332B] bg-[#171C18] px-3 py-2 text-xs text-[#F4F6F1]"
              />
            ) : (
              <input
                type="number"
                min={1}
                placeholder="Days"
                value={pkgDuration}
                onChange={(e) => setPkgDuration(e.target.value)}
                className="rounded-lg border border-[#2A332B] bg-[#171C18] px-3 py-2 text-xs text-[#F4F6F1]"
              />
            )}
            <div className="flex gap-2">
              <input
                type="number"
                min={0}
                placeholder="Fee (INR)"
                value={pkgFee}
                onChange={(e) => setPkgFee(e.target.value)}
                className="w-full rounded-lg border border-[#2A332B] bg-[#171C18] px-3 py-2 text-xs text-[#F4F6F1]"
              />
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-[#C6FF38] px-3 py-2 text-xs font-semibold text-[#090B0A]"
              >
                Save
              </button>
            </div>
          </form>
        )}

        {packages.length === 0 ? (
          <p className="text-xs text-[#818B82]">No PT packages configured yet.</p>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {packages.map((pkg) => (
              <div
                key={pkg.id}
                className="rounded-xl border border-[#2A332B] bg-[#0F1310] p-3.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-[#F4F6F1]">{pkg.name}</p>
                    <p className="text-xs text-[#818B82]">
                      {pkg.package_type === "session"
                        ? `${pkg.session_count ?? 0} sessions`
                        : `${pkg.duration_days ?? 30} days`}
                      {pkg.validity_days ? ` · ${pkg.validity_days}d validity` : ""}
                    </p>
                  </div>
                  <span className="text-sm font-bold text-[#C6FF38]">
                    {formatINR(pkg.fee_paise)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Owner-only Trainer Commissions & Settlement */}
      {isOwner && (
        <div className="rounded-2xl border border-[#232A24] bg-[#171C18] p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Award className="h-4 w-4 text-[#C6FF38]" />
            <h2 className="text-base font-semibold text-[#F4F6F1]">
              Trainer Commissions & Settlements
            </h2>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#232A24] text-[#818B82]">
                <tr>
                  <th className="py-2 pr-4">Trainer</th>
                  <th className="py-2 pr-4">Default Rate (%)</th>
                  <th className="py-2 pr-4">Earned</th>
                  <th className="py-2 pr-4">Paid</th>
                  <th className="py-2">Payable</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#232A24]">
                {trainers.map((t) => {
                  const rate =
                    rates.find((r) => r.trainer_user_id === t.id)?.default_rate_pct ?? 0;
                  const earned = commissions
                    .filter((c) => c.trainer_user_id === t.id)
                    .reduce((acc, c) => acc + c.commission_amount_paise, 0);
                  const paid = payouts
                    .filter((p) => p.trainer_user_id === t.id && p.status === "paid")
                    .reduce((acc, p) => acc + p.amount_paise, 0);
                  const payable = earned - paid;
                  return (
                    <tr key={t.id} className="text-[#F4F6F1]">
                      <td className="py-2.5 pr-4 font-medium">
                        {t.display_name || t.invited_email || "Trainer"}
                      </td>
                      <td className="py-2.5 pr-4">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step={0.5}
                          defaultValue={rate}
                          onBlur={(e) => handleRateChange(t.id, Number(e.target.value))}
                          className="w-20 rounded border border-[#2A332B] bg-[#0F1310] px-2 py-1 text-xs text-[#F4F6F1]"
                        />
                      </td>
                      <td className="py-2.5 pr-4">{formatINR(earned)}</td>
                      <td className="py-2.5 pr-4">{formatINR(paid)}</td>
                      <td className="py-2.5 font-semibold text-[#C6FF38]">
                        {formatINR(payable)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <form onSubmit={handleRecordPayout} className="grid grid-cols-1 gap-3 rounded-xl border border-[#2A332B] bg-[#0F1310] p-4 sm:grid-cols-5">
            <select
              required
              value={payoutTrainerId}
              onChange={(e) => setPayoutTrainerId(e.target.value)}
              className="rounded-lg border border-[#2A332B] bg-[#171C18] px-3 py-2 text-xs text-[#F4F6F1]"
            >
              <option value="">Select trainer...</option>
              {trainers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.display_name || t.invited_email}
                </option>
              ))}
            </select>
            <input
              type="number"
              required
              min={1}
              placeholder="Amount (INR)"
              value={payoutAmount}
              onChange={(e) => setPayoutAmount(e.target.value)}
              className="rounded-lg border border-[#2A332B] bg-[#171C18] px-3 py-2 text-xs text-[#F4F6F1]"
            />
            <select
              value={payoutMethod}
              onChange={(e) => setPayoutMethod(e.target.value as "cash" | "direct_upi")}
              className="rounded-lg border border-[#2A332B] bg-[#171C18] px-3 py-2 text-xs text-[#F4F6F1]"
            >
              <option value="cash">Cash</option>
              <option value="direct_upi">Direct UPI</option>
            </select>
            <input
              type="text"
              placeholder="Reference (optional)"
              value={payoutRef}
              onChange={(e) => setPayoutRef(e.target.value)}
              className="rounded-lg border border-[#2A332B] bg-[#171C18] px-3 py-2 text-xs text-[#F4F6F1]"
            />
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#C6FF38] px-3 py-2 text-xs font-semibold text-[#090B0A]"
            >
              <IndianRupee className="h-3.5 w-3.5" />
              Settle Commission
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
