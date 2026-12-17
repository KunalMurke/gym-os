import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const ANON_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

test.describe("Stage 7 — Unit F2: Post-Migration Security Closure", () => {
  test.skip(!SUPABASE_URL || !ANON_KEY || !SERVICE_ROLE_KEY, "Requires live Supabase env");

  const password = `S7F2Reuse!2026`;

  async function getFixtures() {
    const admin = createClient(SUPABASE_URL!, SERVICE_ROLE_KEY!, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: gym } = await admin
      .from("gyms")
      .select("id")
      .eq("slug", "f2-scale-1796687778720")
      .single();
    const gymId = gym!.id;

    const { data: gymUsers } = await admin
      .from("gym_users")
      .select("id, auth_user_id, role")
      .eq("gym_id", gymId);
    const ownerRow = gymUsers!.find((u) => u.role === "owner")!;
    const managerRow = gymUsers!.find((u) => u.role === "manager")!;
    const trainerRow = gymUsers!.find((u) => u.role === "trainer")!;

    await admin
      .from("gym_users")
      .update({
        invitation_status: "accepted",
        is_active: true,
        permissions: { record_payments: true, manage_members: true },
      })
      .eq("id", managerRow.id);

    const [{ data: uOwner }, { data: uMgr }, { data: uTr }] = await Promise.all([
      admin.auth.admin.updateUserById(ownerRow.auth_user_id, { password }),
      admin.auth.admin.updateUserById(managerRow.auth_user_id, { password }),
      admin.auth.admin.updateUserById(trainerRow.auth_user_id, { password }),
    ]);

    const { data: obRow } = await admin
      .from("payment_obligations")
      .select("id, member_id, membership_id")
      .eq("gym_id", gymId)
      .eq("status", "partial")
      .limit(1)
      .single();

    return {
      gymId,
      ownerEmail: uOwner.user!.email!,
      managerEmail: uMgr.user!.email!,
      trainerEmail: uTr.user!.email!,
      managerAuthId: managerRow.auth_user_id,
      obRow: obRow!,
    };
  }

  test("1. Manager member-specific payment collection (RPC) & blocked direct SELECT", async () => {
    const { gymId, managerEmail, obRow } = await getFixtures();
    const mgrClient = createClient(SUPABASE_URL!, ANON_KEY!, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    await mgrClient.auth.signInWithPassword({ email: managerEmail, password });

    const { data: mgrDirectOb } = await mgrClient
      .from("payment_obligations")
      .select("id")
      .eq("gym_id", gymId);
    expect(mgrDirectOb?.length ?? 0).toBe(0);

    const { data: mgrScopedOb, error: scopedErr } = await mgrClient.rpc(
      "get_member_collectible_obligations",
      { p_gym_id: gymId, p_member_id: obRow.member_id }
    );
    expect(scopedErr).toBeNull();
    expect(mgrScopedOb.length).toBe(1);
  });

  test("2. Manager payment submission and Owner approval", async () => {
    const { gymId, managerEmail, ownerEmail, managerAuthId, obRow } = await getFixtures();
    const mgrClient = createClient(SUPABASE_URL!, ANON_KEY!, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    await mgrClient.auth.signInWithPassword({ email: managerEmail, password });

    const { data: subRow, error: subErr } = await mgrClient
      .from("payment_submissions")
      .insert({
        gym_id: gymId,
        member_id: obRow.member_id,
        membership_id: obRow.membership_id,
        obligation_id: obRow.id,
        amount_paise: 10000,
        payment_method: "cash",
        submitted_by: managerAuthId,
        status: "pending",
      })
      .select("id")
      .single();
    expect(subErr).toBeNull();

    const ownerClient = createClient(SUPABASE_URL!, ANON_KEY!, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    await ownerClient.auth.signInWithPassword({ email: ownerEmail, password });

    const { error: revErr } = await ownerClient.rpc("review_payment_submission", {
      p_submission_id: subRow!.id,
      p_action: "approve",
      p_rejection_reason: null,
    });
    expect(revErr).toBeNull();
  });

  test("3. Trainer financial confidentiality", async () => {
    const { gymId, trainerEmail, obRow } = await getFixtures();
    const trClient = createClient(SUPABASE_URL!, ANON_KEY!, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    await trClient.auth.signInWithPassword({ email: trainerEmail, password });

    const { data: trDash } = await trClient.rpc("get_dashboard_metrics", { p_gym_id: gymId });
    expect(trDash[0].net_collections_month_paise).toBeNull();
    expect(trDash[0].known_outstanding_paise).toBeNull();

    const { data: trPay } = await trClient.from("payments").select("id").eq("gym_id", gymId);
    expect(trPay?.length ?? 0).toBe(0);

    const { error: trScopedErr } = await trClient.rpc("get_member_collectible_obligations", {
      p_gym_id: gymId,
      p_member_id: obRow.member_id,
    });
    expect(trScopedErr).not.toBeNull();
  });

  test("4. Browser-level payment correction retry safety", async ({ page }) => {
    const { gymId, ownerEmail } = await getFixtures();
    const admin = createClient(SUPABASE_URL!, SERVICE_ROLE_KEY!, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    await page.goto("/login");
    await page.getByLabel(/email/i).fill(ownerEmail);
    await page.getByLabel(/password/i).fill(password);
    await page.getByRole("button", { name: /sign in/i }).click();
    await expect(page.getByText("₹6,00,000").first()).toBeVisible({ timeout: 20_000 });

    await page.goto("/payments");
    await expect(page.getByText(/Page 1 \/ 24/).first()).toBeVisible({ timeout: 20_000 });

    await page.getByRole("button", { name: /edit/i }).first().click();
    await expect(page.getByText("Edit Payment")).toBeVisible({ timeout: 10_000 });
    await page.getByPlaceholder("Correction reason (required) *").fill("Retry safety check");

    let rpcCalls = 0;
    await page.route("**/rest/v1/rpc/edit_manual_payment", async (route) => {
      rpcCalls++;
      const res = await route.fetch();
      if (rpcCalls === 1) {
        // Simulate lost successful server response on first attempt
        await route.abort("failed");
      } else {
        await route.fulfill({ response: res });
      }
    });

    await page.getByRole("button", { name: /save payment correction/i }).click();
    await expect(page.getByText(/failed/i).first()).toBeVisible({ timeout: 10_000 });

    // Retry with same modal/opId: server deduplicates via idempotency key
    await page.getByRole("button", { name: /save payment correction/i }).click();
    await expect(page.getByText("Edit Payment")).not.toBeVisible({ timeout: 10_000 });
    expect(rpcCalls).toBe(2);

    const { count } = await admin
      .from("payments")
      .select("id", { count: "exact", head: true })
      .eq("gym_id", gymId)
      .eq("entry_type", "correction");
    expect(count).toBe(1);
  });
});
