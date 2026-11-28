-- 1) Lock down public budgets/budget_items: drop overly-permissive anon read policies
DROP POLICY IF EXISTS "Public can read budgets by token" ON public.budgets;
DROP POLICY IF EXISTS "Public can read budget items" ON public.budget_items;

-- 2) Provide token-scoped public access via SECURITY DEFINER RPCs
CREATE OR REPLACE FUNCTION public.get_budget_by_token(p_token text)
RETURNS TABLE (
  id uuid,
  client_name text,
  client_phone text,
  event_type text,
  event_date date,
  guest_count integer,
  notes text,
  status text,
  global_percentage numeric,
  deposit_value numeric,
  subtotal numeric,
  additional_total numeric,
  final_total numeric,
  public_token text,
  created_at timestamptz,
  updated_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT b.id, b.client_name, b.client_phone, b.event_type, b.event_date,
         b.guest_count, b.notes, b.status, b.global_percentage, b.deposit_value,
         b.subtotal, b.additional_total, b.final_total, b.public_token,
         b.created_at, b.updated_at
  FROM public.budgets b
  WHERE b.public_token = p_token
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.get_budget_items_by_token(p_token text)
RETURNS TABLE (
  id uuid,
  budget_id uuid,
  name text,
  quantity numeric,
  unit_label text,
  final_value numeric,
  category text,
  sort_order integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT i.id, i.budget_id, i.name, i.quantity, i.unit_label, i.final_value, i.category, i.sort_order
  FROM public.budget_items i
  JOIN public.budgets b ON b.id = i.budget_id
  WHERE b.public_token = p_token
  ORDER BY i.sort_order;
$$;

GRANT EXECUTE ON FUNCTION public.get_budget_by_token(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_budget_items_by_token(text) TO anon, authenticated;

-- 3) Restrict Realtime channel subscriptions to authenticated users only.
-- Without policies on realtime.messages, broadcast/presence channels can be opened by anyone.
-- postgres_changes still respects underlying-table RLS, so user data remains scoped.
ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can read realtime messages" ON realtime.messages;
CREATE POLICY "Authenticated users can read realtime messages"
  ON realtime.messages FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Authenticated users can write realtime messages" ON realtime.messages;
CREATE POLICY "Authenticated users can write realtime messages"
  ON realtime.messages FOR INSERT
  TO authenticated
  WITH CHECK (true);