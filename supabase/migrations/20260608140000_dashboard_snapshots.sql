-- Monthly snapshot of dashboard headline counts, so the Dashboard can show
-- month-over-month trends (▲▼) on the stat cards.
-- One row per user per month; the current month's row is upserted on each load,
-- previous months stay frozen at their last value within that month.

create table public.dashboard_snapshots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  month text not null,                       -- 'YYYY-MM'
  active_contracts integer not null default 0,
  confirmed integer not null default 0,
  awaiting_payment integer not null default 0,
  future_events integer not null default 0,
  updated_at timestamptz not null default now(),
  unique (user_id, month)
);

alter table public.dashboard_snapshots enable row level security;

create policy "Users can manage own dashboard snapshots"
  on public.dashboard_snapshots for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
