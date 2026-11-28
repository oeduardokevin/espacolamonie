-- Real Web Push: fire server-side notifications on key DB events.
-- The manage-push edge function (verify_jwt = false) exposes action 'send-notification'
-- which encrypts + delivers Web Push to every row in push_subscriptions.
-- These triggers invoke it via pg_net so notifications arrive even with the app closed.

create extension if not exists pg_net with schema extensions;

-- Helper: fire-and-forget POST to the manage-push edge function.
create or replace function public.notify_push(p_title text, p_body text, p_url text, p_tag text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  perform net.http_post(
    url     := 'https://gxescvtfityfwmhaqddd.supabase.co/functions/v1/manage-push',
    headers := jsonb_build_object('Content-Type', 'application/json'),
    body    := jsonb_build_object(
      'action', 'send-notification',
      'title',  p_title,
      'body',   p_body,
      'url',    p_url,
      'tag',    p_tag
    )
  );
end;
$$;

-- ─── Visits ───────────────────────────────────────────────────────────────
create or replace function public.tg_push_visit_insert()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
begin
  perform public.notify_push(
    'Nova Visita Agendada!',
    coalesce(new.client_name, 'Cliente') || ' agendou visita para ' ||
      to_char(new.visit_date, 'DD/MM/YYYY') || ' às ' || left(new.visit_time::text, 5) || 'h.',
    '/admin/visits?visit=' || new.id,
    'visit-booked-' || new.id
  );
  return new;
end;
$$;

create or replace function public.tg_push_visit_confirmed()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
begin
  if new.status = 'Confirmada' and coalesce(old.status, '') <> 'Confirmada' then
    perform public.notify_push(
      'Visita Confirmada!',
      coalesce(new.client_name, 'Cliente') || ' confirmou a visita para ' ||
        to_char(new.visit_date, 'DD/MM/YYYY') || ' às ' || left(new.visit_time::text, 5) || 'h.',
      '/admin/visits?visit=' || new.id,
      'visit-confirmed-' || new.id
    );
  end if;
  return new;
end;
$$;

drop trigger if exists trg_push_visit_insert on public.visits;
create trigger trg_push_visit_insert after insert on public.visits
  for each row execute function public.tg_push_visit_insert();

drop trigger if exists trg_push_visit_confirmed on public.visits;
create trigger trg_push_visit_confirmed after update on public.visits
  for each row execute function public.tg_push_visit_confirmed();

-- ─── Payments ─────────────────────────────────────────────────────────────
create or replace function public.tg_push_payment_insert()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
begin
  perform public.notify_push(
    'Pagamento Recebido!',
    'Pagamento de R$ ' || to_char(new.amount, 'FM999G999G990D00') || ' registrado. ' || coalesce(new.description, ''),
    '/admin/contracts',
    'payment-' || new.id
  );
  return new;
end;
$$;

drop trigger if exists trg_push_payment_insert on public.payments;
create trigger trg_push_payment_insert after insert on public.payments
  for each row execute function public.tg_push_payment_insert();

-- ─── Contract signed ──────────────────────────────────────────────────────
create or replace function public.tg_push_contract_signed()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
begin
  if new.status = 'signed' and coalesce(old.status, '') <> 'signed' then
    perform public.notify_push(
      'Contrato Assinado!',
      coalesce(new.client_name, 'Cliente') || ' assinou o contrato.',
      '/admin/contracts',
      'contract-signed-' || new.contract_id
    );
  end if;
  return new;
end;
$$;

drop trigger if exists trg_push_contract_signed on public.contract_signatures;
create trigger trg_push_contract_signed after update on public.contract_signatures
  for each row execute function public.tg_push_contract_signed();

-- ─── Contract fully paid ──────────────────────────────────────────────────
create or replace function public.tg_push_contract_paid()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
begin
  if new.payment_status = 'paid_full' and coalesce(old.payment_status, '') <> 'paid_full' then
    perform public.notify_push(
      'Pagamento Completo!',
      'Um contrato foi totalmente pago. 🎉',
      '/admin/contracts',
      'contract-paid-' || new.id
    );
  end if;
  return new;
end;
$$;

drop trigger if exists trg_push_contract_paid on public.contracts;
create trigger trg_push_contract_paid after update on public.contracts
  for each row execute function public.tg_push_contract_paid();
