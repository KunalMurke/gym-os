-- Prevent deleting a member who has dependent memberships, obligations, or payment history
CREATE OR REPLACE FUNCTION public.prevent_member_delete_with_history()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.payments WHERE member_id = OLD.id)
     OR EXISTS (SELECT 1 FROM public.payment_obligations WHERE member_id = OLD.id)
     OR EXISTS (SELECT 1 FROM public.memberships WHERE member_id = OLD.id) THEN
    RAISE EXCEPTION 'Cannot delete member with existing membership or financial history. Archive the member instead.';
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_member_delete_with_history ON public.members;
CREATE TRIGGER trg_prevent_member_delete_with_history
  BEFORE DELETE ON public.members
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_member_delete_with_history();
