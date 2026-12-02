-- Solo lectura de definiciones y permisos. No invoca funciones de la aplicacion.
WITH requeridas(esquema, nombre) AS (
  VALUES
    ('private', 'can_access_agenda_event'),
    ('private', 'can_access_case'),
    ('private', 'has_firm_role'),
    ('private', 'has_firm_role_raw'),
    ('private', 'is_firm_member'),
    ('private', 'firm_is_operational'),
    ('private', 'can_manage_finance'),
    ('private', 'audit_row_change'),
    ('private', 'validate_payment_allocation'),
    ('private', 'protect_payment_allocations'),
    ('public', 'generate_payment_distributions'),
    ('public', 'void_payment'),
    ('public', 'app_create_agreement')
), funciones AS (
  SELECT p.*, n.nspname AS esquema
  FROM pg_catalog.pg_proc p
  JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname IN ('public', 'private')
    AND p.prokind IN ('f', 'p')
    AND (
      EXISTS (SELECT 1 FROM requeridas r
              WHERE r.esquema = n.nspname AND r.nombre = p.proname)
      OR p.proname ~* '(payment|allocation|distribution|pago|imputacion)'
      OR p.prosrc ~* '(payments|payment_allocations|payment_distributions|fee_installments)'
      OR p.oid IN (
        SELECT t.tgfoid FROM pg_catalog.pg_trigger t
        JOIN pg_catalog.pg_class c ON c.oid = t.tgrelid
        JOIN pg_catalog.pg_namespace s ON s.oid = c.relnamespace
        WHERE s.nspname = 'public' AND NOT t.tgisinternal
          AND c.relname IN (
            'agenda_events', 'fee_agreements', 'fee_installments', 'payments',
            'payment_allocations', 'case_expenses', 'compensation_schemes',
            'compensation_rules', 'payment_distributions'
          )
      )
    )
)
SELECT f.esquema, f.proname AS nombre, true AS existe,
       pg_catalog.pg_get_function_identity_arguments(f.oid) AS argumentos,
       pg_catalog.pg_get_function_result(f.oid) AS retorno,
       f.prosecdef AS security_definer,
       pg_catalog.pg_get_userbyid(f.proowner) AS propietario,
       (SELECT v FROM unnest(f.proconfig) v
        WHERE v LIKE 'search_path=%' LIMIT 1) AS search_path,
       EXISTS (
         SELECT 1
         FROM pg_catalog.aclexplode(COALESCE(f.proacl, pg_catalog.acldefault('f', f.proowner))) a
         WHERE a.grantee = 0 AND a.privilege_type = 'EXECUTE'
       ) AS public_execute,
       (SELECT jsonb_agg(jsonb_build_object(
          'rol', r.rolname,
          'usage_schema', pg_catalog.has_schema_privilege(r.oid, f.pronamespace, 'USAGE'),
          'execute', pg_catalog.has_function_privilege(r.oid, f.oid, 'EXECUTE')
        ) ORDER BY r.rolname)
        FROM pg_catalog.pg_roles r WHERE r.rolname IN ('anon', 'authenticated')) AS permisos,
       pg_catalog.pg_get_functiondef(f.oid) AS definicion
FROM funciones f
UNION ALL
SELECT r.esquema, r.nombre, false, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL
FROM requeridas r
WHERE NOT EXISTS (
  SELECT 1 FROM funciones f WHERE f.esquema = r.esquema AND f.proname = r.nombre
)
ORDER BY esquema, nombre, argumentos;
