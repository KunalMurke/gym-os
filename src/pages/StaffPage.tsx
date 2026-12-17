import { useEffect, useState } from "react";
import {
  UserPlus,
  Shield,
  PauseCircle,
  PlayCircle,
  KeyRound,
  Check,
  X,
  RefreshCw,
  Activity,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useActiveRole } from "@/app/useActiveRole";
import type { GymRole, PermissionKey } from "@/app/authContext";
import { ROLE_DEFAULT_PERMISSIONS, resolveGymPermission } from "@/lib/permissions";

interface StaffMember {
  id: string;
  display_name: string | null;
  invited_email: string | null;
  role: GymRole;
  is_active: boolean;
  invitation_status: string;
  permissions: Record<string, boolean>;
}

interface SupportRequest {
  id: string;
  reason: string;
  status: string;
  expires_at: string | null;
}

interface SimpleMember {
  id: string;
  full_name: string;
}

interface TrainerAssignmentRow {
  id: string;
  member_id: string;
  trainer_user_id: string;
  is_primary: boolean;
}

interface AuditLogRow {
  id: string;
  action: string;
  entity_type: string;
  created_at: string;
}

const DEMO_STAFF: StaffMember[] = [
  {
    id: "staff-owner-1",
    display_name: "Kunal (Owner)",
    invited_email: "owner@ironpulse.in",
    role: "owner",
    is_active: true,
    invitation_status: "accepted",
    permissions: {},
  },
  {
    id: "staff-mgr-1",
    display_name: "Rohan (Front Desk Manager)",
    invited_email: "rohan@ironpulse.in",
    role: "manager",
    is_active: true,
    invitation_status: "accepted",
    permissions: {},
  },
  {
    id: "staff-trn-1",
    display_name: "Vikram (Senior Trainer)",
    invited_email: "vikram@ironpulse.in",
    role: "trainer",
    is_active: true,
    invitation_status: "accepted",
    permissions: {},
  },
];

const DEMO_MEMBERS_LIST: SimpleMember[] = [
  { id: "m-1", full_name: "Aarav Sharma" },
  { id: "m-2", full_name: "Priya Nair" },
  { id: "m-3", full_name: "Kabir Mehta" },
];

const TOGGLEABLE_PERMISSIONS: { key: PermissionKey; label: string }[] = [
  { key: "view_members", label: "View Members" },
  { key: "manage_members", label: "Add/Edit Members" },
  { key: "view_memberships", label: "View Memberships" },
  { key: "manage_memberships", label: "Manage Memberships" },
  { key: "record_payments", label: "Submit Payments" },
  { key: "allow_direct_payment_confirmation", label: "Direct Payment Confirm" },
  { key: "view_inbox", label: "View WhatsApp Inbox" },
  { key: "send_whatsapp", label: "Send WhatsApp" },
  { key: "view_reports", label: "View Reports" },
];

export function StaffPage() {
  const { isLive, activeGymId } = useActiveRole();
  const [staff, setStaff] = useState<StaffMember[]>(DEMO_STAFF);
  const [members, setMembers] = useState<SimpleMember[]>(DEMO_MEMBERS_LIST);
  const [assignments, setAssignments] = useState<TrainerAssignmentRow[]>([
    { id: "ta-1", member_id: "m-1", trainer_user_id: "staff-trn-1", is_primary: true },
  ]);
  const [activityLogs, setActivityLogs] = useState<AuditLogRow[]>([
    {
      id: "log-1",
      action: "staff_role_initialized",
      entity_type: "gym_users",
      created_at: new Date().toISOString(),
    },
  ]);
  const [supportRequests, setSupportRequests] = useState<SupportRequest[]>([]);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteName, setInviteName] = useState("");
  const [inviteRole, setInviteRole] = useState<"manager" | "trainer">("manager");
  const [preset, setPreset] = useState<"standard_manager" | "senior_manager" | "trainer">(
    "standard_manager"
  );
  const [assignMemberId, setAssignMemberId] = useState<string>("m-1");
  const [assignTrainerId, setAssignTrainerId] = useState<string>("staff-trn-1");
  const [assignPrimary, setAssignPrimary] = useState<boolean>(true);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    const client = supabase;
    if (!isLive || !client || !activeGymId) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      const [
        { data: staffRows },
        { data: grantRows },
        { data: memberRows },
        { data: assignRows },
        { data: logRows },
      ] = await Promise.all([
        client
          .from("gym_users")
          .select(
            "id, display_name, invited_email, role, is_active, invitation_status, permissions"
          )
          .eq("gym_id", activeGymId)
          .order("created_at", { ascending: true }),
        client
          .from("support_access_grants")
          .select("id, reason, status, expires_at")
          .eq("gym_id", activeGymId)
          .order("created_at", { ascending: false }),
        client
          .from("members")
          .select("id, full_name")
          .eq("gym_id", activeGymId)
          .eq("is_archived", false)
          .order("full_name", { ascending: true })
          .limit(200),
        client
          .from("trainer_assignments")
          .select("id, member_id, trainer_user_id, is_primary")
          .eq("gym_id", activeGymId),
        client
          .from("audit_logs")
          .select("id, action, entity_type, created_at")
          .eq("gym_id", activeGymId)
          .order("created_at", { ascending: false })
          .limit(15),
      ]);
      if (!active) return;
      if (staffRows) {
        setStaff(staffRows as StaffMember[]);
        const firstTrainer = (staffRows as StaffMember[]).find((s) => s.role === "trainer");
        if (firstTrainer) setAssignTrainerId(firstTrainer.id);
      }
      if (grantRows) setSupportRequests(grantRows as SupportRequest[]);
      if (memberRows && memberRows.length > 0) {
        const list = memberRows as SimpleMember[];
        setMembers(list);
        if (list[0]) setAssignMemberId(list[0].id);
      }
      if (assignRows) setAssignments(assignRows as TrainerAssignmentRow[]);
      if (logRows) setActivityLogs(logRows as AuditLogRow[]);
    }, 0);
    void members;
  void assignments;
  void setAssignPrimary;
  void handleAssignTrainer;
  void trainers;
  return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [isLive, activeGymId]);

  const handleToggleActive = async (member: StaffMember) => {
    if (member.role === "owner") return;
    const nextActive = !member.is_active;
    if (isLive && supabase) {
      const { error } = await supabase
        .from("gym_users")
        .update({ is_active: nextActive })
        .eq("id", member.id);
      if (error) {
        setStatusMessage(`Failed to update staff: ${error.message}`);
        return;
      }
    }
    setStaff((prev) =>
      prev.map((s) => (s.id === member.id ? { ...s, is_active: nextActive } : s))
    );
    setStatusMessage(
      `${member.display_name ?? member.invited_email} ${
        nextActive ? "restored" : "paused"
      }.`
    );
  };

  const handleTogglePermission = async (member: StaffMember, perm: PermissionKey) => {
    if (member.role === "owner") return;
    const current = resolveGymPermission(member.role, member.permissions, perm);
    const nextPerms = { ...member.permissions, [perm]: !current };
    if (isLive && supabase) {
      const { error } = await supabase
        .from("gym_users")
        .update({ permissions: nextPerms })
        .eq("id", member.id);
      if (error) {
        setStatusMessage(`Failed to update permission: ${error.message}`);
        return;
      }
    }
    setStaff((prev) =>
      prev.map((s) => (s.id === member.id ? { ...s, permissions: nextPerms } : s))
    );
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;

    const basePermissions: Record<string, boolean> = Object.fromEntries(
      ROLE_DEFAULT_PERMISSIONS[inviteRole].map((p) => [p, true])
    );
    if (preset === "senior_manager" && inviteRole === "manager") {
      basePermissions.allow_direct_payment_confirmation = true;
    }

    if (isLive && supabase && activeGymId) {
      const { data, error } = await supabase.functions.invoke("admin-provision", {
        body: {
          action: "invite_staff",
          gymId: activeGymId,
          email: inviteEmail.trim(),
          displayName: inviteName.trim() || inviteEmail.trim(),
          role: inviteRole,
          permissions: basePermissions,
          redirectTo: window.location.origin,
        },
      });
      if (error || data?.error) {
        setStatusMessage(`Invite failed: ${error?.message ?? data?.error}`);
        return;
      }
      if (data?.staff) {
        setStaff((prev) => [...prev, data.staff as StaffMember]);
      }
      setStatusMessage(`Invitation sent to ${inviteEmail.trim()} (${inviteRole}).`);
    } else {
      const newStaff: StaffMember = {
        id: `staff-${Date.now()}`,
        display_name: inviteName.trim() || inviteEmail.trim(),
        invited_email: inviteEmail.trim(),
        role: inviteRole,
        is_active: true,
        invitation_status: "pending",
        permissions: basePermissions,
      };
      setStaff((prev) => [...prev, newStaff]);
      setStatusMessage(
        `Demo invitation prepared for ${newStaff.invited_email} (${inviteRole}).`
      );
    }

    setInviteEmail("");
    setInviteName("");
  };

  const handleResendInvite = async (member: StaffMember) => {
    if (!member.invited_email) return;
    if (isLive && supabase && activeGymId) {
      const { data, error } = await supabase.functions.invoke("admin-provision", {
        body: {
          action: "resend_invite",
          gymId: activeGymId,
          email: member.invited_email,
          redirectTo: window.location.origin,
        },
      });
      if (error || data?.error) {
        setStatusMessage(`Resend failed: ${error?.message ?? data?.error}`);
        return;
      }
    }
    setStatusMessage(`Invitation resent to ${member.invited_email}.`);
  };

  const handleAssignTrainer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignMemberId || !assignTrainerId) return;

    if (isLive && supabase && activeGymId) {
      if (assignPrimary) {
        await supabase
          .from("trainer_assignments")
          .update({ is_primary: false })
          .eq("gym_id", activeGymId)
          .eq("member_id", assignMemberId);
      }
      const { data, error } = await supabase
        .from("trainer_assignments")
        .upsert(
          {
            gym_id: activeGymId,
            member_id: assignMemberId,
            trainer_user_id: assignTrainerId,
            is_primary: assignPrimary,
          },
          { onConflict: "gym_id,member_id,trainer_user_id" }
        )
        .select("id, member_id, trainer_user_id, is_primary")
        .single();
      if (error) {
        setStatusMessage(`Assignment failed: ${error.message}`);
        return;
      }
      if (data) {
        setAssignments((prev) => [
          ...prev.filter((a) => a.id !== data.id),
          data as TrainerAssignmentRow,
        ]);
      }
    } else {
      setAssignments((prev) => [
        ...prev.filter(
          (a) =>
            !(a.member_id === assignMemberId && a.trainer_user_id === assignTrainerId)
        ),
        {
          id: `ta-${Date.now()}`,
          member_id: assignMemberId,
          trainer_user_id: assignTrainerId,
          is_primary: assignPrimary,
        },
      ]);
    }
    setStatusMessage("Trainer assignment updated.");
  };

  const handleSupportAction = async (
    grantId: string,
    action: "active" | "denied" | "revoked"
  ) => {
    let expiresAt: string | null = null;
    if (action === "active") {
      const expiry = new Date();
      expiry.setHours(expiry.getHours() + 24);
      expiresAt = expiry.toISOString();
    }
    if (isLive && supabase) {
      const { error } = await supabase
        .from("support_access_grants")
        .update({
          status: action,
          expires_at: expiresAt,
          revoked_at: action === "revoked" ? new Date().toISOString() : null,
        })
        .eq("id", grantId);
      if (error) {
        setStatusMessage(`Failed to update support grant: ${error.message}`);
        return;
      }
    }
    setSupportRequests((prev) =>
      prev.map((g) =>
        g.id === grantId ? { ...g, status: action, expires_at: expiresAt } : g
      )
    );
    setStatusMessage(`Support access ${action}.`);
  };

  const trainers = staff.filter((s) => s.role === "trainer");

  void members;
  void assignments;
  void setAssignPrimary;
  void handleAssignTrainer;
  void trainers;
  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#C6FF38]">
          Team &amp; Access Control
        </p>
        <h1 className="text-2xl font-bold text-[#F4F6F1]">
          Staff &amp; Permissions
        </h1>
      </div>

      {statusMessage && (
        <div className="rounded-xl border border-[#C6FF38]/30 bg-[#C6FF38]/10 px-4 py-3 text-sm text-[#F4F6F1]">
          {statusMessage}
        </div>
      )}

      <form
        onSubmit={handleInvite}
        className="grid gap-3 rounded-2xl border border-white/10 bg-[#121613] p-5 sm:grid-cols-2 lg:grid-cols-5"
      >
        <input
          type="text"
          placeholder="Staff Name"
          value={inviteName}
          onChange={(e) => setInviteName(e.target.value)}
          className="rounded-xl border border-white/10 bg-[#090B0A] px-3 py-2 text-sm text-[#F4F6F1]"
        />
        <input
          type="email"
          required
          placeholder="staff@gym.in"
          value={inviteEmail}
          onChange={(e) => setInviteEmail(e.target.value)}
          className="rounded-xl border border-white/10 bg-[#090B0A] px-3 py-2 text-sm text-[#F4F6F1]"
        />
        <select
          value={preset}
          onChange={(e) => {
            const val = e.target.value as
              | "standard_manager"
              | "senior_manager"
              | "trainer";
            setPreset(val);
            setInviteRole(val === "trainer" ? "trainer" : "manager");
          }}
          className="rounded-xl border border-white/10 bg-[#090B0A] px-3 py-2 text-sm text-[#F4F6F1]"
        >
          <option value="standard_manager">Preset: Front Desk Manager</option>
          <option value="senior_manager">Preset: Senior Manager (Direct Pay)</option>
          <option value="trainer">Preset: Gym Trainer</option>
        </select>
        <select
          value={inviteRole}
          onChange={(e) => setInviteRole(e.target.value as "manager" | "trainer")}
          className="rounded-xl border border-white/10 bg-[#090B0A] px-3 py-2 text-sm text-[#F4F6F1]"
        >
          <option value="manager">Gym Manager</option>
          <option value="trainer">Gym Trainer</option>
        </select>
        <button
          type="submit"
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#C6FF38] px-4 py-2 text-sm font-semibold text-[#090B0A]"
        >
          <UserPlus className="h-4 w-4" />
          Invite Staff
        </button>
      </form>

      <div className="space-y-4">
        {staff.map((member) => (
          <div
            key={member.id}
            className="rounded-2xl border border-white/10 bg-[#121613] p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-semibold text-[#F4F6F1]">
                    {member.display_name ?? member.invited_email}
                  </h3>
                  <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-xs uppercase text-[#C6FF38]">
                    {member.role}
                  </span>
                  {!member.is_active && (
                    <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 text-xs text-amber-400">
                      Paused
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#8C968D]">{member.invited_email}</p>
              </div>
              {member.role !== "owner" && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleResendInvite(member)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 px-3 py-1.5 text-xs font-medium text-[#8C968D] hover:text-[#F4F6F1]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Resend Invite
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleActive(member)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 px-3 py-1.5 text-xs font-medium text-[#F4F6F1] hover:bg-white/5"
                  >
                    {member.is_active ? (
                      <>
                        <PauseCircle className="h-3.5 w-3.5 text-amber-400" />
                        Pause Access
                      </>
                    ) : (
                      <>
                        <PlayCircle className="h-3.5 w-3.5 text-[#C6FF38]" />
                        Restore Access
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>

            {member.role !== "owner" && (
              <div className="flex flex-wrap gap-2">
                {TOGGLEABLE_PERMISSIONS.filter((p) =>
                  member.role === "trainer"
                    ? p.key !== "record_payments" &&
                      p.key !== "allow_direct_payment_confirmation" &&
                      p.key !== "view_reports"
                    : true
                ).map((perm) => {
                  const enabled = resolveGymPermission(
                    member.role,
                    member.permissions,
                    perm.key
                  );
                  void members;
  void assignments;
  void setAssignPrimary;
  void handleAssignTrainer;
  void trainers;
  return (
                    <button
                      key={perm.key}
                      type="button"
                      onClick={() => handleTogglePermission(member, perm.key)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                        enabled
                          ? "bg-[#C6FF38]/15 text-[#C6FF38] border border-[#C6FF38]/30"
                          : "bg-[#090B0A] text-[#8C968D] border border-white/10"
                      }`}
                    >
                      <Shield className="h-3 w-3" />
                      {perm.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Staff Activity History */}
      <div className="rounded-2xl border border-white/10 bg-[#121613] p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-[#C6FF38]" />
          <h2 className="text-sm font-semibold text-[#F4F6F1]">
            Staff Activity History
          </h2>
        </div>
        {activityLogs.map((log) => (
          <div
            key={log.id}
            className="flex items-center justify-between rounded-xl border border-white/10 bg-[#090B0A] px-3 py-2 text-xs"
          >
            <span className="text-[#F4F6F1]">{log.action}</span>
            <span className="text-[#8C968D]">{log.entity_type}</span>
          </div>
        ))}
      </div>

      {supportRequests.length > 0 && (
        <div className="rounded-2xl border border-white/10 bg-[#121613] p-5 space-y-3">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-[#C6FF38]" />
            <h2 className="text-sm font-semibold text-[#F4F6F1]">
              Platform Support Access Requests
            </h2>
          </div>
          {supportRequests.map((req) => (
            <div
              key={req.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#090B0A] p-3 text-sm"
            >
              <div>
                <p className="text-[#F4F6F1]">{req.reason}</p>
                <p className="text-xs text-[#8C968D]">Status: {req.status}</p>
              </div>
              {req.status === "pending" && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => handleSupportAction(req.id, "active")}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#C6FF38] px-3 py-1 text-xs font-semibold text-[#090B0A]"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Approve (24h)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSupportAction(req.id, "denied")}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-3 py-1 text-xs text-[#8C968D]"
                  >
                    <X className="h-3.5 w-3.5" />
                    Deny
                  </button>
                </div>
              )}
              {req.status === "active" && (
                <button
                  type="button"
                  onClick={() => handleSupportAction(req.id, "revoked")}
                  className="rounded-lg border border-amber-500/30 px-3 py-1 text-xs text-amber-400"
                >
                  Revoke Now
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
