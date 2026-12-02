# 1. Lo que ya sabemos

Día 2B — 18 de noviembre de 2026. El diagnóstico del servidor real sigue pendiente.

- En tests/fixtures/schema.sql, can_access_agenda_event (línea 472) permite acceso por creador sin exigir su membresía activa. La prueba local de tests/day2-database.test.ts reproduce traslado de un evento sin expediente de Firma A a B.
- El fixture no tiene triggers de usuario de agenda_events. La auditoría de INSERT/UPDATE/DELETE de Agenda está ausente localmente.
- generate_payment_distributions(uuid,uuid) RETURNS void aparece en línea 2125; void_payment(uuid,text) RETURNS void en línea 2430. Ninguna migración disponible define esos dos RPC.
- app_create_agreement(uuid,jsonb,jsonb) RETURNS jsonb sí está en supabase/migrations/202610090001_frontend_adapters.sql:85.
- La anulación conserva imputaciones; una prueba local demuestra que siguen consumiendo capacidad de una cuota. validate_payment_allocation (línea 1437) no serializa su comprobación de límites; concurrencia multisesión no probada.
- domain/types/database.ts contiene tipos derivados del esquema suministrado el 2026-10-09, no evidencia de una introspección actual del servidor.
- Las 42 pruebas locales pasan, incluidas pruebas que REPRODUCEN defectos conocidos. No son 42 pruebas de aprobación del backend real.
- scripts/security-qa.config.mjs mantiene QA_PROJECT_REF y PRODUCTION_PROJECT_REF en null. No hay identidad QA comprobada ni sesiones QA autorizadas disponibles.
- Migraciones: 202610090001_frontend_adapters.sql y 202610090002_trial_seven_days.sql versionadas; 202611160001_repositorio.sql presente, sin seguimiento Git al iniciar este diagnóstico.

# 2. Lo que todavía no sabemos

No conocemos las definiciones, ACL, RLS, triggers e índices actualmente desplegados; la existencia de otro mecanismo de pagos; el historial realmente aplicado; ni si los fallos locales siguen presentes. Tampoco está acordado el acceso de antiguos creadores sin membresía. El SQL Editor administrativo no prueba RLS con sesiones de usuarios.

# 3. NECESITO ESTO DE TI PARA CONTINUAR

Prioriza QA. Si solo existe producción, estas consultas pueden leer sus metadatos; no autorizan pruebas ni cambios. Para las tres solicitudes SQL: Supabase Dashboard → selecciona el proyecto → SQL Editor → New query → pega UN bloque → Run. Devuelve resultados completos en texto, JSON o CSV, identificando BACKEND-XX y entorno. No envíes capturas truncadas. Si alguna definición o valor por defecto contiene secretos, oculta únicamente esos valores antes de compartir. No compartas contraseñas, JWT ni claves.

Referencia oficial de navegación: https://supabase.com/docs/guides/database/functions . Las funciones pg_get_* reconstruyen definiciones sin ejecutarlas: https://www.postgresql.org/docs/current/functions-info.html .

## BACKEND-01 — Funciones, dependencias y permisos

Prioridad: crítica. Entorno: QA, o producción exclusivamente para metadatos. Dónde: proyecto → SQL Editor → New query.

Qué ejecutar:

```sql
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
```

Qué devolver: todas las filas, incluyendo existe=false, argumentos, retorno, security_definer, propietario, search_path, public_execute, permisos y definición completa. Se incluyen sobrecargas, funciones de triggers y candidatos de cobro por nombre/cuerpo. Una búsqueda textual sin candidatos no demuestra ausencia de servicios externos.

Para qué: determinar firmas exactas, restricciones de roles, comportamiento de creadores sin membresía, anulación, bloqueo de saldos y posibles flujos atómicos/idempotentes. Permisos anon/authenticated son roles PostgreSQL, no roles de negocio como abogado o finanzas.

Seguridad: solo SELECT de catálogos y funciones de introspección; ninguna función de aplicación se ejecuta.

## BACKEND-02 — Tablas, RLS, integridad y auditoría

Prioridad: crítica. Entorno: QA, o producción exclusivamente para metadatos. Dónde: proyecto → SQL Editor → New query.

Qué ejecutar:

```sql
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
```

Qué devolver: las diez filas completas, especialmente columnas politicas, restricciones, indices, triggers y permisos. Un arreglo triggers=[] documenta ausencia de triggers de usuario; claves foráneas se inspeccionan por restricciones. Los estados de trigger son O=origen, D=deshabilitado, R=réplica, A=siempre.

Para qué: identificar protecciones reales de identidad/firma, límites monetarios, claves de idempotencia, auditoría y permisos de lectura de audit_logs. RLS activa por sí sola no demuestra aislamiento correcto.

Seguridad: no consulta filas de agenda, pagos ni audit_logs; solo sus definiciones.

## BACKEND-03 — Historial de migraciones

Prioridad: alta. Entorno: QA, o producción exclusivamente para metadatos. Dónde: proyecto → SQL Editor → New query. Ejecuta primero:

```sql
SELECT current_setting('server_version') AS version_postgresql,
       current_user AS rol_editor,
       to_regclass('supabase_migrations.schema_migrations') IS NOT NULL AS historial_existe,
       (SELECT jsonb_agg(column_name ORDER BY ordinal_position)
        FROM information_schema.columns
        WHERE table_schema = 'supabase_migrations'
          AND table_name = 'schema_migrations') AS columnas_historial;
```

Si historial_existe=false, devuelve ese resultado y detente en esta solicitud. No crees ni repares el historial. Si es true, ejecuta en otra consulta:

```sql
-- Ejecutar solamente si BACKEND-03a devuelve historial_existe = true.
-- No devuelve statements ni otros contenidos de migraciones.
WITH local(version, archivo, versionado_git) AS (
  VALUES
    ('202610090001', '202610090001_frontend_adapters.sql', true),
    ('202610090002', '202610090002_trial_seven_days.sql', true),
    ('202611160001', '202611160001_repositorio.sql', false)
), remoto AS (
  SELECT to_jsonb(m)->>'version' AS version, to_jsonb(m)->>'name' AS nombre
  FROM supabase_migrations.schema_migrations m
)
SELECT COALESCE(l.version, r.version) AS version,
       l.archivo AS archivo_local, l.versionado_git,
       r.nombre AS nombre_remoto,
       CASE WHEN l.version IS NULL THEN 'Solo en historial remoto'
            WHEN r.version IS NULL THEN 'Solo en archivos locales'
            ELSE 'Misma version; contenido aun no comparado'
       END AS comparacion
FROM local l FULL JOIN remoto r ON r.version = l.version
ORDER BY COALESCE(l.version, r.version);
```

Qué devolver: resultado de disponibilidad y todas las filas de comparación. Si falla por permisos o diferencias de esquema, devuelve el mensaje y código, sin intentar conceder permisos ni modificar el historial.

Para qué: separar versiones solo locales, solo remotas y coincidentes. La coincidencia de versión NO confirma igualdad del SQL ni recoge cambios manuales fuera del historial; se contrasta con BACKEND-01/02.

Seguridad: solo lectura de versión/nombre; no extrae statements ni datos de negocio.

## BACKEND-04 — Entorno, sesiones y regla de antiguos creadores

Prioridad: alta. Entorno: inventario de QA/producción; futuras pruebas únicamente QA. Dónde: Supabase Dashboard → proyecto → Settings → General → Reference ID; Authentication → Users para revisar únicamente cuentas QA conocidas. No ejecutar SQL para esta solicitud.

Qué devolver:

1. Si el proyecto ya configurado en el repositorio es QA o producción. Compara localmente su referencia con la URL configurada; no reenvíes .env ni claves. Si QA es otro proyecto, identifica su Reference ID no secreto y URL de la app QA. No hace falta reenviar la URL que ya existe localmente.
2. Si hay dos firmas descartables y sesiones de admin, abogado, finanzas y cliente en A; y admin, abogado y cliente en B. Añadir finanzas B y asociado_senior A permite cubrir sus permisos distintos. Basta indicar roles disponibles/faltantes y alias QA; las referencias históricas no prueban que sigan existiendo.
3. Confirmar la regla deseada: ¿el creador pierde lectura, edición y borrado cuando su membresía se suspende o elimina? Indica excepciones previstas si existen.
4. Si existe un flujo de cobro externo/Edge Function no representado en el repositorio, indicar solo su nombre y ubicación de documentación, sin credenciales.

Para habilitar QA de forma segura, utiliza un proyecto separado con el esquema equivalente y registros descartables, sin copiar información personal de producción. El propietario puede iniciar sesiones de prueba directamente o disponer credenciales en un mecanismo local seguro no versionado; nunca por chat. La preparación de membresías, cuentas y datos se planificará por separado. No es necesario ni se solicita service_role.

Seguridad: esta solicitud es identificación y decisión de producto; no cambia cuentas, permisos ni datos. Aún no se autorizan escrituras, suspensiones o limpieza en ningún proyecto.

Referencia del identificador: https://supabase.com/kb/troubleshooting/forbidden-resource-error-from-the-cli-L6rm6l .

# 4. Qué haré con cada resultado

| Evidencia | Decisión posterior |
|---|---|
| BACKEND-01/02, Agenda | Comparar acceso por creador, membresía e inmutabilidad de firma. Si persiste el defecto, preparar propuesta de seguridad y pruebas para autorización. |
| BACKEND-02, auditoría | Si faltan triggers o están deshabilitados, preparar propuesta de auditoría INSERT/UPDATE/DELETE y verificación de actor/firma. |
| BACKEND-01/02, pagos | Determinar si ya existe mecanismo atómico/idempotente; evaluar locks y límites. Si falta, diseñar contrato y pruebas multisesión antes de proponer una migración. |
| BACKEND-01/02, anulación | Si se siguen contando imputaciones anuladas, definir corrección contable y atomicidad. |
| BACKEND-03 | Reconciliar historial con definiciones reales antes de crear migraciones; no duplicar RPC ni reparar historial a ciegas. |
| BACKEND-04 | Identificar el objetivo QA, confirmar reglas y preparar matriz por sesiones autenticadas y limpieza verificable. |

No se decidirán migraciones definitivas hasta recibir estos resultados. Si surge una dependencia no cubierta se pedirá su metadato específico.

# 5. Qué NO debes ejecutar todavía

No ejecutar las definiciones SQL que aparezcan en los resultados: son evidencia. No ejecutar RPC de pagos, escrituras, borrados, cambios de esquema/RLS/triggers, SET ROLE, suplantación de JWT, migraciones, db push/reset/repair ni el harness con --execute. No hacer pruebas destructivas ni cargar datos QA en producción. No enviar secretos o registros personales.

# 6. Estado del Día 2

PARCIAL; cierre BLOQUEADO por falta de evidencia real y QA autenticada. Pendientes: confirmar/corregir aislamiento y auditoría de Agenda; verificar registro integral de pagos, concurrencia, anulación y distribuciones; reconciliar RPC/migraciones; ejecutar integración por rol/firma y verificar persistencia y limpieza. FRONT-08 sigue pendiente. No se inicia Día 3.

Los cuatro bloques SQL se validaron localmente: 23 funciones y diez tablas en el fixture. La comparación de historial se probó con metadatos sintéticos porque el fixture no contiene supabase_migrations; esto no demuestra el estado de ningún servidor. Evidencia: validation.json. SQL original intacto: true. En Día 2B no se cambió código de aplicación ni se aplicó nada a Supabase.
