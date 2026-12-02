-- Prepara columnas opcionales de sala/ubicación, recordatorio y vínculo directo a cliente en agenda_events (U13).
-- No altera eventos históricos y protege integridad multi-firma en client_id.
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.agenda_events
  ADD COLUMN IF NOT EXISTS ubicacion text,
  ADD COLUMN IF NOT EXISTS recordatorio_minutos integer,
  ADD COLUMN IF NOT EXISTS client_id uuid;

ALTER TABLE public.agenda_events
  DROP CONSTRAINT IF EXISTS agenda_events_ubicacion_length,
  ADD CONSTRAINT agenda_events_ubicacion_length
    CHECK (ubicacion IS NULL OR char_length(ubicacion) <= 200);

ALTER TABLE public.agenda_events
  DROP CONSTRAINT IF EXISTS agenda_events_recordatorio_range,
  ADD CONSTRAINT agenda_events_recordatorio_range
    CHECK (
      recordatorio_minutos IS NULL OR
      (recordatorio_minutos >= 0 AND recordatorio_minutos <= 43200)
    );

ALTER TABLE public.agenda_events
  DROP CONSTRAINT IF EXISTS agenda_events_client_same_firm_fk,
  ADD CONSTRAINT agenda_events_client_same_firm_fk
    FOREIGN KEY (firm_id, client_id)
    REFERENCES public.clients(firm_id, id)
    ON DELETE SET NULL (client_id);

CREATE INDEX IF NOT EXISTS agenda_events_client_idx
  ON public.agenda_events USING btree (firm_id, client_id)
  WHERE (client_id IS NOT NULL);

COMMIT;
