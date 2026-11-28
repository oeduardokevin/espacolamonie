-- Visita técnica: mesma tabela de visitas, com um marcador de tipo e o vínculo
-- com o contrato. Assim o CRM, a agenda e os lembretes continuam funcionando
-- sem duplicar fluxo.
alter table public.visits
  add column if not exists visit_kind text not null default 'padrao',
  add column if not exists contract_id uuid references public.contracts(id) on delete set null;

alter table public.visits drop constraint if exists visits_visit_kind_check;
alter table public.visits
  add constraint visits_visit_kind_check check (visit_kind in ('padrao','tecnica'));

create index if not exists idx_visits_contract_id
  on public.visits (contract_id) where contract_id is not null;

-- Uma visita técnica ativa por contrato. Cancelada não conta, para o cliente
-- poder marcar de novo depois de desistir.
create unique index if not exists uq_visits_tecnica_por_contrato
  on public.visits (contract_id)
  where visit_kind = 'tecnica' and status <> 'Cancelada';

-- Push com título próprio para visita técnica.
create or replace function public.tg_push_visit_insert()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare
  v_evento date;
begin
  if new.visit_kind = 'tecnica' then
    select c.event_date into v_evento from public.contracts c where c.id = new.contract_id;
    perform public.notify_push(
      '🔧 Visita técnica agendada',
      coalesce(new.client_name, 'Cliente')
        || ' · ' || to_char(new.visit_date, 'DD/MM/YYYY') || ' às ' || left(new.visit_time::text, 5) || 'h'
        || case when v_evento is not null then ' · evento em ' || to_char(v_evento, 'DD/MM/YYYY') else '' end,
      '/admin/visits?visit=' || new.id,
      'visit-tecnica-' || new.id
    );
  else
    perform public.notify_push(
      '📅 Nova visita agendada',
      coalesce(new.client_name, 'Cliente')
        || ' · ' || to_char(new.visit_date, 'DD/MM/YYYY') || ' às ' || left(new.visit_time::text, 5) || 'h'
        || case when coalesce(new.event_type_desired, '') <> '' then ' · ' || new.event_type_desired else '' end,
      '/admin/visits?visit=' || new.id,
      'visit-booked-' || new.id
    );
  end if;
  return new;
end;
$function$;
