alter table public.contracts
  add column if not exists extra_hours integer not null default 0,
  add column if not exists extra_hours_position text;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'contracts_extra_hours_range'
  ) then
    alter table public.contracts
      add constraint contracts_extra_hours_range
      check (extra_hours between 0 and 3)
      not valid;
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'contracts_extra_hours_position_check'
  ) then
    alter table public.contracts
      add constraint contracts_extra_hours_position_check
      check (
        extra_hours = 0
        or extra_hours_position in ('before', 'after')
      )
      not valid;
  end if;
end $$;

update public.contracts
set extra_hours_position = null
where extra_hours = 0;
