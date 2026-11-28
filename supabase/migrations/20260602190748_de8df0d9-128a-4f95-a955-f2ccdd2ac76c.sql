-- Add Day Use support to contracts
ALTER TABLE public.contracts ADD COLUMN IF NOT EXISTS is_day_use BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS idx_contracts_is_day_use ON public.contracts(is_day_use) WHERE is_day_use = true;

-- Settings table for Day Use configuration (value, slots, items included, etc.)
CREATE TABLE IF NOT EXISTS public.day_use_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE,
  price NUMERIC NOT NULL DEFAULT 380,
  max_guests INTEGER NOT NULL DEFAULT 40,
  allowed_weekdays INTEGER[] NOT NULL DEFAULT ARRAY[2,3,4], -- ter, qua, qui (0=dom)
  time_slots TEXT[] NOT NULL DEFAULT ARRAY['08:00 às 20:00','09:00 às 21:00','10:00 às 22:00','11:00 às 23:00'],
  included_items TEXT NOT NULL DEFAULT '- Acesso à piscina
- Churrasqueira e bancada gourmet
- Banheiros com chuveiro
- Salão coberto com mesas e cadeiras
- Área verde com gramado
- Iluminação cênica',
  contract_template TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT ON public.day_use_settings TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.day_use_settings TO authenticated;
GRANT ALL ON public.day_use_settings TO service_role;

ALTER TABLE public.day_use_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "day_use_settings public read" ON public.day_use_settings FOR SELECT USING (true);
CREATE POLICY "day_use_settings owner insert" ON public.day_use_settings FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "day_use_settings owner update" ON public.day_use_settings FOR UPDATE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "day_use_settings owner delete" ON public.day_use_settings FOR DELETE TO authenticated USING (auth.uid() = user_id);

CREATE TRIGGER update_day_use_settings_updated_at
BEFORE UPDATE ON public.day_use_settings
FOR EACH ROW EXECUTE FUNCTION public.update_google_settings_updated_at();