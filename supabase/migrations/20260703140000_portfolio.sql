-- ============================================================================
-- Portfólio público (mídias, configurações, depoimentos, FAQ, Instagram)
-- Bucket público `portfolio` para mídias visíveis. Conteúdo privado (CRM)
-- continua no bucket `documents`.
-- ============================================================================

-- ── Configurações do portfólio (1 linha por tenant) ─────────────────────────
CREATE TABLE IF NOT EXISTS public.portfolio_settings (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  headline       text DEFAULT 'Abraçando sonhos, transformando momentos',
  subheadline    text DEFAULT 'Espaço de festas e eventos',
  hero_path      text,
  hero_type      text DEFAULT 'image',   -- image | video
  whatsapp       text DEFAULT '5531997111502',
  instagram_handle text,
  instagram_url  text,
  show_instagram boolean DEFAULT true,
  address        text,
  maps_url       text,
  values_text    text,
  diferenciais   jsonb DEFAULT '[]'::jsonb,
  estrutura      jsonb DEFAULT '[]'::jsonb,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id)
);

-- ── Mídias (fotos/vídeos) ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.portfolio_media (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title          text,
  description    text,
  category       text NOT NULL DEFAULT 'Decorações e detalhes',
  media_type     text NOT NULL DEFAULT 'photo',  -- photo | video
  file_path      text NOT NULL,
  thumb_path     text,
  featured       boolean NOT NULL DEFAULT false,
  visible        boolean NOT NULL DEFAULT true,
  sort_order     integer NOT NULL DEFAULT 0,
  ai_suggested_category text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_pmedia_user     ON public.portfolio_media(user_id);
CREATE INDEX IF NOT EXISTS idx_pmedia_category ON public.portfolio_media(category);
CREATE INDEX IF NOT EXISTS idx_pmedia_visible  ON public.portfolio_media(visible);
CREATE INDEX IF NOT EXISTS idx_pmedia_order    ON public.portfolio_media(sort_order);

-- ── Depoimentos ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.portfolio_testimonials (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  author     text NOT NULL,
  text       text NOT NULL,
  rating     integer DEFAULT 5,
  visible    boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ── FAQ ─────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.portfolio_faqs (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  question   text NOT NULL,
  answer     text NOT NULL,
  visible    boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ── Posts do Instagram (fallback manual / embed) ────────────────────────────
CREATE TABLE IF NOT EXISTS public.portfolio_instagram_posts (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  url        text NOT NULL,
  thumb_url  text,
  caption    text,
  post_type  text DEFAULT 'post',  -- post | reel
  visible    boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ── updated_at trigger reuse ────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.tg_portfolio_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;

DROP TRIGGER IF EXISTS trg_psettings_updated ON public.portfolio_settings;
CREATE TRIGGER trg_psettings_updated BEFORE UPDATE ON public.portfolio_settings
  FOR EACH ROW EXECUTE FUNCTION public.tg_portfolio_updated_at();
DROP TRIGGER IF EXISTS trg_pmedia_updated ON public.portfolio_media;
CREATE TRIGGER trg_pmedia_updated BEFORE UPDATE ON public.portfolio_media
  FOR EACH ROW EXECUTE FUNCTION public.tg_portfolio_updated_at();

-- ============================================================================
-- Storage bucket público para mídias do portfólio
-- ============================================================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('portfolio', 'portfolio', true)
ON CONFLICT (id) DO NOTHING;

-- Leitura pública das mídias
DROP POLICY IF EXISTS "portfolio_public_read" ON storage.objects;
CREATE POLICY "portfolio_public_read" ON storage.objects FOR SELECT
  USING (bucket_id = 'portfolio');
-- Upload/edição/exclusão apenas pelo dono (pasta = uid)
DROP POLICY IF EXISTS "portfolio_owner_insert" ON storage.objects;
CREATE POLICY "portfolio_owner_insert" ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'portfolio' AND auth.uid()::text = (storage.foldername(name))[1]);
DROP POLICY IF EXISTS "portfolio_owner_update" ON storage.objects;
CREATE POLICY "portfolio_owner_update" ON storage.objects FOR UPDATE
  USING (bucket_id = 'portfolio' AND auth.uid()::text = (storage.foldername(name))[1]);
DROP POLICY IF EXISTS "portfolio_owner_delete" ON storage.objects;
CREATE POLICY "portfolio_owner_delete" ON storage.objects FOR DELETE
  USING (bucket_id = 'portfolio' AND auth.uid()::text = (storage.foldername(name))[1]);

-- ============================================================================
-- RLS: leitura pública do conteúdo VISÍVEL; escrita apenas do dono.
-- ============================================================================
ALTER TABLE public.portfolio_settings          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.portfolio_media             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.portfolio_testimonials      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.portfolio_faqs              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.portfolio_instagram_posts   ENABLE ROW LEVEL SECURITY;

-- settings: leitura pública total, escrita do dono
DROP POLICY IF EXISTS "psettings_public_read" ON public.portfolio_settings;
CREATE POLICY "psettings_public_read" ON public.portfolio_settings FOR SELECT USING (true);
DROP POLICY IF EXISTS "psettings_owner_write" ON public.portfolio_settings;
CREATE POLICY "psettings_owner_write" ON public.portfolio_settings FOR ALL
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- helper macro por tabela (media/testimonials/faqs/instagram)
DROP POLICY IF EXISTS "pmedia_public_read" ON public.portfolio_media;
CREATE POLICY "pmedia_public_read" ON public.portfolio_media FOR SELECT
  USING (visible = true OR auth.uid() = user_id);
DROP POLICY IF EXISTS "pmedia_owner_write" ON public.portfolio_media;
CREATE POLICY "pmedia_owner_write" ON public.portfolio_media FOR ALL
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "ptest_public_read" ON public.portfolio_testimonials;
CREATE POLICY "ptest_public_read" ON public.portfolio_testimonials FOR SELECT
  USING (visible = true OR auth.uid() = user_id);
DROP POLICY IF EXISTS "ptest_owner_write" ON public.portfolio_testimonials;
CREATE POLICY "ptest_owner_write" ON public.portfolio_testimonials FOR ALL
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "pfaq_public_read" ON public.portfolio_faqs;
CREATE POLICY "pfaq_public_read" ON public.portfolio_faqs FOR SELECT
  USING (visible = true OR auth.uid() = user_id);
DROP POLICY IF EXISTS "pfaq_owner_write" ON public.portfolio_faqs;
CREATE POLICY "pfaq_owner_write" ON public.portfolio_faqs FOR ALL
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "pig_public_read" ON public.portfolio_instagram_posts;
CREATE POLICY "pig_public_read" ON public.portfolio_instagram_posts FOR SELECT
  USING (visible = true OR auth.uid() = user_id);
DROP POLICY IF EXISTS "pig_owner_write" ON public.portfolio_instagram_posts;
CREATE POLICY "pig_owner_write" ON public.portfolio_instagram_posts FOR ALL
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
