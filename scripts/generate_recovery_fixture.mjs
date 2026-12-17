import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const sourcePath = path.resolve(
  "C:/Users/Kunal Murke/Downloads/backup-recovery-test-backup-v2-2026-12-11 (1).json",
);
if (!fs.existsSync(sourcePath)) {
  console.error("Source backup not found:", sourcePath);
  process.exit(1);
}

const src = JSON.parse(fs.readFileSync(sourcePath, "utf8"));
const ts = Date.now();
const idMap = new Map();
const remapId = (oldId) => {
  if (!oldId) return oldId;
  if (!idMap.has(oldId)) idMap.set(oldId, crypto.randomUUID());
  return idMap.get(oldId);
};

const oldGymId = src.gym.id;
const newGymId = remapId(oldGymId);

const remapRow = (row, idx = 0) => {
  if (!row || typeof row !== "object") return row;
  const out = { ...row };
  if (out.id) out.id = remapId(out.id);
  if (out.gym_id) out.gym_id = newGymId;
  if (out.member_id) out.member_id = remapId(out.member_id);
  if (out.membership_id) out.membership_id = remapId(out.membership_id);
  if (out.plan_id) out.plan_id = remapId(out.plan_id);
  if (out.obligation_id) out.obligation_id = remapId(out.obligation_id);
  if (out.pt_package_id) out.pt_package_id = remapId(out.pt_package_id);
  if (out.pt_agreement_id) out.pt_agreement_id = remapId(out.pt_agreement_id);
  if (out.recurring_template_id) out.recurring_template_id = remapId(out.recurring_template_id);
  if (out.related_payment_id) out.related_payment_id = remapId(out.related_payment_id);
  if (out.receipt_number) out.receipt_number = `REC-${ts}-${idx + 1}`;
  if (out.idempotency_key) out.idempotency_key = `rec-idem-${ts}-${idx + 1}`;
  return out;
};

const fixture = {
  ...src,
  schema_version: 2,
  exported_at: new Date().toISOString(),
  gym: {
    ...src.gym,
    id: newGymId,
    slug: `recovery-fixture-${ts}`,
    name: `Recovery Fixture ${ts}`,
  },
  settings: src.settings ? remapRow(src.settings) : null,
  gym_users: [],
  plans: (src.plans ?? []).map((r, i) => remapRow(r, i)),
  members: (src.members ?? []).map((r, i) => remapRow(r, i)),
  memberships: (src.memberships ?? []).map((r, i) => remapRow(r, i)),
  pt_packages: (src.pt_packages ?? []).map((r, i) => remapRow(r, i)),
  pt_agreements: (src.pt_agreements ?? []).map((r, i) => remapRow(r, i)),
  obligations: (src.obligations ?? []).map((r, i) => remapRow(r, i)),
  payments: (src.payments ?? []).map((r, i) => remapRow(r, i)),
  trainer_assignments: [],
  pt_sessions: [],
  trainer_commission_rates: [],
  pt_commissions: [],
  trainer_commission_payouts: [],
  workout_plans: [],
  diet_plans: [],
  member_progress_entries: [],
  recurring_expense_templates: (src.recurring_expense_templates ?? []).map((r, i) => remapRow(r, i)),
  gym_expenses: (src.gym_expenses ?? []).map((r, i) => remapRow(r, i)),
};

const outDir = path.resolve(process.cwd(), "qa-fixtures");
fs.mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, "isolated-recovery-fixture-v2.json");
fs.writeFileSync(outFile, JSON.stringify(fixture, null, 2));
console.log(outFile);
