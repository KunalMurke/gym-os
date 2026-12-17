-- Least-privilege table grants for authenticated role (RLS enforces all row/role restrictions)

-- Commissions are append-only via SECURITY DEFINER trigger handle_pt_payment_commission()
GRANT SELECT ON TABLE public.pt_commissions TO authenticated;

-- Commission payouts are append-only (validated by enforce_commission_payout_balance + idempotency_key)
GRANT SELECT, INSERT ON TABLE public.trainer_commission_payouts TO authenticated;

-- PT sessions allow SELECT, INSERT, UPDATE (audited corrections); no DELETE
GRANT SELECT, INSERT, UPDATE ON TABLE public.pt_sessions TO authenticated;

-- Operational PT & coaching tables allow SELECT, INSERT, UPDATE; no DELETE
GRANT SELECT, INSERT, UPDATE ON TABLE
  public.pt_packages,
  public.pt_agreements,
  public.trainer_commission_rates,
  public.workout_plans,
  public.diet_plans,
  public.member_progress_entries
TO authenticated;
