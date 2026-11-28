-- ============================================================================
-- Notificações (Web Push / PWA): novo gatilho ao confeccionar contrato +
-- textos mais bonitos, detalhados e com deep-link para acesso rápido.
-- Fonte única: todos os pushes passam por public.notify_push -> manage-push.
-- ============================================================================

-- ─── Contrato criado (qualquer origem: admin, público, link de intake) ──────
create or replace function public.tg_push_contract_insert()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
declare
  v_client text;
begin
  -- Evita duplicidade: reservas de evento pelo site público já notificam na própria função.
  if coalesce(new.source, '') like 'Evento público%' then
    return new;
  end if;
  select coalesce(name, 'Cliente') into v_client from public.clients where id = new.client_id;
  perform public.notify_push(
    '📄 Novo contrato criado',
    coalesce(v_client, 'Cliente')
      || ' · ' || coalesce(nullif(new.event_type, ''), 'Evento')
      || case when new.event_date is not null then ' · ' || to_char(new.event_date, 'DD/MM/YYYY') else '' end
      || case when coalesce(new.total_value, 0) > 0 then ' · R$ ' || to_char(new.total_value, 'FM999G999G990D00') else '' end,
    '/admin/contracts?highlight=' || new.id,
    'contract-created-' || new.id
  );
  return new;
end;
$$;

drop trigger if exists trg_push_contract_insert on public.contracts;
create trigger trg_push_contract_insert after insert on public.contracts
  for each row execute function public.tg_push_contract_insert();

-- ─── Visita agendada (mais detalhe + tipo de evento) ────────────────────────
create or replace function public.tg_push_visit_insert()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
begin
  perform public.notify_push(
    '📅 Nova visita agendada',
    coalesce(new.client_name, 'Cliente')
      || ' · ' || to_char(new.visit_date, 'DD/MM/YYYY') || ' às ' || left(new.visit_time::text, 5) || 'h'
      || case when coalesce(new.event_type_desired, '') <> '' then ' · ' || new.event_type_desired else '' end,
    '/admin/visits?visit=' || new.id,
    'visit-booked-' || new.id
  );
  return new;
end;
$$;

-- ─── Visita confirmada ──────────────────────────────────────────────────────
create or replace function public.tg_push_visit_confirmed()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
begin
  if new.status = 'Confirmada' and coalesce(old.status, '') <> 'Confirmada' then
    perform public.notify_push(
      '✅ Visita confirmada',
      coalesce(new.client_name, 'Cliente') || ' confirmou · '
        || to_char(new.visit_date, 'DD/MM/YYYY') || ' às ' || left(new.visit_time::text, 5) || 'h',
      '/admin/visits?visit=' || new.id,
      'visit-confirmed-' || new.id
    );
  end if;
  return new;
end;
$$;

-- ─── Pagamento recebido ─────────────────────────────────────────────────────
create or replace function public.tg_push_payment_insert()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
begin
  perform public.notify_push(
    '💰 Pagamento recebido',
    'R$ ' || to_char(new.amount, 'FM999G999G990D00')
      || case when coalesce(new.description, '') <> '' then ' · ' || new.description else '' end,
    '/admin/contracts',
    'payment-' || new.id
  );
  return new;
end;
$$;

-- ─── Contrato assinado (com data do evento + deep-link) ─────────────────────
create or replace function public.tg_push_contract_signed()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
begin
  if new.status = 'signed' and coalesce(old.status, '') <> 'signed' then
    perform public.notify_push(
      '✍️ Contrato assinado',
      coalesce(new.client_name, 'Cliente') || ' assinou'
        || case
             when new.event_date ~ '^\d{4}-\d{2}-\d{2}'
             then ' · evento ' || to_char(new.event_date::date, 'DD/MM/YYYY')
             else ''
           end,
      '/admin/contracts?highlight=' || new.contract_id,
      'contract-signed-' || new.contract_id
    );
  end if;
  return new;
end;
$$;

-- ─── Contrato totalmente pago (com nome do cliente + deep-link) ─────────────
create or replace function public.tg_push_contract_paid()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
declare
  v_client text;
begin
  if new.payment_status = 'paid_full' and coalesce(old.payment_status, '') <> 'paid_full' then
    select coalesce(name, 'Cliente') into v_client from public.clients where id = new.client_id;
    perform public.notify_push(
      '🎉 Contrato quitado',
      coalesce(v_client, 'Um contrato') || ' pagou tudo'
        || case when new.event_date is not null then ' · evento ' || to_char(new.event_date, 'DD/MM/YYYY') else '' end,
      '/admin/contracts?highlight=' || new.id,
      'contract-paid-' || new.id
    );
  end if;
  return new;
end;
$$;
