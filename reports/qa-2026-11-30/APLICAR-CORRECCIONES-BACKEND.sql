-- Corrección contrastada con metadatos aportados el 30/11/2026.
-- Conserva imputaciones históricas; excluye pagos anulados del saldo ocupado.
BEGIN;
SET LOCAL lock_timeout = '5s';
DO $guard$ BEGIN
IF md5(replace(pg_get_functiondef('private.can_access_agenda_event(uuid,uuid,uuid,uuid)'::regprocedure), E'\r', '')) <> '3e7e23f4548e53ee255e057735649c8d' THEN RAISE EXCEPTION 'La funcion private.can_access_agenda_event cambio desde la revision; no aplicar'; END IF;
IF md5(replace(pg_get_functiondef('private.validate_payment_allocation()'::regprocedure), E'\r', '')) <> '3e3dc24fe3e487bb6ee1b922d42f1b8e' THEN RAISE EXCEPTION 'La funcion private.validate_payment_allocation cambio desde la revision; no aplicar'; END IF;
IF md5(replace(pg_get_functiondef('public.void_payment(uuid,text)'::regprocedure), E'\r', '')) <> '0c2475831eeaeac486ba81c3c7c12a3c' THEN RAISE EXCEPTION 'La funcion public.void_payment cambio desde la revision; no aplicar'; END IF;
END; $guard$;
CREATE OR REPLACE FUNCTION private.can_access_agenda_event(target_firm_id uuid, target_case_id uuid, target_membership_id uuid, target_created_by uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select private.is_firm_member(target_firm_id) and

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

CREATE OR REPLACE FUNCTION private.protect_agenda_identity()
RETURNS trigger LANGUAGE plpgsql SET search_path TO '' AS $function$
BEGIN
  IF NEW.firm_id IS DISTINCT FROM OLD.firm_id OR NEW.creado_por IS DISTINCT FROM OLD.creado_por OR NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'No se puede cambiar la identidad, firma o creador del evento';
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION private.protect_agenda_identity() FROM PUBLIC;
CREATE TRIGGER protect_agenda_identity BEFORE UPDATE ON public.agenda_events
FOR EACH ROW EXECUTE FUNCTION private.protect_agenda_identity();

ALTER POLICY agenda_events_delete_access ON public.agenda_events USING (private.is_firm_member(firm_id) AND private.firm_is_operational(firm_id) AND (creado_por = auth.uid() OR private.has_firm_role(firm_id, ARRAY['admin']::public.firm_role[])));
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
    and p.estado = 'registrado'::public.payment_status FOR UPDATE;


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
    and fi.firm_id = new.firm_id FOR UPDATE OF fi;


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
  JOIN public.payments active_payment ON active_payment.id = pa.payment_id AND active_payment.firm_id = pa.firm_id AND active_payment.estado = 'registrado'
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
  where p.id = p_payment_id FOR UPDATE;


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

COMMIT;
