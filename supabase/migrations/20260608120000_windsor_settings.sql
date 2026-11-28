-- Persist Windsor.ai API key per user so it survives mobile localStorage eviction.
CREATE TABLE public.windsor_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE,
  api_key text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.windsor_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can manage own windsor settings"
  ON public.windsor_settings FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
