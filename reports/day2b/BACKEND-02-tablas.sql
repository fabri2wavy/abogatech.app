-- Solo catalogos: no lee filas de clientes, expedientes, pagos o auditoria.
WITH objetivos(tabla) AS (
  VALUES ('agenda_events'), ('audit_logs'), ('fee_agreements'), ('fee_installments'),
         ('payments'), ('payment_allocations'), ('case_expenses'),
         ('compensation_schemes'), ('compensation_rules'), ('payment_distributions')
)
SELECT o.tabla, c.oid IS NOT NULL AS existe,
       c.relrowsecurity AS rls_activa, c.relforcerowsecurity AS rls_forzada,
       pg_catalog.pg_get_userbyid(c.relowner) AS propietario,
       COALESCE((
         SELECT jsonb_agg(jsonb_build_object(
           'nombre', a.column_name, 'tipo', a.data_type,
           'tipo_schema', a.udt_schema, 'tipo_nombre', a.udt_name,
           'nullable', a.is_nullable, 'default', a.column_default,
           'identity', a.is_identity, 'generated', a.is_generated
         ) ORDER BY a.ordinal_position)
         FROM information_schema.columns a
         WHERE a.table_schema = 'public' AND a.table_name = o.tabla
       ), '[]'::jsonb) AS columnas,
       COALESCE((
         SELECT jsonb_agg(jsonb_build_object(
           'nombre', p.policyname, 'comando', p.cmd, 'roles', p.roles,
           'permisiva', p.permissive, 'using', p.qual, 'with_check', p.with_check
         ) ORDER BY p.policyname)
         FROM pg_catalog.pg_policies p
         WHERE p.schemaname = 'public' AND p.tablename = o.tabla
       ), '[]'::jsonb) AS politicas,
       COALESCE((
         SELECT jsonb_agg(jsonb_build_object(
           'nombre', k.conname, 'tipo', k.contype,
           'tabla_origen', k.conrelid::regclass::text,
           'tabla_referenciada', NULLIF(k.confrelid, 0)::regclass::text,
           'validada', k.convalidated, 'diferible', k.condeferrable,
           'diferida_inicialmente', k.condeferred,
           'definicion', pg_catalog.pg_get_constraintdef(k.oid, true)
         ) ORDER BY k.conname)
         FROM pg_catalog.pg_constraint k
         WHERE k.conrelid = c.oid OR k.confrelid = c.oid
       ), '[]'::jsonb) AS restricciones,
       COALESCE((
         SELECT jsonb_agg(jsonb_build_object(
           'nombre', i.indexrelid::regclass::text, 'unico', i.indisunique,
           'valido', i.indisvalid, 'listo', i.indisready,
           'definicion', pg_catalog.pg_get_indexdef(i.indexrelid)
         ) ORDER BY i.indexrelid::regclass::text)
         FROM pg_catalog.pg_index i WHERE i.indrelid = c.oid
       ), '[]'::jsonb) AS indices,
       COALESCE((
         SELECT jsonb_agg(jsonb_build_object(
           'nombre', t.tgname, 'habilitado', t.tgenabled,
           'definicion', pg_catalog.pg_get_triggerdef(t.oid, true),
           'funcion', t.tgfoid::regprocedure::text,
           'funcion_definicion', pg_catalog.pg_get_functiondef(t.tgfoid)
         ) ORDER BY t.tgname)
         FROM pg_catalog.pg_trigger t
         WHERE t.tgrelid = c.oid AND NOT t.tgisinternal
       ), '[]'::jsonb) AS triggers,
       (SELECT jsonb_agg(jsonb_build_object(
          'rol', r.rolname,
          'select', pg_catalog.has_table_privilege(r.oid, c.oid, 'SELECT'),
          'insert', pg_catalog.has_table_privilege(r.oid, c.oid, 'INSERT'),
          'update', pg_catalog.has_table_privilege(r.oid, c.oid, 'UPDATE'),
          'delete', pg_catalog.has_table_privilege(r.oid, c.oid, 'DELETE')
        ) ORDER BY r.rolname)
        FROM pg_catalog.pg_roles r WHERE r.rolname IN ('anon', 'authenticated')) AS permisos
FROM objetivos o
LEFT JOIN pg_catalog.pg_namespace n ON n.nspname = 'public'
LEFT JOIN pg_catalog.pg_class c ON c.relnamespace = n.oid AND c.relname = o.tabla
ORDER BY o.tabla;
