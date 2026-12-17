-- Corrective additive migration: ensure service_role retains full administrative privileges
-- on Phase 2 tables while anon remains revoked and authenticated retains least-privilege grants.

GRANT ALL ON TABLE public.gyms TO service_role;
GRANT ALL ON TABLE public.profiles TO service_role;
GRANT ALL ON TABLE public.gym_users TO service_role;
GRANT ALL ON TABLE public.gym_settings TO service_role;
