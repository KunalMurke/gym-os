-- Phase 2: Deny-by-default Row Level Security, least-privilege grants, and non-recursive helpers

-- 1. Revoke default privileges from public/anon/authenticated on Phase 2 tables
REVOKE ALL ON TABLE public.gyms FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.profiles FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.gym_users FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.gym_settings FROM PUBLIC, anon, authenticated;

-- 2. Enable and force RLS on all Phase 2 tables
ALTER TABLE public.gyms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gyms FORCE ROW LEVEL SECURITY;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles FORCE ROW LEVEL SECURITY;

ALTER TABLE public.gym_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gym_users FORCE ROW LEVEL SECURITY;

ALTER TABLE public.gym_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gym_settings FORCE ROW LEVEL SECURITY;

-- 3. Non-recursive SECURITY DEFINER helper for tenant ownership verification
CREATE OR REPLACE FUNCTION public.is_gym_owner(target_gym_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.gym_users gu
    WHERE gu.gym_id = target_gym_id
      AND gu.auth_user_id = auth.uid()
      AND gu.role = 'owner'
      AND gu.is_active = true
  );
$$;

REVOKE ALL ON FUNCTION public.is_gym_owner(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_gym_owner(uuid) TO authenticated;

-- 4. Explicit least-privilege grants for authenticated owners only
-- Note: Gyms, gym_users, and initial profiles/settings are provisioned by admin/triggers, never self-created.
GRANT SELECT, UPDATE ON TABLE public.gyms TO authenticated;
GRANT SELECT, UPDATE ON TABLE public.profiles TO authenticated;
GRANT SELECT ON TABLE public.gym_users TO authenticated;
GRANT SELECT, UPDATE ON TABLE public.gym_settings TO authenticated;

-- 5. RLS Policies: gyms
CREATE POLICY gyms_select_owner
  ON public.gyms
  FOR SELECT
  TO authenticated
  USING (public.is_gym_owner(id));

CREATE POLICY gyms_update_owner
  ON public.gyms
  FOR UPDATE
  TO authenticated
  USING (public.is_gym_owner(id))
  WITH CHECK (public.is_gym_owner(id));

-- 6. RLS Policies: profiles (strictly own profile)
CREATE POLICY profiles_select_self
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (id = auth.uid());

CREATE POLICY profiles_update_self
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- 7. RLS Policies: gym_users (read-only own associations; prevents self-escalation)
CREATE POLICY gym_users_select_self
  ON public.gym_users
  FOR SELECT
  TO authenticated
  USING (auth_user_id = auth.uid() AND is_active = true);

-- 8. RLS Policies: gym_settings
CREATE POLICY gym_settings_select_owner
  ON public.gym_settings
  FOR SELECT
  TO authenticated
  USING (public.is_gym_owner(gym_id));

CREATE POLICY gym_settings_update_owner
  ON public.gym_settings
  FOR UPDATE
  TO authenticated
  USING (public.is_gym_owner(gym_id))
  WITH CHECK (public.is_gym_owner(gym_id));
