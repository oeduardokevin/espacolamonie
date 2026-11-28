-- ============================================================================
-- Lembretes de VISITAS movidos para um lote de terça e quinta às 10:00 (BRT):
-- dispara uma notificação por visita do dia, em ordem de horário.
-- send_due_reminders passa a cuidar só dos EVENTOS (véspera).
-- ============================================================================
create or replace function public.send_due_reminders()
returns void language plpgsql security definer set search_path = public, extensions as $$
declare
  r record;
  v_local timestamp := (now() at time zone 'America/Sao_Paulo');
  v_digits text; v_wa text; v_msg text;
begin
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

create or replace function public.send_visit_day_reminders()
returns void language plpgsql security definer set search_path = public, extensions as $$
declare
  r record; v_digits text; v_wa text; v_msg text;
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  for r in
    select v.id, v.client_name, v.client_phone, v.visit_date, v.visit_time
    from public.visits v
    where v.visit_date = v_today
      and coalesce(v.status, '') not in ('Cancelada', 'Convertida em contrato')
      and v.reminder_24h_sent_at is null
      and coalesce(v.client_phone, '') <> ''
    order by v.visit_time asc
  loop
    v_msg := 'Olá ' || coalesce(r.client_name, '') || '! Sua visita ao Espaço Lamoniê está agendada para hoje, '
             || to_char(r.visit_date, 'DD/MM') || ' às ' || left(r.visit_time::text, 5) || '. Podemos confirmar sua presença?';
    v_digits := regexp_replace(coalesce(r.client_phone, ''), '\D', '', 'g');
    v_wa := 'https://wa.me/' || case when length(v_digits) <= 11 then '55' || v_digits else v_digits end || '?text=' || public.urlencode(v_msg);
    perform public.notify_push(
      '🔔 Confirmar visita de hoje',
      coalesce(r.client_name, 'Cliente') || ' · hoje às ' || left(r.visit_time::text, 5) || ' · toque para pedir confirmação no WhatsApp',
      v_wa, 'reminder-visit-' || r.id
    );
    update public.visits set reminder_24h_sent_at = now() where id = r.id;
  end loop;
end;
$$;

-- terça(2) e quinta(4) às 10:00 BRT = 13:00 UTC (Brasil sem horário de verão)
select cron.unschedule('send-visit-day-reminders') where exists (select 1 from cron.job where jobname = 'send-visit-day-reminders');
select cron.schedule('send-visit-day-reminders', '0 13 * * 2,4', $$select public.send_visit_day_reminders();$$);
