-- Add finite installments to recurring/fixed expenses.
-- Existing rows remain recurring indefinitely because total_installments is null.

alter table public.recurring_expenses
  add column if not exists total_installments integer,
  add column if not exists paid_installments integer not null default 0,
  add column if not exists first_expense_id uuid references public.expenses(id) on delete set null,
  add column if not exists last_paid_month text;

alter table public.recurring_expenses
  drop constraint if exists recurring_expenses_total_installments_check,
  add constraint recurring_expenses_total_installments_check
    check (total_installments is null or total_installments > 0),
  drop constraint if exists recurring_expenses_paid_installments_check,
  add constraint recurring_expenses_paid_installments_check
    check (
      paid_installments >= 0
      and (total_installments is null or paid_installments <= total_installments)
    ),
  drop constraint if exists recurring_expenses_last_paid_month_check,
  add constraint recurring_expenses_last_paid_month_check
    check (last_paid_month is null or last_paid_month ~ '^\d{4}-(0[1-9]|1[0-2])$');

create or replace function public.pay_recurring_expense(
  p_recurring_id uuid,
  p_month text,
  p_amount numeric
)
returns public.expenses
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_template public.recurring_expenses%rowtype;
  v_expense public.expenses%rowtype;
  v_year integer;
  v_month integer;
  v_due_date date;
  v_installment integer;
  v_description text;
begin
  if p_month !~ '^\d{4}-(0[1-9]|1[0-2])$' then
    raise exception 'Mes invalido';
  end if;

  if p_amount <= 0 then
    raise exception 'O valor deve ser maior que zero';
  end if;

  select *
    into v_template
    from public.recurring_expenses
   where id = p_recurring_id
     and user_id = auth.uid()
   for update;

  if not found then
    raise exception 'Despesa fixa nao encontrada';
  end if;

  if not v_template.active then
    raise exception 'Esta despesa fixa esta encerrada';
  end if;

  if exists (
    select 1
      from public.recurring_expense_runs
     where recurring_id = p_recurring_id
       and month = p_month
  ) then
    raise exception 'Esta despesa ja foi paga neste mes';
  end if;

  if v_template.last_paid_month is not null
     and p_month <> to_char((v_template.last_paid_month || '-01')::date + interval '1 month', 'YYYY-MM') then
    raise exception 'O proximo pagamento deve ser no mes seguinte';
  end if;

  if v_template.total_installments is not null
     and v_template.paid_installments >= v_template.total_installments then
    raise exception 'Todas as parcelas ja foram pagas';
  end if;

  v_year := split_part(p_month, '-', 1)::integer;
  v_month := split_part(p_month, '-', 2)::integer;
  v_due_date := make_date(
    v_year,
    v_month,
    least(v_template.due_day, extract(day from (make_date(v_year, v_month, 1) + interval '1 month - 1 day'))::integer)
  );
  v_installment := v_template.paid_installments + 1;
  v_description := case
    when v_template.total_installments is null then v_template.description
    else format('%s (%s/%s)', v_template.description, v_installment, v_template.total_installments)
  end;

  insert into public.expenses (
    user_id, description, category, amount, date, due_date, payment_method,
    is_fixed, paid, paid_date, parent_expense_id, installment_number, total_installments
  )
  values (
    auth.uid(), v_description, v_template.category, p_amount, v_due_date, v_due_date,
    v_template.payment_method, true, true, current_date,
    case when v_installment > 1 then v_template.first_expense_id else null end,
    case when v_template.total_installments is not null then v_installment else null end,
    v_template.total_installments
  )
  returning * into v_expense;

  insert into public.recurring_expense_runs (user_id, recurring_id, month, expense_id)
  values (auth.uid(), p_recurring_id, p_month, v_expense.id);

  update public.recurring_expenses
     set paid_installments = v_installment,
         first_expense_id = case when v_installment = 1 then v_expense.id else first_expense_id end,
         last_paid_month = p_month,
         active = case
           when total_installments is not null and v_installment >= total_installments then false
           else active
         end,
         updated_at = now()
   where id = p_recurring_id;

  return v_expense;
end;
$$;
