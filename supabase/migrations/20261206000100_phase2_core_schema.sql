-- Phase 2: Core multi-tenant foundation (gyms, profiles, gym_users, gym_settings)
-- Additive migration only. No destructive operations.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Updated-at trigger helper
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- 2. Gyms (Tenant root)
CREATE TABLE IF NOT EXISTS public.gyms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]+$'),
  name text NOT NULL CHECK (char_length(trim(name)) > 0),
  location_label text,
  tagline text,
  logo_url text,
  brand_accent_hex text NOT NULL DEFAULT '#C6FF38' CHECK (brand_accent_hex ~ '^#[0-9A-Fa-f]{6}$'),
  timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  currency text NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  upi_vpa text,
  whatsapp_phone_number_id text,
  whatsapp_waba_id text,
  onboarding_completed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_gyms_updated_at
  BEFORE UPDATE ON public.gyms
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 3. Profiles (1:1 with auth.users, provisioned automatically on user creation)
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text,
  full_name text,
  phone_e164 text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 4. Gym Users (Authoritative tenant membership & role association)
CREATE TABLE IF NOT EXISTS public.gym_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL REFERENCES public.gyms(id) ON DELETE CASCADE,
  auth_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'owner' CHECK (role IN ('owner')),
  display_name text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_gym_users_gym_auth_user UNIQUE (gym_id, auth_user_id)
);

CREATE INDEX IF NOT EXISTS idx_gym_users_auth_user_id ON public.gym_users(auth_user_id);
CREATE INDEX IF NOT EXISTS idx_gym_users_gym_id ON public.gym_users(gym_id);

CREATE TRIGGER trg_gym_users_updated_at
  BEFORE UPDATE ON public.gym_users
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 5. Gym Settings (1:1 tenant operational preferences)
CREATE TABLE IF NOT EXISTS public.gym_settings (
  gym_id uuid PRIMARY KEY REFERENCES public.gyms(id) ON DELETE CASCADE,
  activate_on_partial_payment boolean NOT NULL DEFAULT false,
  late_renewal_starts_on_confirmation boolean NOT NULL DEFAULT true,
  quiet_hours_start time NOT NULL DEFAULT '21:30:00',
  quiet_hours_end time NOT NULL DEFAULT '08:00:00',
  default_template_language text NOT NULL DEFAULT 'en',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_gym_settings_updated_at
  BEFORE UPDATE ON public.gym_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 6. Automatically provision gym_settings when a gym is created
CREATE OR REPLACE FUNCTION public.handle_new_gym_settings()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.gym_settings (gym_id)
  VALUES (NEW.id)
  ON CONFLICT (gym_id) DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_gyms_create_settings
  AFTER INSERT ON public.gyms
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_gym_settings();

-- 7. Automatically provision profile when an auth user is created
CREATE OR REPLACE FUNCTION public.handle_new_auth_user_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', '')
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created_profile
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_auth_user_profile();
