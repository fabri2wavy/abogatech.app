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
