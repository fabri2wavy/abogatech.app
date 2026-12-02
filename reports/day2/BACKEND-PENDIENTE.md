# Cambios de backend pendientes — Día 2A, 18 de noviembre de 2026

Este documento propone decisiones para revisión. **No se ejecutó ni modificó SQL, RLS, migraciones, triggers o esquema Supabase.** El origen de la evidencia es `tests/fixtures/schema.sql`, un esquema exportado versionado, ejecutado en PGlite en memoria. No demuestra el estado del servidor QA actual.

## 1. Aislamiento de Agenda — fallo reproducido localmente

Evidencia: `schema.sql:472` (`private.can_access_agenda_event`), políticas `:2572-2575`. La función admite al creador cuando la firma destino es operativa, sin exigir que siga siendo miembro de esa firma. La tabla no tiene trigger de inmutabilidad de identidad.

Reproducción: abogado A crea un evento sin expediente/asignado; ejecuta `UPDATE agenda_events SET firm_id = B` sobre su evento; la fila se traslada a B aunque el usuario solo tiene membresía A. Puede recuperarla y borrarla por ser creador. Reproducido en `tests/day2-database.test.ts`, subprueba «Backend pendiente: creador puede trasladar…». El test pasa porque reproduce el defecto conocido, **no porque el aislamiento esté aprobado**.

El repositorio de la app construye explícitamente los campos actualizables, no acepta `firm_id` del formulario y filtra por la firma activa. Eso no corrige una petición directa a la base de datos.

Acción necesaria: autorizar una corrección backend que haga inmutables firma/creador y valide membresía activa, rol, expediente y asignación según la política de producto. Verificar lectura, modificación y borrado de antiguos creadores/membresías suspendidas y de usuarios de otra firma. Confirmar el defecto y la corrección en QA antes del cierre.

## 2. Registro de pagos e imputaciones — flujo nuevo bloqueado

Tablas presentes en el esquema exportado: `payments:49`, `payment_allocations:47`, `fee_installments:41`, `fee_agreements:40`. RLS financiera en `:2617-2618`, `:2634-2639`; `private.can_manage_finance(uuid):597` exige admin/finanzas y firma operativa.

Hay INSERT permitido para pagos e imputaciones y validaciones de importes positivos, firma, moneda, expediente, cuota no cancelada y límites monetarios. `private.validate_payment_allocation():1437` consulta y suma importes sin bloquear las filas de pago y cuota. `private.protect_payment_allocations():1197` impide cambios con distribuciones activas, pero tampoco serializa la comprobación del saldo. La ausencia de bloqueo se constató estáticamente; **no se ejecutó una prueba concurrente multisesión**.

No se encontró un RPC de registro integral pago + imputaciones con contrato de idempotencia. Hacer varias escrituras desde el frontend expondría estados parciales y reintentos ambiguos. `app_create_agreement` puede crear pagos iniciales si se le envían cuotas pagadas, pero no constituye un flujo general de cobro ni resuelve la integridad de imputaciones concurrentes. La acción de la app ahora rechaza esas cuotas antes del RPC. La función SQL existente no fue alterada.

Acción necesaria: decidir y autorizar un mecanismo transaccional e idempotente, con bloqueo de saldos, respuestas recuperables tras pérdida de conexión y pruebas de concurrencia. No se implementó una alternativa mediante escrituras directas.

## 3. RPC financieros — discrepancia resuelta en archivos, QA sin confirmar

| RPC | Definición exacta encontrada | Retorno | Migración versionada con definición | QA actual |
|---|---|---|---|---|
| `public.generate_payment_distributions(p_payment_id uuid, p_agreement_id uuid)` | `tests/fixtures/schema.sql:2125` | `void` | Ninguna; `202610090001_frontend_adapters.sql:142` solo lo invoca | No comprobado |
| `public.void_payment(p_payment_id uuid, p_reason text)` | `tests/fixtures/schema.sql:2430` | `void` | Ninguna | No comprobado |
| `public.app_create_agreement(p_firm_id uuid, p_data jsonb, p_installments jsonb)` | `supabase/migrations/202610090001_frontend_adapters.sql:86` | `jsonb` | `202610090001_frontend_adapters.sql` | No comprobado |

Los dos RPC del esquema exportado son SECURITY DEFINER con `search_path=''` y validan `private.can_manage_finance` usando la firma del pago. Distribución exige pago registrado, convenio vigente de la misma firma/expediente/moneda, esquema activo e imputaciones positivas. Bloquea pago y convenio; rechaza distribuciones activas repetidas. No se añadieron cálculos ni escrituras de compensaciones en el frontend.

El fixture no incluye REVOKE/GRANT específicos para esos dos RPC; la ejecución autenticada funciona en la prueba local y las guardas rechazan abogado, cliente y usuario B. No se debe inferir de esto el ACL del despliegue real. `app_create_agreement` sí revoca PUBLIC/anon y concede EXECUTE a authenticated, con guarda financiera interna.

Acción necesaria: reconciliar con metadatos QA y su historial de migraciones, incluidos ACL. Versionar las definiciones reales mediante un cambio backend autorizado; no asumir que faltan en el servidor solo porque faltan en las migraciones del repositorio.

## 4. Anulación — saldo de cuota incorrecto en backend, reproducido localmente

`void_payment` exige motivo, marca el pago y sus distribuciones como anulados y conserva imputaciones. `validate_payment_allocation` sigue sumando las imputaciones de pagos anulados.

Reproducción local: cuota de 100, pago de 100 con imputación de 60, distribución, anulación y nuevo pago de 100. La nueva imputación de 100 se rechaza con «La cuota recibiría más dinero que su monto», aunque el pago anterior fue anulado. Evidencia: subprueba financiera de `tests/day2-database.test.ts`. También se comprobó que una segunda generación de distribuciones se rechaza sin duplicarlas.

Acción necesaria: definir el tratamiento contable de imputaciones anuladas y corregir la validación y atomicidad/concurrencia de la anulación. Confirmar resultados en QA antes de habilitar la interfaz. No se usa DELETE como sustituto.

## 5. Auditoría de Agenda — falta en el esquema exportado

La consulta local de `pg_trigger` para `agenda_events` devuelve cero triggers de usuario. INSERT/UPDATE/DELETE no generan entradas de Agenda en `audit_logs`. Otras tablas sí tienen `private.audit_row_change` conectado a triggers.

Lectura de auditoría: `audit_logs_select_admin:2576` admite admin; `audit_logs_select_finance:2577` admite finanzas solo para las ocho entidades financieras, no Agenda.

Acción necesaria: confirmar los triggers reales QA y autorizar auditoría INSERT/UPDATE/DELETE si faltan. Verificar actor, firma, entidad y valores anteriores/nuevos. No se insertan logs desde el frontend.

## 6. Campo Área de Clientes

`public.clients` en `schema.sql:35` y los tipos derivados no contienen Área ni un alias equivalente. No se encontró una relación cliente-área en el esquema o migraciones disponibles. `cases.materia` y `firm_member_details.especialidad` corresponden a otras entidades y no son sustitutos.

Acción necesaria: decisión de producto sobre significado, cardinalidad y almacenamiento, y verificación del esquema QA antes de proponer cualquier migración. No bloquea los campos de cliente existentes. No se creó ninguna columna.

## 7. Acceso QA

`scripts/security-qa.config.mjs` conserva `QA_PROJECT_REF = null` y `PRODUCTION_PROJECT_REF = null`. La configuración local no proporciona credenciales de los usuarios QA indicados. No se validaron su existencia ni el expediente histórico QA-A-003. No se utilizó `service_role`, no hubo escrituras remotas y no se ejecutó el harness de seguridad con `--execute`.

Para continuar: identificar por un canal autorizado el proyecto no productivo y habilitar sesiones/credenciales QA seguras por rol; confirmar cuentas y expediente; ejecutar la matriz con registros descartables identificados y limpieza recuperada y verificable. No incluir contraseñas ni tokens en informes.
