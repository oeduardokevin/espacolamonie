-- ============================================================================
-- Correção: o cron de limpeza de eventos órfãos do Google apontava para uma
-- função inexistente (/functions/v1/google-cleanup-orphans) => sempre 404,
-- deixando eventos de contratos excluídos/cancelados presos no Google Agenda.
-- Recriamos apontando para a ação correta em google-calendar-sync e agendamos
-- também a expiração automática de contratos.
-- ============================================================================
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- remove o job quebrado
select cron.unschedule('google-cleanup-orphans') where exists (select 1 from cron.job where jobname = 'google-cleanup-orphans');

-- limpeza de órfãos/cancelados no Google (a cada 3h) — apaga só eventos, nunca contratos
select cron.unschedule('google-orphan-cleanup') where exists (select 1 from cron.job where jobname = 'google-orphan-cleanup');
select cron.schedule('google-orphan-cleanup', '20 */3 * * *', $CRON$
  select net.http_post(
    url := 'https://gxescvtfityfwmhaqddd.supabase.co/functions/v1/google-calendar-sync',
    headers := jsonb_build_object('Content-Type','application/json'),
    body := jsonb_build_object('action','cleanup-orphan-contract-events-cron')
  );
$CRON$);

-- expiração automática de contratos (reserva vencida sem assinatura/sinal), de hora em hora
select cron.unschedule('expire-contracts') where exists (select 1 from cron.job where jobname = 'expire-contracts');
select cron.schedule('expire-contracts', '10 * * * *', $CRON$
  select net.http_post(
    url := 'https://gxescvtfityfwmhaqddd.supabase.co/functions/v1/expire-contracts',
    headers := jsonb_build_object('Content-Type','application/json'),
    body := '{}'::jsonb
  );
$CRON$);
