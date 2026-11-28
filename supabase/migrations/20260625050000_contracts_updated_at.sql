-- Coluna updated_at em contracts para ordenar por "alterações mais recentes".
-- Atualizada automaticamente a cada UPDATE via gatilho.

alter table public.contracts
  add column if not exists updated_at timestamptz not null default now();

-- Backfill inicial usando created_at (antes do gatilho existir, para não sobrescrever).
update public.contracts set updated_at = created_at;

create or replace function public.tg_contracts_set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_contracts_updated_at on public.contracts;
create trigger trg_contracts_updated_at
  before update on public.contracts
  for each row execute function public.tg_contracts_set_updated_at();
