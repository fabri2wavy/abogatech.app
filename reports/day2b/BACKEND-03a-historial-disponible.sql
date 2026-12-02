SELECT current_setting('server_version') AS version_postgresql,
       current_user AS rol_editor,
       to_regclass('supabase_migrations.schema_migrations') IS NOT NULL AS historial_existe,
       (SELECT jsonb_agg(column_name ORDER BY ordinal_position)
        FROM information_schema.columns
        WHERE table_schema = 'supabase_migrations'
          AND table_name = 'schema_migrations') AS columnas_historial;
