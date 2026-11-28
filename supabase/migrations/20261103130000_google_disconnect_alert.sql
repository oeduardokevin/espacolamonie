-- ============================================================================
-- Alerta quando o Google Agenda desconectar.
--
-- A conexão cai sozinha quando o Google recusa o token de atualização
-- (invalid_grant: senha trocada, acesso revogado, ou app OAuth em modo
-- "Teste", em que o token expira a cada 7 dias). Até agora isso só virava
-- is_connected = false, em silêncio, e os eventos paravam de sincronizar.
--
-- A partir daqui:
--  * push imediato no celular quando a conexão cai (exceto se foi você que
--    clicou em "Desconectar");
--  * lembrete diário às 9h enquanto continuar desconectado;
--  * push de confirmação quando reconectar;
--  * checagem de hora em hora (cron) que testa a conexão de verdade, para
--    descobrir a queda mesmo sem ninguém mexer em contrato/visita.
-- ============================================================================

alter table public.google_settings
  add column if not exists disconnected_at          timestamptz,
  add column if not exists disconnect_reason        text,
  add column if not exists last_check_at            timestamptz,
  add column if not exists last_disconnect_alert_at timestamptz;

comment on column public.google_settings.disconnect_reason is
  'manual = desconectado pelo usuário; qualquer outro valor = queda automática (motivo do Google).';

-- Quem já está desconectado hoje (sem saber o motivo) entra nos lembretes.
update public.google_settings
   set disconnected_at   = coalesce(disconnected_at, updated_at, now()),
       disconnect_reason = coalesce(disconnect_reason, 'desconhecido')
 where is_connected = false
   and connected_at is not null;

-- ─── Gatilho: mudança de estado da conexão ──────────────────────────────────
create or replace function public.tg_google_connection_change()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  -- Caiu
  if old.is_connected and not new.is_connected then
    new.disconnected_at   := now();
    new.disconnect_reason := coalesce(new.disconnect_reason, 'desconhecido');

    if new.disconnect_reason <> 'manual' then
      perform public.notify_push(
        '⚠️ Google Agenda desconectado',
        'Os eventos pararam de ir para a agenda. Toque para reconectar.',
        '/admin/settings?tab=general',
        'google-disconnected'
      );
      new.last_disconnect_alert_at := now();
    end if;

  -- Voltou
  elsif not old.is_connected and new.is_connected then
    if old.disconnect_reason is not null and old.disconnect_reason <> 'manual' then
      perform public.notify_push(
        '✅ Google Agenda reconectado',
        'A sincronização de contratos e visitas voltou a funcionar.',
        '/admin/settings?tab=general',
        'google-disconnected'
      );
    end if;
    new.disconnected_at          := null;
    new.disconnect_reason        := null;
    new.last_disconnect_alert_at := null;
  end if;

  return new;
end;
$$;

drop trigger if exists google_connection_change on public.google_settings;
create trigger google_connection_change
  before update of is_connected on public.google_settings
  for each row
  execute function public.tg_google_connection_change();

-- ─── Lembrete diário enquanto estiver desconectado ──────────────────────────
create or replace function public.send_google_disconnect_reminders()
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  r record;
  dias int;
begin
  for r in
    select id, disconnected_at
      from public.google_settings
     where is_connected = false
       and disconnected_at is not null
       and coalesce(disconnect_reason, '') <> 'manual'
       and (last_disconnect_alert_at is null or last_disconnect_alert_at < now() - interval '20 hours')
  loop
    dias := greatest(1, extract(day from now() - r.disconnected_at)::int);
    perform public.notify_push(
      '⚠️ Google Agenda continua desconectado',
      format('Há %s dia%s sem sincronizar contratos e visitas. Toque para reconectar.', dias, case when dias > 1 then 's' else '' end),
      '/admin/settings?tab=general',
      'google-disconnected'
    );
    update public.google_settings set last_disconnect_alert_at = now() where id = r.id;
  end loop;
end;
$$;

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- 9h (Brasília) todos os dias
select cron.unschedule('google-disconnect-reminder') where exists (select 1 from cron.job where jobname = 'google-disconnect-reminder');
select cron.schedule('google-disconnect-reminder', '0 12 * * *', $$select public.send_google_disconnect_reminders()$$);

-- Checagem da conexão de hora em hora
select cron.unschedule('google-connection-check') where exists (select 1 from cron.job where jobname = 'google-connection-check');
select cron.schedule('google-connection-check', '35 * * * *', $CRON$
  select net.http_post(
    url := 'https://gxescvtfityfwmhaqddd.supabase.co/functions/v1/google-calendar-sync',
    headers := jsonb_build_object('Content-Type','application/json'),
    body := jsonb_build_object('action','check-connection-cron')
  );
$CRON$);
