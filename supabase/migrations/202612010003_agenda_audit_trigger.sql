-- Agrega trigger de auditoría inmutable para public.agenda_events (#10).
-- Reutiliza private.audit_row_change(), es idempotente y acota lock_timeout.
BEGIN;
SET LOCAL lock_timeout = '5s';

DROP TRIGGER IF EXISTS audit_agenda_events ON public.agenda_events;
CREATE TRIGGER audit_agenda_events
AFTER INSERT OR DELETE OR UPDATE ON public.agenda_events
FOR EACH ROW EXECUTE FUNCTION private.audit_row_change();

COMMIT;
