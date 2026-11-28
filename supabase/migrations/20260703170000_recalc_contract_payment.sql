-- ============================================================================
-- Fonte única da verdade: sempre que um pagamento é inserido/editado/excluído,
-- o contrato tem remaining_value e payment_status recalculados a partir da
-- SOMA real dos pagamentos. Elimina inconsistências (ex.: pagou o restante mas
-- o contrato continuou "deposit_paid") causadas por corridas no front-end.
-- ============================================================================
create or replace function public.tg_recalc_contract_payment()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_contract uuid;
  v_total    numeric;
  v_paid     numeric;
  v_remaining numeric;
  v_status   text;
begin
  v_contract := coalesce(new.contract_id, old.contract_id);
  if v_contract is null then return coalesce(new, old); end if;

  select total_value into v_total from public.contracts where id = v_contract;
  if v_total is null then return coalesce(new, old); end if;

  select coalesce(sum(amount), 0) into v_paid from public.payments where contract_id = v_contract;
  v_remaining := greatest(0, v_total - v_paid);

  if v_total > 0 and v_paid >= v_total then v_status := 'paid_full';
  elsif v_paid > 0 then v_status := 'deposit_paid';
  else v_status := 'pending';
  end if;

  update public.contracts
     set remaining_value = v_remaining,
         payment_status  = v_status
   where id = v_contract
     and status not in ('cancelled', 'expired')
     and (remaining_value is distinct from v_remaining
          or payment_status is distinct from v_status);

  -- Avanço automático de etapa: contrato ASSINADO + sinal pago => CONFIRMADO.
  if v_paid > 0 then
    update public.contracts set status = 'confirmed'
     where id = v_contract and status = 'signed';
  end if;

  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_recalc_contract_payment on public.payments;
create trigger trg_recalc_contract_payment
  after insert or update or delete on public.payments
  for each row execute function public.tg_recalc_contract_payment();
