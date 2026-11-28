-- ============================================================================
-- Lembretes automáticos (híbrido, custo zero): 24h antes da VISITA e véspera do
-- EVENTO reservado, o admin recebe uma notificação push com o link do WhatsApp
-- já pronto (1 toque envia ao cliente). Agendado 100% na nuvem via pg_cron.
-- ============================================================================
alter table public.visits    add column if not exists reminder_24h_sent_at timestamptz;
alter table public.contracts add column if not exists event_reminder_24h_sent_at timestamptz;

-- percent-encode UTF-8 (para montar o texto do wa.me com acentos/emojis)
create or replace function public.urlencode(input text)
returns text language sql immutable as $$
  select coalesce(string_agg(
    case
      when ch ~ '^[A-Za-z0-9_.~-]$' then ch
      else (
        select string_agg('%' || upper(lpad(to_hex(get_byte(b, i)), 2, '0')), '')
        from generate_series(0, length(b) - 1) as i
      )
    end, ''), '')
  from (select ch, convert_to(ch, 'UTF8') as b
        from regexp_split_to_table(coalesce(input, ''), '') as ch) s;
$$;

-- resets: se reagendar a visita/evento, permite novo lembrete
create or replace function public.tg_reset_visit_reminder()
returns trigger language plpgsql as $$
begin
  if new.visit_date is distinct from old.visit_date or new.visit_time is distinct from old.visit_time then
    new.reminder_24h_sent_at := null;
  end if;
  return new;
end $$;
drop trigger if exists trg_reset_visit_reminder on public.visits;
create trigger trg_reset_visit_reminder before update on public.visits
  for each row execute function public.tg_reset_visit_reminder();

create or replace function public.tg_reset_event_reminder()
returns trigger language plpgsql as $$
begin
  if new.event_date is distinct from old.event_date then
    new.event_reminder_24h_sent_at := null;
  end if;
  return new;
end $$;
drop trigger if exists trg_reset_event_reminder on public.contracts;
create trigger trg_reset_event_reminder before update on public.contracts
  for each row execute function public.tg_reset_event_reminder();

create or replace function public.send_due_reminders()
returns void language plpgsql security definer set search_path = public, extensions as $$
declare
  r record;
  v_now   timestamptz := now();
  v_local timestamp := (now() at time zone 'America/Sao_Paulo');
  v_digits text; v_wa text; v_msg text;
begin
  -- VISITAS: janela ~24h antes (entre 23h e 24h)
  for r in
    select v.id, v.client_name, v.client_phone, v.visit_date, v.visit_time,
           ((v.visit_date::text || ' ' || v.visit_time)::timestamp at time zone 'America/Sao_Paulo') as visit_ts
    from public.visits v
    where coalesce(v.status, '') not in ('Cancelada', 'Convertida em contrato')
      and v.reminder_24h_sent_at is null
      and coalesce(v.client_phone, '') <> ''
  loop
    if r.visit_ts > v_now + interval '23 hours' and r.visit_ts <= v_now + interval '24 hours' then
      v_msg := 'Olá ' || coalesce(r.client_name, '') || '! Sua visita ao Espaço Lamoniê está agendada para amanhã, '
               || to_char(r.visit_date, 'DD/MM') || ' às ' || left(r.visit_time::text, 5) || '. Podemos confirmar sua presença?';
      v_digits := regexp_replace(coalesce(r.client_phone, ''), '\D', '', 'g');
      v_wa := 'https://wa.me/' || case when length(v_digits) <= 11 then '55' || v_digits else v_digits end || '?text=' || public.urlencode(v_msg);
      perform public.notify_push(
        '🔔 Confirmar visita de amanhã',
        coalesce(r.client_name, 'Cliente') || ' · ' || to_char(r.visit_date, 'DD/MM') || ' às ' || left(r.visit_time::text, 5) || ' · toque para pedir confirmação no WhatsApp',
        v_wa, 'reminder-visit-' || r.id
      );
      update public.visits set reminder_24h_sent_at = now() where id = r.id;
    end if;
  end loop;

  -- EVENTOS: véspera, a partir das 9h local
  if extract(hour from v_local) >= 9 then
    for r in
      select c.id, c.event_date, cl.name as client_name, cl.phone as client_phone
      from public.contracts c join public.clients cl on cl.id = c.client_id
      where c.status not in ('cancelled', 'expired')
        and c.event_reminder_24h_sent_at is null
        and coalesce(cl.phone, '') <> ''
        and c.event_date = (v_local::date + 1)
    loop
      v_msg := 'Olá ' || coalesce(r.client_name, '') || '! Seu evento no Espaço Lamoniê é amanhã, '
               || to_char(r.event_date, 'DD/MM') || '. Está tudo confirmado do seu lado?';
      v_digits := regexp_replace(coalesce(r.client_phone, ''), '\D', '', 'g');
      v_wa := 'https://wa.me/' || case when length(v_digits) <= 11 then '55' || v_digits else v_digits end || '?text=' || public.urlencode(v_msg);
      perform public.notify_push(
        '🔔 Lembrete: evento amanhã',
        coalesce(r.client_name, 'Cliente') || ' · ' || to_char(r.event_date, 'DD/MM') || ' · toque para enviar no WhatsApp',
        v_wa, 'reminder-event-' || r.id
      );
      update public.contracts set event_reminder_24h_sent_at = now() where id = r.id;
    end loop;
  end if;
end;
$$;

-- Agendamento (a cada 30 min) via pg_cron — 100% na nuvem
create extension if not exists pg_cron;
select cron.unschedule('send-due-reminders') where exists (select 1 from cron.job where jobname = 'send-due-reminders');
select cron.schedule('send-due-reminders', '*/30 * * * *', $$select public.send_due_reminders();$$);
