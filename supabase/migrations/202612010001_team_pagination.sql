-- Consulta paginada bajo RLS. No lee auth.users ni expone correos de otras cuentas.
BEGIN;
CREATE OR REPLACE FUNCTION public.app_list_team(
  p_firm_id uuid, p_search text DEFAULT '', p_page integer DEFAULT 1, p_size integer DEFAULT 25
) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $function$
DECLARE result jsonb;
BEGIN
  IF NOT coalesce(private.is_firm_member(p_firm_id), false)
     OR NOT coalesce(private.firm_is_operational(p_firm_id), false)
     OR NOT coalesce(private.has_firm_role_raw(p_firm_id, ARRAY['admin']::public.firm_role[]), false) THEN
    RAISE EXCEPTION 'No tienes permiso para consultar este equipo.' USING ERRCODE = '42501';
  END IF;
  IF p_page IS NULL OR p_page < 1 OR p_page > 1000000 OR p_size IS NULL OR p_size < 1 OR p_size > 100
     OR length(coalesce(p_search, '')) > 120 THEN
    RAISE EXCEPTION 'La página o la búsqueda no es válida.' USING ERRCODE = '22023';
  END IF;
  WITH matches AS (
    SELECT m.id AS membership_id, m.user_id AS id, m.role,
      coalesce(p.nombres, '') AS nombres, coalesce(p.apellido_paterno, '') AS apellido_paterno,
      coalesce(p.apellido_materno, '') AS apellido_materno, p.telefono,
      coalesce(d.cargo, '') AS cargo, d.especialidad, coalesce(d.estado_laboral::text, 'activo') AS estado_laboral
    FROM public.firm_memberships m
    LEFT JOIN public.profiles p ON p.id = m.user_id
    LEFT JOIN public.firm_member_details d ON d.firm_id = m.firm_id AND d.user_id = m.user_id
    WHERE m.firm_id = p_firm_id AND m.status = 'activo' AND m.role <> 'cliente'
      AND NOT EXISTS (
        SELECT 1 FROM unnest(regexp_split_to_array(lower(trim(coalesce(p_search, ''))), '\s+')) term
        WHERE term <> '' AND strpos(lower(concat_ws(' ', p.nombres, p.apellido_paterno, p.apellido_materno, d.cargo, d.especialidad)), term) = 0
      )
  ), page_rows AS (
    SELECT * FROM matches ORDER BY apellido_paterno, nombres, id
    LIMIT p_size OFFSET ((p_page::bigint - 1) * p_size)
  )
  SELECT jsonb_build_object('total', (SELECT count(*) FROM matches),
    'miembros', coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.apellido_paterno, r.nombres, r.id) FROM page_rows r), '[]'::jsonb))
  INTO result;
  RETURN result;
END;
$function$;
REVOKE ALL ON FUNCTION public.app_list_team(uuid,text,integer,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_list_team(uuid,text,integer,integer) TO authenticated;
COMMIT;
