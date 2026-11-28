-- ============================================================================
-- Gás do fogão industrial no contrato.
--
-- A cliente pode incluir o gás (R$ 40) já na reserva pelo site, e a dona pode
-- incluir ou tirar no CRM. O valor fica registrado aqui e também somado ao
-- total_value (para sinal, restante e pagamentos baterem sem mudar nada).
-- Rodar uma vez no SQL Editor do Supabase.
-- ============================================================================
alter table public.contracts
  add column if not exists gas_fee numeric(10,2) not null default 0;

comment on column public.contracts.gas_fee is
  'Taxa de gás do fogão industrial incluída no contrato (já somada ao total_value). 0 = não incluída.';
