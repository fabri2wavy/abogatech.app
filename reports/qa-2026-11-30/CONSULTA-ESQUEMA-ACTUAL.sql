-- Solo lectura de metadatos. No ejecuta funciones de negocio ni lee datos de clientes.
SELECT jsonb_build_object(
  'funciones', (SELECT jsonb_agg(jsonb_build_object(
    'esquema', n.nspname, 'nombre', p.proname,
    'argumentos', pg_get_function_identity_arguments(p.oid),
    'retorno', pg_get_function_result(p.oid),
    'definicion', pg_get_functiondef(p.oid), 'permisos', p.proacl
  )) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname IN ('public','private') AND p.prokind='f'
    AND p.proname IN ('app_save_case','app_create_agreement','void_payment',
      'generate_payment_distributions','validate_payment_allocation','protect_payment_allocations',
      'can_access_agenda_event','is_firm_member','has_firm_role_raw','is_case_client',
      'accept_firm_invitation','create_staff_invitation','create_client_portal_invitation')),
  'politicas', (SELECT jsonb_agg(to_jsonb(p)) FROM pg_policies p
    WHERE schemaname='public' AND tablename IN ('agenda_events','clients','cases','audit_logs','firm_memberships','payments','payment_allocations')),
  'triggers', (SELECT jsonb_agg(jsonb_build_object('tabla',c.relname,'nombre',t.tgname,'habilitado',t.tgenabled,'definicion',pg_get_triggerdef(t.oid)))
    FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE NOT t.tgisinternal AND n.nspname='public' AND c.relname IN ('agenda_events','clients','payments','payment_allocations','firm_memberships')),
  'columnas', (SELECT jsonb_agg(jsonb_build_object('tabla',table_name,'columna',column_name,'tipo',udt_name,'nullable',is_nullable))
    FROM information_schema.columns WHERE table_schema='public' AND table_name IN ('clients','cases','agenda_events','payments','payment_allocations','fee_installments'))
) AS evidencia;
