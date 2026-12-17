-- Phase 5: Reminder rules, durable queue, templates, WhatsApp conversations/messages, and webhook events

-- 1. Extend gym_settings with automation & WhatsApp controls
ALTER TABLE public.gym_settings
  ADD COLUMN IF NOT EXISTS automation_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS reminder_send_hour_ist integer NOT NULL DEFAULT 9
    CHECK (reminder_send_hour_ist BETWEEN 0 AND 23),
  ADD COLUMN IF NOT EXISTS max_reminders_per_member_per_week integer NOT NULL DEFAULT 3
    CHECK (max_reminders_per_member_per_week BETWEEN 1 AND 14),
  ADD COLUMN IF NOT EXISTS whatsapp_live_sending_enabled boolean NOT NULL DEFAULT false;

-- 2. Extend members with explicit WhatsApp consent & opt-out audit fields
ALTER TABLE public.members
  ADD COLUMN IF NOT EXISTS whatsapp_opt_in_source text,
  ADD COLUMN IF NOT EXISTS whatsapp_opt_in_at timestamptz,
  ADD COLUMN IF NOT EXISTS whatsapp_opted_out_at timestamptz;

-- 3. Message Templates (local drafts vs Meta-approved)
CREATE TABLE IF NOT EXISTS public.message_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL REFERENCES public.gyms(id) ON DELETE CASCADE,
  template_key text NOT NULL,
  name text NOT NULL,
  category text NOT NULL DEFAULT 'utility',
  language text NOT NULL DEFAULT 'en',
  body_text text NOT NULL,
  meta_template_name text,
  approval_status text NOT NULL DEFAULT 'draft'
    CHECK (approval_status IN ('draft', 'submitted', 'approved', 'rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_message_templates_gym_key UNIQUE (gym_id, template_key),
  CONSTRAINT uq_message_templates_id_gym UNIQUE (id, gym_id)
);

CREATE TRIGGER trg_message_templates_updated_at
  BEFORE UPDATE ON public.message_templates
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 4. Reminder Rules
CREATE TABLE IF NOT EXISTS public.reminder_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL REFERENCES public.gyms(id) ON DELETE CASCADE,
  rule_key text NOT NULL,
  name text NOT NULL,
  trigger_type text NOT NULL
    CHECK (trigger_type IN ('pre_expiry', 'expiry_today', 'post_expiry', 'payment_due', 'partial_due')),
  offset_days integer NOT NULL DEFAULT 0,
  is_enabled boolean NOT NULL DEFAULT true,
  template_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_reminder_rules_gym_key UNIQUE (gym_id, rule_key),
  CONSTRAINT fk_reminder_rules_template_same_gym
    FOREIGN KEY (template_id, gym_id) REFERENCES public.message_templates(id, gym_id) ON DELETE SET NULL
);

CREATE TRIGGER trg_reminder_rules_updated_at
  BEFORE UPDATE ON public.reminder_rules
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 5. Durable Reminder Queue
CREATE TABLE IF NOT EXISTS public.reminder_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL REFERENCES public.gyms(id) ON DELETE CASCADE,
  rule_id uuid NOT NULL REFERENCES public.reminder_rules(id) ON DELETE CASCADE,
  member_id uuid NOT NULL,
  membership_id uuid,
  obligation_id uuid,
  scheduled_for date NOT NULL DEFAULT CURRENT_DATE,
  idempotency_key text NOT NULL,
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'claimed', 'sent', 'skipped', 'failed', 'cancelled')),
  skip_or_fail_reason text,
  attempts integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 3,
  next_retry_at timestamptz,
  claimed_at timestamptz,
  sent_at timestamptz,
  wa_message_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_reminder_jobs_gym_idem UNIQUE (gym_id, idempotency_key),
  CONSTRAINT fk_reminder_jobs_member_same_gym
    FOREIGN KEY (member_id, gym_id) REFERENCES public.members(id, gym_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_reminder_jobs_gym_status
  ON public.reminder_jobs(gym_id, status, scheduled_for);

CREATE TRIGGER trg_reminder_jobs_updated_at
  BEFORE UPDATE ON public.reminder_jobs
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 6. WhatsApp Conversations (supports unknown phone numbers without auto-creating members)
CREATE TABLE IF NOT EXISTS public.whatsapp_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL REFERENCES public.gyms(id) ON DELETE CASCADE,
  member_id uuid,
  phone_e164 text NOT NULL,
  display_name text,
  unread_count integer NOT NULL DEFAULT 0 CHECK (unread_count >= 0),
  last_message_at timestamptz,
  customer_window_expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_wa_conversations_gym_phone UNIQUE (gym_id, phone_e164),
  CONSTRAINT uq_wa_conversations_id_gym UNIQUE (id, gym_id),
  CONSTRAINT fk_wa_conversations_member_same_gym
    FOREIGN KEY (member_id, gym_id) REFERENCES public.members(id, gym_id) ON DELETE SET NULL
);

CREATE TRIGGER trg_wa_conversations_updated_at
  BEFORE UPDATE ON public.whatsapp_conversations
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 7. WhatsApp Messages
CREATE TABLE IF NOT EXISTS public.whatsapp_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id uuid NOT NULL REFERENCES public.gyms(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL,
  member_id uuid,
  direction text NOT NULL CHECK (direction IN ('inbound', 'outbound')),
  message_type text NOT NULL CHECK (message_type IN ('text', 'template')),
  body_text text NOT NULL,
  template_name text,
  wa_message_id text UNIQUE,
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'sent', 'delivered', 'read', 'failed', 'received')),
  error_message text,
  is_simulated boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_wa_messages_conv_same_gym
    FOREIGN KEY (conversation_id, gym_id) REFERENCES public.whatsapp_conversations(id, gym_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_wa_messages_conv_created
  ON public.whatsapp_messages(conversation_id, created_at ASC);

-- 8. Webhook Events (Meta deduplication & audit)
CREATE TABLE IF NOT EXISTS public.webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL DEFAULT 'meta_whatsapp',
  provider_event_id text NOT NULL,
  gym_id uuid REFERENCES public.gyms(id) ON DELETE SET NULL,
  signature_verified boolean NOT NULL,
  payload_json jsonb NOT NULL,
  processing_status text NOT NULL DEFAULT 'received'
    CHECK (processing_status IN ('received', 'processed', 'ignored', 'failed')),
  received_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_webhook_events_provider_event UNIQUE (provider, provider_event_id)
);
