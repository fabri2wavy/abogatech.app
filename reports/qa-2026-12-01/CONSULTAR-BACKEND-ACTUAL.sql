-- Sólo lectura: definiciones técnicas, sin claves ni datos de clientes.
SELECT jsonb_build_object(
  'funciones', (SELECT jsonb_agg(jsonb_build_object('firma', p.oid::regprocedure::text, 'definicion', pg_get_functiondef(p.oid)))
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE (n.nspname='private' AND p.proname IN ('can_access_agenda_event','validate_payment_allocation','protect_agenda_identity'))
       OR (n.nspname='public' AND p.proname IN ('void_payment','app_list_team'))),
  'politicas_agenda', (SELECT jsonb_agg(to_jsonb(p)) FROM pg_policies p WHERE schemaname='public' AND tablename='agenda_events'),
  'triggers_agenda', (SELECT jsonb_agg(pg_get_triggerdef(t.oid)) FROM pg_trigger t WHERE t.tgrelid='public.agenda_events'::regclass AND NOT t.tgisinternal)
) AS estado_actual;
