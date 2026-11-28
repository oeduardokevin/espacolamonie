-- Recurring/fixed monthly expense templates (cartão, internet, luz/CEMIG, água, empréstimo, etc.).
-- A template is launched into the `expenses` table each month (manually or in bulk),
-- which keeps the existing reports/averages working unchanged.

create table public.recurring_expenses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  description text not null,
  category text not null default 'Outros',
  amount numeric not null default 0,           -- valor estimado/padrão
  due_day integer not null default 5,          -- dia do vencimento (1-28)
  payment_method text not null default 'Outro',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.recurring_expenses enable row level security;

create policy "Users can manage own recurring expenses"
  on public.recurring_expenses for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Track which months a template was already launched, to avoid duplicates.
create table public.recurring_expense_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  recurring_id uuid not null references public.recurring_expenses(id) on delete cascade,
  month text not null,                          -- 'YYYY-MM'
  expense_id uuid,
  created_at timestamptz not null default now(),
  unique (recurring_id, month)
);

alter table public.recurring_expense_runs enable row level security;

create policy "Users can manage own recurring runs"
  on public.recurring_expense_runs for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
