-- Grant service_role access to RBAC tables for Edge Functions and server-side provisioning
GRANT ALL ON TABLE
  public.platform_admins,
  public.trainer_assignments,
  public.payment_submissions,
  public.support_access_grants
TO service_role;
