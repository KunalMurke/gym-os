import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const PUBLISHABLE_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

test(
  "Remote Authenticated RBAC, Financial Confidentiality, Tenant Isolation & Revocation",
  { skip: !SUPABASE_URL || !PUBLISHABLE_KEY || !SERVICE_ROLE_KEY },
  async () => {
    const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const newAnonClient = () =>
      createClient(SUPABASE_URL, PUBLISHABLE_KEY, {
        auth: { autoRefreshToken: false, persistSession: false },
      });

    const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const password = `TestPass!${suffix}`;
    const createdUserIds = [];
    const createdGymIds = [];

    const createAuthUser = async (email) => {
      const { data, error } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });
      assert.equal(error, null, `Failed creating ${email}: ${error?.message}`);
      createdUserIds.push(data.user.id);
      return data.user;
    };

    try {
      // 1. Provision 2 independent gyms + 5 distinct users
      const superAdminUser = await createAuthUser(`sa-${suffix}@test.gymos.local`);
      const ownerA = await createAuthUser(`ownera-${suffix}@test.gymos.local`);
      const managerA = await createAuthUser(`mgra-${suffix}@test.gymos.local`);
      const trainerA = await createAuthUser(`trna-${suffix}@test.gymos.local`);
      const ownerB = await createAuthUser(`ownerb-${suffix}@test.gymos.local`);

      await admin.from("platform_admins").insert({
        auth_user_id: superAdminUser.id,
        email: superAdminUser.email,
        display_name: "Test Super Admin",
        is_active: true,
      });

      const { data: gymA } = await admin
        .from("gyms")
        .insert({ name: `Gym A ${suffix}`, slug: `gym-a-${suffix}`, status: "active" })
        .select("id")
        .single();
      const { data: gymB } = await admin
        .from("gyms")
        .insert({ name: `Gym B ${suffix}`, slug: `gym-b-${suffix}`, status: "active" })
        .select("id")
        .single();
      createdGymIds.push(gymA.id, gymB.id);

      const { data: staffRows } = await admin
        .from("gym_users")
        .insert([
          { gym_id: gymA.id, auth_user_id: ownerA.id, role: "owner", is_active: true, invitation_status: "accepted" },
          { gym_id: gymA.id, auth_user_id: managerA.id, role: "manager", is_active: true, invitation_status: "accepted" },
          { gym_id: gymA.id, auth_user_id: trainerA.id, role: "trainer", is_active: true, invitation_status: "accepted" },
          { gym_id: gymB.id, auth_user_id: ownerB.id, role: "owner", is_active: true, invitation_status: "accepted" },
        ])
        .select("id, role, gym_id");

      const trainerGymUserId = staffRows.find((r) => r.role === "trainer").id;

      // Seed plan, members (1 assigned to trainer, 1 unassigned), membership, obligation, templates
      const { data: planA, error: planErr } = await admin
        .from("membership_plans")
        .insert({ gym_id: gymA.id, name: "Gold Monthly", duration_value: 30, duration_unit: "days", default_price_paise: 200000 })
        .select("id")
        .single();
      assert.equal(planErr, null, `Plan insert error: ${planErr?.message}`);

      const { data: membersA } = await admin
        .from("members")
        .insert([
          { gym_id: gymA.id, full_name: "Assigned Member A", phone_e164: "+919800000001", whatsapp_opt_in: true },
          { gym_id: gymA.id, full_name: "Unassigned Member A", phone_e164: "+919800000002", whatsapp_opt_in: true },
        ])
        .select("id, full_name");

      const assignedMember = membersA.find((m) => m.full_name === "Assigned Member A");
      const { data: memberB } = await admin
        .from("members")
        .insert({ gym_id: gymB.id, full_name: "Secret Member B", phone_e164: "+919800000003" })
        .select("id")
        .single();

      const { error: taErr } = await admin.from("trainer_assignments").insert({
        gym_id: gymA.id,
        member_id: assignedMember.id,
        trainer_user_id: trainerGymUserId,
        is_primary: true,
      });
      assert.equal(taErr, null, `Trainer assignment error: ${taErr?.message}`);

      const { data: msA, error: msErr } = await admin
        .from("memberships")
        .insert({
          gym_id: gymA.id,
          member_id: assignedMember.id,
          plan_id: planA.id,
          plan_name_snapshot: "Gold Monthly",
          start_date: "2026-12-01",
          end_date: "2026-12-31",
          agreed_price_paise: 180000,
          status: "pending_payment",
        })
        .select("id")
        .single();
      assert.equal(msErr, null, `Membership insert error: ${msErr?.message}`);

      const { data: obA } = await admin
        .from("payment_obligations")
        .insert({
          gym_id: gymA.id,
          member_id: assignedMember.id,
          membership_id: msA.id,
          total_due_paise: 180000,
          amount_paid_paise: 0,
          status: "pending",
        })
        .select("id")
        .single();

      await admin.from("message_templates").insert([
        { gym_id: gymA.id, template_key: "workout_checkin", name: "Workout Checkin", body_text: "Hi", is_financial: false },
        { gym_id: gymA.id, template_key: "payment_due_notice", name: "Payment Due", body_text: "Pay", is_financial: true },
      ]);

      // Sign in all real clients with publishable key
      const saClient = newAnonClient();
      const ownerAClient = newAnonClient();
      const mgrAClient = newAnonClient();
      const trnAClient = newAnonClient();
      const ownerBClient = newAnonClient();

      await saClient.auth.signInWithPassword({ email: superAdminUser.email, password });
      await ownerAClient.auth.signInWithPassword({ email: ownerA.email, password });
      await mgrAClient.auth.signInWithPassword({ email: managerA.email, password });
      const { error: trnSignErr } = await trnAClient.auth.signInWithPassword({ email: trainerA.email, password });
      assert.equal(trnSignErr, null, `Trainer signIn error: ${trnSignErr?.message}`);
      await ownerBClient.auth.signInWithPassword({ email: ownerB.email, password });

      // 2. Trainer Financial Confidentiality
      for (const tbl of [
        "memberships",
        "payments",
        "payment_obligations",
        "payment_submissions",
        "audit_logs",
        "membership_plans",
        "members",
      ]) {
        const { data } = await trnAClient.from(tbl).select("*");
        assert.equal(data?.length ?? 0, 0, `Trainer must see 0 rows in ${tbl}`);
      }

      const { data: trnAssigned, error: trnRpcErr } = await trnAClient.rpc(
        "get_trainer_assigned_members",
        { p_gym_id: gymA.id }
      );
      assert.equal(trnRpcErr, null);
      assert.equal(trnAssigned.length, 1, "Trainer sees only 1 assigned member");
      assert.equal(trnAssigned[0].full_name, "Assigned Member A");
      assert.equal("agreed_price_paise" in trnAssigned[0], false);
      assert.equal("price_paise" in trnAssigned[0], false);

      const { data: trnTemplates } = await trnAClient
        .from("message_templates")
        .select("template_key, is_financial");
      assert.equal(trnTemplates.length, 1);
      assert.equal(trnTemplates[0].is_financial, false);

      // 3. Cross-tenant isolation (Gym B Owner cannot see Gym A; Gym A Owner cannot see Gym B)
      const { data: ownerBGymA } = await ownerBClient
        .from("members")
        .select("id")
        .eq("gym_id", gymA.id);
      assert.equal(ownerBGymA?.length ?? 0, 0);

      const { data: ownerAGymB } = await ownerAClient
        .from("members")
        .select("id")
        .eq("id", memberB.id);
      assert.equal(ownerAGymB?.length ?? 0, 0);

      // 4. Privilege escalation prevention
      const { data: escRows } = await mgrAClient
        .from("gym_users")
        .update({ role: "owner" })
        .eq("auth_user_id", managerA.id)
        .select("id, role");
      assert.equal(escRows?.length ?? 0, 0, "Manager must not escalate own role");
      const { data: verifyMgr } = await admin
        .from("gym_users")
        .select("role")
        .eq("auth_user_id", managerA.id)
        .single();
      assert.equal(verifyMgr.role, "manager", "Manager role remains manager");

      const { error: ordSaErr } = await ownerAClient
        .from("platform_admins")
        .insert({ auth_user_id: ownerA.id, email: ownerA.email });
      assert.notEqual(ordSaErr, null, "Ordinary user must not become Super Admin");

      // 5. Manager Payment Submission & Owner Approval
      const { data: subRow, error: subErr } = await mgrAClient
        .from("payment_submissions")
        .insert({
          gym_id: gymA.id,
          member_id: assignedMember.id,
          membership_id: msA.id,
          obligation_id: obA.id,
          submitted_by: managerA.id,
          amount_paise: 180000,
          payment_method: "upi",
          reference_code: "UPI-TEST-1",
        })
        .select("id")
        .single();
      assert.equal(subErr, null);

      const { error: mgrApproveErr } = await mgrAClient.rpc(
        "review_payment_submission",
        { p_submission_id: subRow.id, p_action: "approve" }
      );
      assert.notEqual(mgrApproveErr, null, "Manager cannot approve own submission");

      const { data: approvedPayId, error: ownerApproveErr } = await ownerAClient.rpc(
        "review_payment_submission",
        { p_submission_id: subRow.id, p_action: "approve" }
      );
      assert.equal(ownerApproveErr, null);
      assert.ok(approvedPayId, "Owner approval creates payment");

      const { error: dupApproveErr } = await ownerAClient.rpc(
        "review_payment_submission",
        { p_submission_id: subRow.id, p_action: "approve" }
      );
      assert.notEqual(dupApproveErr, null, "Duplicate approval must be rejected");

      // 6. Immediate Staff Suspension using existing session
      await ownerAClient
        .from("gym_users")
        .update({ is_active: false })
        .eq("auth_user_id", managerA.id);
      const { data: mgrAfterSuspend } = await mgrAClient.from("members").select("id");
      assert.equal(mgrAfterSuspend?.length ?? 0, 0, "Suspended staff blocked immediately");

      // 7. Support Access Request -> Owner Approve -> Read-Only -> Revoke
      const { data: grantReq } = await saClient
        .from("support_access_grants")
        .insert({ gym_id: gymA.id, requested_by: superAdminUser.id, reason: "Debug test" })
        .select("id")
        .single();

      const { data: saBeforeApprove } = await saClient
        .from("members")
        .select("id")
        .eq("gym_id", gymA.id);
      assert.equal(saBeforeApprove?.length ?? 0, 0, "No support read before owner approval");

      const expiry = new Date(Date.now() + 3600 * 1000).toISOString();
      await ownerAClient
        .from("support_access_grants")
        .update({ status: "active", expires_at: expiry, approved_by: ownerA.id })
        .eq("id", grantReq.id);

      const { data: saDuringApprove } = await saClient
        .from("members")
        .select("id")
        .eq("gym_id", gymA.id);
      assert.equal(saDuringApprove.length, 2, "Approved support access allows read-only SELECT");

      const { error: saWriteErr } = await saClient
        .from("members")
        .insert({ gym_id: gymA.id, full_name: "Illegal Write" });
      assert.notEqual(saWriteErr, null, "Support access is strictly read-only");

      await ownerAClient
        .from("support_access_grants")
        .update({ status: "revoked", revoked_at: new Date().toISOString() })
        .eq("id", grantReq.id);
      const { data: saAfterRevoke } = await saClient
        .from("members")
        .select("id")
        .eq("gym_id", gymA.id);
      assert.equal(saAfterRevoke?.length ?? 0, 0, "Revoked support access blocked immediately");

      // 8. Gym Suspension blocks owner operations immediately
      await saClient
        .from("gyms")
        .update({ status: "suspended", suspended_reason: "Test suspension" })
        .eq("id", gymA.id);
      const { data: ownerAfterGymSuspend } = await ownerAClient
        .from("members")
        .select("id");
      assert.equal(ownerAfterGymSuspend?.length ?? 0, 0, "Suspended gym blocks owner ops");
    } finally {
      for (const gid of createdGymIds) {
        await admin.from("gyms").delete().eq("id", gid);
      }
      for (const uid of createdUserIds) {
        await admin.from("platform_admins").delete().eq("auth_user_id", uid);
        await admin.auth.admin.deleteUser(uid);
      }
    }
  }
);
