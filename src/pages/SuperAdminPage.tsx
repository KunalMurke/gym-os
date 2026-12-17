import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useSupportMode } from "@/app/SupportModeContext";
import { SupportCentrePanel } from "@/components/support/SupportCentrePanel";
import type { SupportAccessGrant } from "@/lib/supportAccess";
import {
  Building2,
  ShieldCheck,
  Activity,
  Plus,
  Ban,
  CheckCircle2,
  KeyRound,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useActiveRole } from "@/app/useActiveRole";
import { useAuth } from "@/app/authContext";
import { SuperAdminSettingsPanel } from "@/features/superadmin/SuperAdminSettingsPanel";

interface GymOwnerInfo {
  display_name: string | null;
  invited_email: string | null;
  invitation_status: string;
  is_active: boolean;
}

interface PlatformGym {
  id: string;
  name: string;
  slug: string;
  location_label: string | null;
  status: "active" | "suspended";
  suspended_reason: string | null;
  created_at: string;
  owner?: GymOwnerInfo | null;
}

interface SupportGrant {
  id: string;
  gym_id: string;
  reason: string;
  status: string;
  expires_at: string | null;
  created_at: string;
}

export function SuperAdminPage({ initialTab = "overview" }: { initialTab?: "overview" | "support" | "settings" } = {}) {
  const { isLive } = useActiveRole();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { enterSupportMode } = useSupportMode();
  const [tab, setTab] = useState<"overview" | "gyms" | "support" | "activity" | "settings">(
    initialTab
  );
  const [gymStatusFilter, setGymStatusFilter] = useState<"all" | "active" | "suspended">("all");
  const [gyms, setGyms] = useState<PlatformGym[]>([]);
  const [grants, setGrants] = useState<SupportGrant[]>([]);
  const [showAddGym, setShowAddGym] = useState(false);
  const [newGymName, setNewGymName] = useState("");
  const [newGymSlug, setNewGymSlug] = useState("");
  const [newGymLocation, setNewGymLocation] = useState("");
  const [newOwnerEmail, setNewOwnerEmail] = useState("");
  const [newOwnerName, setNewOwnerName] = useState("");
  const [supportReason, setSupportReason] = useState("");
  const [selectedGymForSupport, setSelectedGymForSupport] = useState<string | null>(null);
  const [inviteTargetGym, setInviteTargetGym] = useState<PlatformGym | null>(null);
  const [retryOwnerEmail, setRetryOwnerEmail] = useState("");
  const [retryOwnerName, setRetryOwnerName] = useState("");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    const client = supabase;
    if (!isLive || !client) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      const [{ data: listRes }, { data: grantRows }] = await Promise.all([
        client.functions.invoke("admin-provision", {
          body: { action: "list_gyms_with_owners" },
        }),
        client
          .from("support_access_grants")
          .select("id, gym_id, reason, status, expires_at, created_at")
          .order("created_at", { ascending: false })
          .limit(20),
      ]);
      if (!active) return;
      if (listRes?.gyms) setGyms(listRes.gyms as PlatformGym[]);
      if (grantRows) setGrants(grantRows as SupportGrant[]);
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [isLive]);

  const handleDeleteGym = async (gym: PlatformGym) => {
    if (
      !window.confirm(
        `Download a full backup and permanently delete "${gym.name}" (including all its members and payments)?`
      )
    ) {
      return;
    }
    if (isLive && supabase) {
      const { data, error } = await supabase.rpc("admin_delete_gym", {
        p_gym_id: gym.id,
      });
      if (error) {
        const msg = `Cannot delete ${gym.name}: ${error.message}`;
        setStatusMessage(msg);
        window.alert(msg);
        return;
      }
      if (data) {
        const blob = new Blob([JSON.stringify(data, null, 2)], {
          type: "application/json;charset=utf-8;",
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${gym.slug}-backup-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        URL.revokeObjectURL(url);
      }
    }
    setGyms((prev) => prev.filter((g) => g.id !== gym.id));
    setStatusMessage(`${gym.name} backed up and deleted.`);
  };

  const handleToggleSuspend = async (gym: PlatformGym) => {
    const nextStatus = gym.status === "active" ? "suspended" : "active";
    const reason =
      nextStatus === "suspended" ? "Suspended by Platform Super Admin" : null;

    if (isLive && supabase) {
      const { error } = await supabase
        .from("gyms")
        .update({
          status: nextStatus,
          suspended_at: nextStatus === "suspended" ? new Date().toISOString() : null,
          suspended_reason: reason,
        })
        .eq("id", gym.id);
      if (error) {
        setStatusMessage(`Failed to update gym: ${error.message}`);
        return;
      }
    }

    setGyms((prev) =>
      prev.map((g) =>
        g.id === gym.id ? { ...g, status: nextStatus, suspended_reason: reason } : g
      )
    );
    setStatusMessage(
      `${gym.name} is now ${nextStatus === "active" ? "active" : "suspended"}.`
    );
  };

  const handleCreateGym = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGymName.trim() || !newGymSlug.trim()) return;
    const slugClean = newGymSlug
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, "-");

    if (isLive && supabase) {
      if (newOwnerEmail.trim()) {
        const { data, error } = await supabase.functions.invoke("admin-provision", {
          body: {
            action: "create_gym_and_invite_owner",
            gymName: newGymName.trim(),
            gymSlug: slugClean,
            locationLabel: newGymLocation.trim() || null,
            ownerEmail: newOwnerEmail.trim(),
            ownerName: newOwnerName.trim() || null,
            redirectTo: window.location.origin,
          },
        });
        if (error || data?.error) {
          let detail = data?.error ?? error?.message ?? "Unknown error";
          if (error && typeof (error as { context?: { json?: () => Promise<{ error?: string }> } }).context?.json === "function") {
            try {
              const body = await (error as { context: { json: () => Promise<{ error?: string }> } }).context.json();
              if (body?.error) detail = body.error;
            } catch {
              // fallback to generic message
            }
          }
          setStatusMessage(`Error creating gym: ${detail}`);
          return;
        }
        if (data?.gym) setGyms((prev) => [data.gym as PlatformGym, ...prev]);
        setStatusMessage(
          data?.warning
            ? String(data.warning)
            : `Gym created and owner invitation sent to ${newOwnerEmail.trim()}.`
        );
      } else {
        const { data, error } = await supabase
          .from("gyms")
          .insert({
            name: newGymName.trim(),
            slug: slugClean,
            location_label: newGymLocation.trim() || null,
            status: "active",
          })
          .select("id, name, slug, location_label, status, suspended_reason, created_at")
          .single();
        if (error) {
          setStatusMessage(`Error creating gym: ${error.message}`);
          return;
        }
        if (data) setGyms((prev) => [data as PlatformGym, ...prev]);
        setStatusMessage("New gym tenant created.");
      }
    } else {
      setGyms((prev) => [
        {
          id: `demo-gym-${Date.now()}`,
          name: newGymName.trim(),
          slug: slugClean,
          location_label: newGymLocation.trim() || null,
          status: "active",
          suspended_reason: null,
          created_at: new Date().toISOString(),
        },
        ...prev,
      ]);
      setStatusMessage(
        newOwnerEmail.trim()
          ? `Demo gym created with fictional owner ${newOwnerEmail.trim()}.`
          : "New demo gym created."
      );
    }

    setNewGymName("");
    setNewGymSlug("");
    setNewGymLocation("");
    setNewOwnerEmail("");
    setNewOwnerName("");
    setShowAddGym(false);
  };

  const handleRequestSupport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGymForSupport || !supportReason.trim()) return;

    if (isLive && supabase) {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) return;
      const { data, error } = await supabase
        .from("support_access_grants")
        .insert({
          gym_id: selectedGymForSupport,
          requested_by: userData.user.id,
          reason: supportReason.trim(),
          status: "pending",
        })
        .select("id, gym_id, reason, status, expires_at, created_at")
        .single();
      if (error) {
        setStatusMessage(`Support request failed: ${error.message}`);
        return;
      }
      if (data) setGrants((prev) => [data as SupportGrant, ...prev]);
    } else {
      setGrants((prev) => [
        {
          id: `grant-${Date.now()}`,
          gym_id: selectedGymForSupport,
          reason: supportReason.trim(),
          status: "pending",
          expires_at: null,
          created_at: new Date().toISOString(),
        },
        ...prev,
      ]);
    }

    setSupportReason("");
    setSelectedGymForSupport(null);
    setStatusMessage("Read-only support access request sent to gym owner.");
  };

  const handleResendOwnerInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteTargetGym || !retryOwnerEmail.trim()) return;

    if (isLive && supabase) {
      const { data, error } = await supabase.functions.invoke("admin-provision", {
        body: {
          action: "resend_owner_invite",
          gymId: inviteTargetGym.id,
          ownerEmail: retryOwnerEmail.trim(),
          ownerName: retryOwnerName.trim() || null,
          redirectTo: window.location.origin,
        },
      });
      if (error || data?.error) {
        let detail = data?.error ?? error?.message ?? "Unknown error";
        if (
          error &&
          typeof (error as { context?: { json?: () => Promise<{ error?: string }> } }).context?.json ===
            "function"
        ) {
          try {
            const body = await (
              error as { context: { json: () => Promise<{ error?: string }> } }
            ).context.json();
            if (body?.error) detail = body.error;
          } catch {
            // fallback
          }
        }
        setStatusMessage(`Invite failed: ${detail}`);
        return;
      }
      const okMsg = `Owner invite sent to ${retryOwnerEmail.trim()} for ${inviteTargetGym.name}.`;
      setStatusMessage(okMsg);
      window.alert(okMsg);
      if (data?.owner) {
        setGyms((prev) =>
          prev.map((g) =>
            g.id === inviteTargetGym.id ? { ...g, owner: data.owner as GymOwnerInfo } : g
          )
        );
      }
    }

    setStatusMessage(`Owner invitation sent to ${retryOwnerEmail.trim()} for ${inviteTargetGym.name}.`);
    setInviteTargetGym(null);
    setRetryOwnerEmail("");
    setRetryOwnerName("");
  };

  const activeCount = gyms.filter((g) => g.status === "active").length;
  const suspendedCount = gyms.filter((g) => g.status === "suspended").length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent-text">
            Platform Super Admin
          </p>
          <h1 className="text-2xl font-bold text-ink">
            Multi-Tenant Control Plane
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["overview", "Overview", Building2],
              ["gyms", "Gyms", ShieldCheck],
              ["activity", "Activity", Activity],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition ${
                tab === id
                  ? "bg-accent text-accent-ink"
                  : "border border-hairline bg-surface text-ink-muted hover:text-ink"
              }`}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {statusMessage && (
        <div className="rounded-xl border border-hairline bg-surface px-4 py-3 text-sm font-medium text-ink shadow-sm">
          {statusMessage}
        </div>
      )}

      {tab === "overview" && (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <button
              type="button"
              onClick={() => setGymStatusFilter("all")}
              className={`rounded-2xl border bg-surface p-5 text-left transition ${
                gymStatusFilter === "all" ? "border-volt" : "border-hairline hover:border-volt/50"
              }`}
            >
              <p className="text-xs uppercase tracking-wider text-ink-muted">
                Total Gyms
              </p>
              <p className="mt-2 text-3xl font-bold text-ink">{gyms.length}</p>
            </button>
            <button
              type="button"
              onClick={() => setGymStatusFilter("active")}
              className={`rounded-2xl border bg-surface p-5 text-left transition ${
                gymStatusFilter === "active" ? "border-volt" : "border-hairline hover:border-volt/50"
              }`}
            >
              <p className="text-xs uppercase tracking-wider text-ink-muted">
                Active Tenants
              </p>
              <p className="mt-2 text-3xl font-bold text-accent-text">{activeCount}</p>
            </button>
            <button
              type="button"
              onClick={() => setGymStatusFilter("suspended")}
              className={`rounded-2xl border bg-surface p-5 text-left transition ${
                gymStatusFilter === "suspended" ? "border-volt" : "border-hairline hover:border-volt/50"
              }`}
            >
              <p className="text-xs uppercase tracking-wider text-ink-muted">
                Suspended
              </p>
              <p className="mt-2 text-3xl font-bold text-amber-400">
                {suspendedCount}
              </p>
            </button>
          </div>

          <div className="space-y-2">
            {gyms
              .filter((g) => gymStatusFilter === "all" || g.status === gymStatusFilter)
              .map((gym) => (
                <div
                  key={gym.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hairline bg-surface px-4 py-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-ink text-sm">{gym.name}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          gym.status === "active"
                            ? "bg-[#C6FF38]/15 text-accent-text"
                            : "bg-amber-500/15 text-amber-400"
                        }`}
                      >
                        {gym.status}
                      </span>
                    </div>
                    <p className="text-xs text-ink-muted">
                      {gym.slug} {gym.location_label ? `• ${gym.location_label}` : ""}
                    </p>
                  </div>
                  <span className="text-xs text-ink-muted">
                    {gym.owner ? (gym.owner.display_name || "Owner Assigned") : "Owner Pending"}
                  </span>
                </div>
              ))}
          </div>
        </div>
      )}

      {tab === "gyms" && (
        <div className="space-y-4">
          <div className="flex justify-end gap-2">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-hairline px-4 py-2 text-sm font-medium text-ink hover:bg-white/5">
              Restore Backup
              <input
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  try {
                    const parsed = JSON.parse(await file.text()) as Record<string, unknown>;
                    if (isLive && supabase) {
                      const { data, error } = await supabase.rpc("admin_restore_gym", {
                        p_backup: parsed,
                      });
                      if (error) {
                        window.alert(`Restore failed: ${error.message}`);
                        return;
                      }
                      if (data) {
                        setGyms((prev) => [data as PlatformGym, ...prev.filter((g) => g.id !== (data as PlatformGym).id)]);
                        const okMsg = `Restored ${(data as PlatformGym).name} from backup.`;
                        setStatusMessage(okMsg);
                        window.alert(okMsg);
                      }
                    }
                  } catch (err) {
                    window.alert(err instanceof Error ? err.message : "Invalid backup JSON file.");
                  }
                }}
              />
            </label>
            <button
              type="button"
              onClick={() => setShowAddGym((v) => !v)}
              className="inline-flex items-center gap-2 rounded-xl bg-[#C6FF38] px-4 py-2 text-sm font-semibold text-[#090B0A]"
            >
              <Plus className="h-4 w-4" />
              Add Gym
            </button>
          </div>

          {showAddGym && (
            <form
              onSubmit={handleCreateGym}
              className="grid gap-3 rounded-2xl border border-hairline bg-surface p-5 sm:grid-cols-2 lg:grid-cols-3"
            >
              <input
                type="text"
                required
                placeholder="Gym Name"
                value={newGymName}
                onChange={(e) => setNewGymName(e.target.value)}
                className="rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink"
              />
              <input
                type="text"
                required
                placeholder="slug-identifier"
                value={newGymSlug}
                onChange={(e) => setNewGymSlug(e.target.value)}
                className="rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink"
              />
              <input
                type="text"
                placeholder="City / Location"
                value={newGymLocation}
                onChange={(e) => setNewGymLocation(e.target.value)}
                className="rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink"
              />
              <input
                type="text"
                placeholder="Owner Name (optional)"
                value={newOwnerName}
                onChange={(e) => setNewOwnerName(e.target.value)}
                className="rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink"
              />
              <input
                type="email"
                placeholder="Owner Email (for invite)"
                value={newOwnerEmail}
                onChange={(e) => setNewOwnerEmail(e.target.value)}
                className="rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink"
              />
              <button
                type="submit"
                className="rounded-xl bg-[#C6FF38] px-4 py-2 text-sm font-semibold text-[#090B0A]"
              >
                Create Gym &amp; Invite Owner
              </button>
            </form>
          )}

          <div className="space-y-3">
            {gyms
              .filter((g) => gymStatusFilter === "all" || g.status === gymStatusFilter)
              .map((gym) => (
              <div
                key={gym.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-hairline bg-surface p-4"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold text-ink">{gym.name}</h3>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        gym.status === "active"
                          ? "bg-[#C6FF38]/15 text-accent-text"
                          : "bg-amber-500/15 text-amber-400"
                      }`}
                    >
                      Gym: {gym.status}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        gym.owner
                          ? "bg-emerald-500/15 text-emerald-300"
                          : "bg-amber-500/15 text-amber-300"
                      }`}
                    >
                      {gym.owner ? "Owner Assigned" : "Owner Pending"}
                    </span>
                  </div>
                  <p className="text-xs text-ink-muted">
                    {gym.slug} {gym.location_label ? `• ${gym.location_label}` : ""}
                  </p>
                  <p className="mt-1 text-xs text-ink-muted">
                    {gym.owner
                      ? `Owner: ${gym.owner.display_name ?? "Owner"} (${gym.owner.invited_email ?? "no email"})`
                      : "Owner: Not assigned yet — send or retry invitation"}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const email = gym.owner?.invited_email?.trim();
                      if (!email) {
                        setInviteTargetGym(gym);
                        setRetryOwnerEmail("");
                        setRetryOwnerName(gym.owner?.display_name ?? "");
                        return;
                      }
                      if (isLive && supabase) {
                        const { data, error } = await supabase.functions.invoke("admin-provision", {
                          body: {
                            action: "resend_owner_invite",
                            gymId: gym.id,
                            ownerEmail: email,
                            ownerName: gym.owner?.display_name ?? null,
                            redirectTo: window.location.origin,
                          },
                        });
                        if (error || data?.error) {
                          const msg = `Invite failed for ${gym.name}: ${data?.error ?? error?.message ?? "Unknown error"}`;
                          setStatusMessage(msg);
                          window.alert(msg);
                          return;
                        }
                      }
                      const okMsg = `Resend invite sent to ${email} for ${gym.name}.`;
                      setStatusMessage(okMsg);
                      window.alert(okMsg);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#C6FF38]/30 px-3 py-1.5 text-xs font-medium text-accent-text hover:bg-[#C6FF38]/10"
                  >
                    {gym.owner ? "Resend Owner Invite" : "Invite Owner"}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const reason = window.prompt(`Enter reason for read-only support access to ${gym.name}:`);
                      if (!reason || !reason.trim()) return;
                      if (isLive && supabase) {
                        const { error } = await supabase.from("support_access_grants").insert({
                          gym_id: gym.id,
                          requested_by: user?.id,
                          reason: reason.trim(),
                          status: "pending",
                        });
                        if (error) {
                          window.alert(`Support request failed: ${error.message}`);
                          return;
                        }
                      }
                      const okMsg = `Read-only support access requested for ${gym.name}.`;
                      setStatusMessage(okMsg);
                      window.alert(okMsg);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-hairline px-3 py-1.5 text-xs font-medium text-ink hover:bg-white/5"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    Request Support Access
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleSuspend(gym)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium ${
                      gym.status === "active"
                        ? "border border-amber-500/30 text-amber-400 hover:bg-amber-500/10"
                        : "border border-[#C6FF38]/30 text-accent-text hover:bg-[#C6FF38]/10"
                    }`}
                  >
                    {gym.status === "active" ? (
                      <>
                        <Ban className="h-3.5 w-3.5" />
                        Suspend
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Restore
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteGym(gym)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/30 px-3 py-1.5 text-xs font-medium text-red-400 hover:bg-red-500/10"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>

          {inviteTargetGym && (
            <form
              onSubmit={handleResendOwnerInvite}
              className="rounded-2xl border border-[#C6FF38]/30 bg-surface p-5 space-y-3"
            >
              <h3 className="text-sm font-semibold text-ink">
                {inviteTargetGym.owner ? "Resend Owner Invitation" : "Invite Owner"} —{" "}
                <span className="text-accent-text">{inviteTargetGym.name}</span>
              </h3>
              <div className="grid gap-2 sm:grid-cols-3">
                <input
                  type="text"
                  placeholder="Owner Name"
                  value={retryOwnerName}
                  onChange={(e) => setRetryOwnerName(e.target.value)}
                  className="rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink"
                />
                <input
                  type="email"
                  required
                  placeholder="owner@gym.in"
                  value={retryOwnerEmail}
                  onChange={(e) => setRetryOwnerEmail(e.target.value)}
                  className="rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink"
                />
                <div className="flex gap-2">
                  <button
                    type="submit"
                    className="rounded-xl bg-[#C6FF38] px-4 py-2 text-sm font-semibold text-[#090B0A]"
                  >
                    Send Invite
                  </button>
                  <button
                    type="button"
                    onClick={() => setInviteTargetGym(null)}
                    className="rounded-xl border border-hairline px-4 py-2 text-sm text-ink-muted"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </form>
          )}

          {selectedGymForSupport && (
            <form
              onSubmit={handleRequestSupport}
              className="rounded-2xl border border-[#C6FF38]/30 bg-surface p-5 space-y-3"
            >
              <h3 className="text-sm font-semibold text-ink">
                Request Temporary Read-Only Support Access for{" "}
                <span className="text-accent-text">
                  {gyms.find((g) => g.id === selectedGymForSupport)?.name ?? selectedGymForSupport}
                </span>{" "}
                (24h max, Owner-Approved)
              </h3>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  placeholder="Reason for support access (audited)..."
                  value={supportReason}
                  onChange={(e) => setSupportReason(e.target.value)}
                  className="w-full rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-[#C6FF38] px-4 py-2 text-sm font-semibold text-[#090B0A]"
                >
                  Send Request
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedGymForSupport(null)}
                  className="rounded-xl border border-hairline px-4 py-2 text-sm text-ink-muted"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {tab === "activity" && (
        <div className="rounded-2xl border border-hairline bg-surface p-5 space-y-3">
          <h2 className="text-sm font-semibold text-ink">
            Support Access Requests & Platform Activity
          </h2>
          {grants.length === 0 ? (
            <p className="text-sm text-ink-muted">
              No support access requests recorded yet.
            </p>
          ) : (
            grants.map((grant) => (
              <div
                key={grant.id}
                className="flex items-center justify-between rounded-xl border border-hairline bg-canvas px-4 py-3 text-sm"
              >
                <div>
                  <p className="text-ink">{grant.reason}</p>
                  <p className="text-xs text-ink-muted">Gym ID: {grant.gym_id}</p>
                </div>
                <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-xs text-ink">
                  {grant.status}
                </span>
              </div>
            ))
          )}
        </div>
      )}

      {tab === "support" && (
        <SupportCentrePanel
          gyms={gyms.map((g) => ({ id: g.id, name: g.name, slug: g.slug }))}
          onEnterSupportMode={async (grant: SupportAccessGrant) => {
            const ok = await enterSupportMode(grant);
            if (ok) navigate("/support");
          }}
        />
      )}

      {tab === "settings" && (
        <SuperAdminSettingsPanel
          adminEmail={user?.email ?? null}
          gyms={gyms.map((g) => ({ id: g.id, name: g.name, slug: g.slug }))}
          isLive={isLive}
          onRestored={() => window.location.reload()}
        />
      )}
    </div>
  );
}
