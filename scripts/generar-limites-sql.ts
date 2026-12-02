import { writeFileSync } from 'node:fs';
import { LIMITES_TEXTO } from '../domain/validation/limitesTexto';
const parts=[`-- Generado por scripts/generar-limites-sql.ts desde LIMITES_TEXTO.
-- No modifica datos históricos. En UPDATE sólo valida textos nuevos o modificados.
BEGIN;
SET LOCAL lock_timeout = '5s';
CREATE OR REPLACE FUNCTION private.app_validate_text_lengths() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $function$
DECLARE limits jsonb := TG_ARGV[0]::jsonb; field text; maximum integer;
  current_row jsonb := to_jsonb(NEW); previous_row jsonb;
BEGIN
  IF TG_OP = 'UPDATE' THEN previous_row := to_jsonb(OLD); END IF;
  FOR field, maximum IN SELECT key, value::integer FROM jsonb_each_text(limits) LOOP
    IF TG_OP = 'UPDATE' AND (current_row -> field) IS NOT DISTINCT FROM (previous_row -> field) THEN CONTINUE; END IF;
    IF current_row ->> field IS NOT NULL AND char_length(current_row ->> field) > maximum THEN
      RAISE EXCEPTION 'El campo % admite hasta % caracteres.', field, maximum USING ERRCODE = '22001';
    END IF;
  END LOOP;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION private.app_validate_text_lengths() FROM PUBLIC;
`];
for (const [table,limits] of Object.entries(LIMITES_TEXTO)) parts.push(`DROP TRIGGER IF EXISTS app_qa_text_lengths ON public.${table};
CREATE TRIGGER app_qa_text_lengths BEFORE INSERT OR UPDATE ON public.${table}
FOR EACH ROW EXECUTE FUNCTION private.app_validate_text_lengths('${JSON.stringify(limits)}');`);
parts.push('COMMIT;\n');
writeFileSync('supabase/migrations/202612010002_text_limits.sql',parts.join('\n'));
