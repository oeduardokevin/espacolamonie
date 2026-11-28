-- ============================================================================
-- Contract Intake (link global público de contrato)
-- Cria as tabelas de recebimento do formulário público e logs de vínculo.
-- Documentos reaproveitam a tabela `documents` e o bucket `documents` já
-- existentes (mesmo padrão do comprovante de pagamento).
-- ============================================================================

-- ── Submissões do formulário público ────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.contract_intake_submissions (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  protocol           text NOT NULL UNIQUE,
  user_id            uuid REFERENCES auth.users(id) ON DELETE SET NULL,

  -- fluxo
  status             text NOT NULL DEFAULT 'enviado pelo cliente',
  error              text,

  -- dados pessoais
  name               text,
  cpf                text,
  rg                 text,
  birth_date         date,
  phone              text,
  normalized_phone   text,
  email              text,
  cep                text,
  address            text,
  address_street     text,
  address_number     text,
  address_complement text,
  address_neighborhood text,
  address_city       text,
  address_state      text,

  -- dados do evento
  event_type         text,
  event_date         date,
  event_time         text,
  guest_count        integer,
  total_value        numeric,
  deposit_value      numeric,
  uses_pool          boolean DEFAULT false,
  uses_bbq           boolean DEFAULT false,
  uses_gas           boolean DEFAULT false,
  event_notes        text,
  contract_notes     text,

  -- vínculos automáticos
  client_id          uuid,
  visit_id           uuid,
  lead_id            uuid,
  contract_id        uuid,
  lead_origin        text,

  -- validação de documentos / dados brutos
  doc_validation     jsonb DEFAULT '[]'::jsonb,
  payload            jsonb DEFAULT '{}'::jsonb,

  -- edição posterior pelo cliente (token privado)
  edit_token         text,
  edit_token_expires_at timestamptz,
  edit_locked        boolean NOT NULL DEFAULT true,

  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_intake_user            ON public.contract_intake_submissions(user_id);
CREATE INDEX IF NOT EXISTS idx_intake_normalized_phone ON public.contract_intake_submissions(normalized_phone);
CREATE INDEX IF NOT EXISTS idx_intake_status          ON public.contract_intake_submissions(status);
CREATE INDEX IF NOT EXISTS idx_intake_created         ON public.contract_intake_submissions(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_intake_contract        ON public.contract_intake_submissions(contract_id);

-- ── Logs de vínculo/atualização ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.contract_intake_logs (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id uuid NOT NULL REFERENCES public.contract_intake_submissions(id) ON DELETE CASCADE,
  user_id       uuid,
  event         text NOT NULL,
  old_data      jsonb,
  new_data      jsonb,
  source        text NOT NULL DEFAULT 'formulário público de contrato',
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_intake_logs_submission ON public.contract_intake_logs(submission_id);
CREATE INDEX IF NOT EXISTS idx_intake_logs_user       ON public.contract_intake_logs(user_id);

-- ── updated_at trigger ──────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.tg_contract_intake_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_contract_intake_updated_at ON public.contract_intake_submissions;
CREATE TRIGGER trg_contract_intake_updated_at
  BEFORE UPDATE ON public.contract_intake_submissions
  FOR EACH ROW EXECUTE FUNCTION public.tg_contract_intake_updated_at();

-- ============================================================================
-- RLS
-- O formulário público é processado pela edge function `contract-intake` com a
-- service_role key (bypassa RLS). Nenhum acesso público de leitura é permitido:
-- somente o admin autenticado (dono do tenant) enxerga seus próprios envios.
-- ============================================================================
ALTER TABLE public.contract_intake_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contract_intake_logs        ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "intake_select_own" ON public.contract_intake_submissions;
CREATE POLICY "intake_select_own"
  ON public.contract_intake_submissions FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "intake_update_own" ON public.contract_intake_submissions;
CREATE POLICY "intake_update_own"
  ON public.contract_intake_submissions FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "intake_delete_own" ON public.contract_intake_submissions;
CREATE POLICY "intake_delete_own"
  ON public.contract_intake_submissions FOR DELETE
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "intake_logs_select_own" ON public.contract_intake_logs;
CREATE POLICY "intake_logs_select_own"
  ON public.contract_intake_logs FOR SELECT
  USING (auth.uid() = user_id);

-- (Nenhuma policy de INSERT: apenas a service_role — via edge function — insere.)
