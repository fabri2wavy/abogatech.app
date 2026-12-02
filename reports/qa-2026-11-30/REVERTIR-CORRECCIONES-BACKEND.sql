-- Reversión exclusiva de este cambio. Restaura los defectos anteriores.
BEGIN;
CREATE OR REPLACE FUNCTION private.can_access_agenda_event(target_firm_id uuid, target_case_id uuid, target_membership_id uuid, target_created_by uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select

    private.firm_is_operational(
      target_firm_id
    )

    and

    (

      private.has_firm_role_raw(
        target_firm_id,
        array[
          'admin',
          'asociado_senior'
        ]::public.firm_role[]
      )

      or

      target_created_by = auth.uid()

      or

      exists (

        select 1

        from public.firm_memberships fm

        where fm.id = target_membership_id

          and fm.firm_id = target_firm_id

          and fm.user_id = auth.uid()

          and fm.status =
            'activo'::public.membership_status
      )

      or

      (
        target_case_id is not null

        and

        private.can_access_case(
          target_firm_id,
          target_case_id
        )
      )

    );
$function$;

CREATE OR REPLACE FUNCTION private.validate_payment_allocation()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_payment_amount numeric(18,2);
  v_payment_currency varchar(3);
  v_payment_case uuid;

  v_installment_amount numeric(18,2);
  v_installment_status public.installment_status;

  v_agreement_currency varchar(3);
  v_agreement_case uuid;

  v_payment_allocated numeric(18,2);
  v_installment_allocated numeric(18,2);
begin

  select
    p.monto,
    p.moneda,
    p.case_id
  into
    v_payment_amount,
    v_payment_currency,
    v_payment_case
  from public.payments p
  where p.id = new.payment_id
    and p.firm_id = new.firm_id
    and p.estado = 'registrado'::public.payment_status;


  if v_payment_amount is null then
    raise exception
      'Pago registrado no encontrado';
  end if;


  select
    fi.monto,
    fi.estado,
    fa.moneda,
    fa.case_id
  into
    v_installment_amount,
    v_installment_status,
    v_agreement_currency,
    v_agreement_case
  from public.fee_installments fi
  join public.fee_agreements fa
    on fa.id = fi.agreement_id
   and fa.firm_id = fi.firm_id
  where fi.id = new.installment_id
    and fi.firm_id = new.firm_id;


  if v_installment_amount is null then
    raise exception
      'Cuota no encontrada';
  end if;


  if v_installment_status = 'cancelado'::public.installment_status then
    raise exception
      'No se puede aplicar un pago a una cuota cancelada';
  end if;


  if v_payment_case is distinct from v_agreement_case then
    raise exception
      'El pago y la cuota pertenecen a expedientes distintos';
  end if;


  if v_payment_currency is distinct from v_agreement_currency then
    raise exception
      'La moneda del pago no coincide con la del contrato';
  end if;


  select coalesce(sum(pa.monto), 0)
  into v_payment_allocated
  from public.payment_allocations pa
  where pa.payment_id = new.payment_id
    and pa.id <> new.id;


  if v_payment_allocated + new.monto > v_payment_amount then
    raise exception
      'Las aplicaciones superan el monto del pago';
  end if;


  select coalesce(sum(pa.monto), 0)
  into v_installment_allocated
  from public.payment_allocations pa
  where pa.installment_id = new.installment_id
    and pa.id <> new.id;


  if v_installment_allocated + new.monto > v_installment_amount then
    raise exception
      'La cuota recibiría más dinero que su monto';
  end if;


  return new;

end;
$function$;

CREATE OR REPLACE FUNCTION public.void_payment(p_payment_id uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_firm_id uuid;
  v_status public.payment_status;
begin

  select
    p.firm_id,
    p.estado
  into
    v_firm_id,
    v_status
  from public.payments p
  where p.id = p_payment_id;


  if v_firm_id is null then
    raise exception
      'Pago no encontrado';
  end if;


  if not private.can_manage_finance(v_firm_id) then
    raise exception
      'No tienes permisos financieros';
  end if;


  if v_status = 'anulado' then
    raise exception
      'El pago ya está anulado';
  end if;


  if trim(coalesce(p_reason, '')) = '' then
    raise exception
      'Debes indicar el motivo de anulación';
  end if;


  -- ----------------------------------------------------------
  -- Anular distribuciones existentes
  -- ----------------------------------------------------------

  update public.payment_distributions
  set
    estado = 'anulado',
    updated_at = now()
  where payment_id = p_payment_id
    and estado <> 'anulado';


  -- ----------------------------------------------------------
  -- Anular pago
  -- ----------------------------------------------------------

  update public.payments
  set
    estado = 'anulado',
    anulado_por = auth.uid(),
    anulado_at = now(),
    observaciones =
      concat_ws(
        E'\n',
        observaciones,
        'ANULACIÓN: ' || trim(p_reason)
      ),
    updated_at = now()
  where id = p_payment_id;

end;
$function$;

ALTER POLICY agenda_events_delete_access ON public.agenda_events USING (((creado_por = ( SELECT auth.uid() AS uid)) OR ( SELECT private.has_firm_role(agenda_events.firm_id, ARRAY['admin'::firm_role]) AS has_firm_role)));
DROP TRIGGER IF EXISTS protect_agenda_identity ON public.agenda_events;
DROP FUNCTION IF EXISTS private.protect_agenda_identity();
COMMIT;
