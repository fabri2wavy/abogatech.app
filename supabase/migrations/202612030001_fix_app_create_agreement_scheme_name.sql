-- Permite crear múltiples contratos de honorarios en la misma firma sin colisionar
-- con la restricción única compensation_schemes_name_unique (firm_id, nombre).

CREATE OR REPLACE FUNCTION public.app_create_agreement(
  p_firm_id uuid,
  p_data jsonb,
  p_installments jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  a public.fee_agreements;
  i public.fee_installments;
  q jsonb;
  total numeric;
  n integer := 0;
  scheme uuid;
  scheme_name text;
  member uuid;
  entry record;
  payment_id uuid;
  paid jsonb := '{}';
  fund numeric;
  sum_rules numeric;
  currency text;
  net_pct numeric;
  principal uuid;
  gross numeric;
  case_label text;
BEGIN
  IF auth.uid() IS NULL OR NOT private.can_manage_finance(p_firm_id) THEN
    RAISE EXCEPTION 'Acceso financiero denegado';
  END IF;

  SELECT c.numero_caso
  INTO case_label
  FROM public.cases c
  WHERE c.id = (p_data->>'expedienteId')::uuid
    AND c.firm_id = p_firm_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Expediente ajeno a la firma';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.fee_agreements
    WHERE firm_id = p_firm_id
      AND case_id = (p_data->>'expedienteId')::uuid
      AND estado <> 'cancelado'
  ) THEN
    RAISE EXCEPTION 'Este expediente ya tiene contrato';
  END IF;

  total := (p_data->>'montoTotal')::numeric;
  IF total IS NULL OR total <= 0 OR total <> round(total, 2) OR jsonb_typeof(p_installments) <> 'array' OR jsonb_array_length(p_installments) = 0 THEN
    RAISE EXCEPTION 'Contrato o cuotas inválidos';
  END IF;

  IF (SELECT sum((value->>'monto')::numeric) FROM jsonb_array_elements(p_installments)) IS DISTINCT FROM total THEN
    RAISE EXCEPTION 'Las cuotas deben sumar exactamente el contrato';
  END IF;

  currency := CASE p_data->>'moneda' WHEN 'BS' THEN 'BOB' WHEN 'USD' THEN 'USD' ELSE NULL END;
  IF currency IS NULL THEN
    RAISE EXCEPTION 'Moneda no admitida';
  END IF;

  fund := coalesce((p_data->>'porcentajeFondo')::numeric, 0);
  IF fund < 0 OR fund > 71.5 THEN
    RAISE EXCEPTION 'El fondo deja una base de reparto negativa';
  END IF;
  net_pct := 71.5 - fund;

  IF jsonb_typeof(coalesce(p_data->'distribucionAbogados', '[]')) <> 'array' THEN
    RAISE EXCEPTION 'Distribución inválida';
  END IF;
  sum_rules := 0;

  scheme_name := left(
    'Distribución · ' || coalesce(nullif(trim(case_label), ''), p_data->>'expedienteId') || ' · ' || substr(gen_random_uuid()::text, 1, 8),
    120
  );

  INSERT INTO public.compensation_schemes(firm_id, nombre, descripcion, creado_por)
  VALUES (p_firm_id, scheme_name, 'Calculadora heredada: deducciones 28.5%; reparto del neto', auth.uid())
  RETURNING id INTO scheme;

  INSERT INTO public.compensation_rules(firm_id, scheme_id, nombre, recipient_type, recipient_label, calculation_type, valor)
  VALUES (p_firm_id, scheme, 'Deducciones calculadora', 'personalizado', 'Deducciones calculadora heredada', 'porcentaje', 28.5);

  IF fund > 0 THEN
    INSERT INTO public.compensation_rules(firm_id, scheme_id, nombre, recipient_type, calculation_type, valor)
    VALUES (p_firm_id, scheme, 'Firma', 'firma', 'porcentaje', fund);
  END IF;

  FOR entry IN
    SELECT value->>'abogadoId' AS key, value->>'porcentaje' AS value
    FROM jsonb_array_elements(coalesce(p_data->'distribucionAbogados', '[]'))
  LOOP
    IF entry.value IS NULL OR entry.value::numeric < 0 THEN
      RAISE EXCEPTION 'Porcentaje inválido';
    END IF;
    sum_rules := sum_rules + entry.value::numeric;
    IF sum_rules > 100 THEN
      RAISE EXCEPTION 'La distribución supera 100 por ciento';
    END IF;
    gross := net_pct * entry.value::numeric / 100;
    IF gross = 0 THEN
      CONTINUE;
    END IF;
    SELECT id INTO member
    FROM public.firm_memberships
    WHERE firm_id = p_firm_id
      AND user_id = entry.key::uuid
      AND status = 'activo'
      AND role <> 'cliente';
    IF member IS NULL THEN
      RAISE EXCEPTION 'Beneficiario ajeno al equipo';
    END IF;
    INSERT INTO public.compensation_rules(firm_id, scheme_id, nombre, recipient_type, membership_id, calculation_type, valor)
    VALUES (p_firm_id, scheme, 'Miembro', 'miembro', member, 'porcentaje', gross);
  END LOOP;

  IF sum_rules < 100 AND net_pct > 0 THEN
    SELECT cm.membership_id INTO principal
    FROM public.case_members cm
    JOIN public.firm_memberships fm
      ON fm.id = cm.membership_id AND fm.firm_id = cm.firm_id
    WHERE cm.firm_id = p_firm_id
      AND cm.case_id = (p_data->>'expedienteId')::uuid
      AND cm.activo
      AND cm.role = 'responsable'
      AND fm.status = 'activo'
      AND fm.role <> 'cliente'
    LIMIT 1;
    IF principal IS NULL THEN
      RAISE EXCEPTION 'Asigna un responsable al expediente para recibir el remanente';
    END IF;
    INSERT INTO public.compensation_rules(firm_id, scheme_id, nombre, recipient_type, membership_id, calculation_type, valor)
    VALUES (p_firm_id, scheme, 'Remanente responsable', 'miembro', principal, 'porcentaje', net_pct * (100 - sum_rules) / 100);
  END IF;

  INSERT INTO public.fee_agreements(
    firm_id, case_id, compensation_scheme_id, monto_total, moneda, estado,
    creado_por, autorizado_por, autorizado_at
  )
  VALUES (
    p_firm_id,
    (p_data->>'expedienteId')::uuid,
    scheme,
    total,
    currency,
    coalesce((p_data->>'estadoContrato')::public.fee_agreement_status, 'vigente'),
    auth.uid(),
    CASE WHEN (p_data->>'autorizadoAdministracion')::boolean THEN auth.uid() END,
    CASE WHEN (p_data->>'autorizadoAdministracion')::boolean THEN now() END
  )
  RETURNING * INTO a;

  FOR q IN SELECT value FROM jsonb_array_elements(p_installments) LOOP
    n := n + 1;
    IF (q->>'monto')::numeric <= 0 OR (q->>'monto')::numeric <> round((q->>'monto')::numeric, 2) THEN
      RAISE EXCEPTION 'Cuota inválida';
    END IF;
    INSERT INTO public.fee_installments(
      firm_id, agreement_id, numero, descripcion, monto, tipo_vencimiento,
      fecha_vencimiento, hito_vencimiento, estado
    )
    VALUES (
      p_firm_id,
      a.id,
      n,
      q->>'descripcion',
      (q->>'monto')::numeric,
      coalesce((q->>'tipoVencimiento')::public.installment_due_type, 'fecha'),
      nullif(q->>'fechaVencimiento', '')::date,
      nullif(q->>'hitoVencimiento', ''),
      CASE
        WHEN q->>'estado' = 'pagado' THEN 'pendiente'::public.installment_status
        ELSE coalesce((q->>'estado')::public.installment_status, 'pendiente')
      END
    )
    RETURNING * INTO i;

    IF q->>'estado' = 'pagado' THEN
      INSERT INTO public.payments(firm_id, case_id, monto, moneda, metodo, fecha_pago, registrado_por, observaciones)
      VALUES (
        p_firm_id,
        a.case_id,
        i.monto,
        currency,
        'otro',
        coalesce(nullif(q->>'fechaPago', '')::timestamptz, now()),
        auth.uid(),
        'Pago inicial declarado al crear el contrato'
      )
      RETURNING id INTO payment_id;
      INSERT INTO public.payment_allocations(firm_id, payment_id, installment_id, monto)
      VALUES (p_firm_id, payment_id, i.id, i.monto);
      UPDATE public.fee_installments
      SET estado = 'pagado', pagado_at = coalesce(nullif(q->>'fechaPago', '')::timestamptz, now())
      WHERE id = i.id;
      paid := paid || jsonb_build_object(i.id::text, i.monto);
      IF scheme IS NOT NULL THEN
        PERFORM public.generate_payment_distributions(payment_id, a.id);
      END IF;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'agreement', to_jsonb(a),
    'installments', (
      SELECT jsonb_agg(to_jsonb(fi) ORDER BY numero)
      FROM public.fee_installments fi
      WHERE fi.agreement_id = a.id AND fi.firm_id = p_firm_id
    ),
    'paid', paid
  );
END;
$$;

REVOKE ALL ON FUNCTION public.app_create_agreement(uuid, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_create_agreement(uuid, jsonb, jsonb) TO authenticated;
