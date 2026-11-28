-- Enriquece a notificação de contrato assinado com a data do evento.
-- Fonte ÚNICA da notificação (o push duplicado da função sign-contract foi removido).
-- event_date em contract_signatures é TEXT ('YYYY-MM-DD'); usamos guard de regex
-- antes do cast para evitar erro em valores vazios/inválidos.

create or replace function public.tg_push_contract_signed()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
begin
  if new.status = 'signed' and coalesce(old.status, '') <> 'signed' then
    perform public.notify_push(
      'Contrato Assinado!',
      coalesce(new.client_name, 'Cliente') || ' assinou o contrato' ||
        case
          when new.event_date ~ '^\d{4}-\d{2}-\d{2}'
          then ' para ' || to_char(new.event_date::date, 'DD/MM/YYYY')
          else ''
        end || '.',
      '/admin/contracts',
      'contract-signed-' || new.contract_id
    );
  end if;
  return new;
end;
$$;
