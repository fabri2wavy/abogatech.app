-- Generado por scripts/generar-limites-sql.ts desde LIMITES_TEXTO.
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

DROP TRIGGER IF EXISTS app_qa_text_lengths ON public.profiles;
CREATE TRIGGER app_qa_text_lengths BEFORE INSERT OR UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION private.app_validate_text_lengths('{"nombres":120,"apellido_paterno":120,"apellido_materno":120,"telefono":30}');
DROP TRIGGER IF EXISTS app_qa_text_lengths ON public.firm_member_details;
CREATE TRIGGER app_qa_text_lengths BEFORE INSERT OR UPDATE ON public.firm_member_details
FOR EACH ROW EXECUTE FUNCTION private.app_validate_text_lengths('{"cargo":120,"especialidad":150,"estado_laboral":30}');
DROP TRIGGER IF EXISTS app_qa_text_lengths ON public.clients;
CREATE TRIGGER app_qa_text_lengths BEFORE INSERT OR UPDATE ON public.clients
FOR EACH ROW EXECUTE FUNCTION private.app_validate_text_lengths('{"nombres":120,"apellido_paterno":120,"apellido_materno":120,"nombre_empresa":200,"representante_legal":150,"ci":21,"expedido":40,"email":254,"telefono":30,"telefono_laboral":30,"direccion":300,"direccion_oficina":300,"nacionalidad":100,"estado_civil":40,"profesion":120,"referido_por":150,"contacto_referidor":150,"etapa_comercial":30}');
DROP TRIGGER IF EXISTS app_qa_text_lengths ON public.agenda_events;
CREATE TRIGGER app_qa_text_lengths BEFORE INSERT OR UPDATE ON public.agenda_events
FOR EACH ROW EXECUTE FUNCTION private.app_validate_text_lengths('{"titulo":200,"descripcion":5000}');
DROP TRIGGER IF EXISTS app_qa_text_lengths ON public.cases;
CREATE TRIGGER app_qa_text_lengths BEFORE INSERT OR UPDATE ON public.cases
FOR EACH ROW EXECUTE FUNCTION private.app_validate_text_lengths('{"numero_caso":80,"titulo":300,"descripcion":20000,"materia":120,"juzgado":200,"parte_contraria":200,"informe_despacho":20000,"informe_cliente":20000,"rol_cliente":120,"tipo_proceso":150,"nurej":80,"numero_fiscalia":80,"numero_felcc":80,"juez_actual":150,"secretario_actuario":150,"fiscal_actual":150,"investigador_asignado":150,"etapa_procesal":150}');
DROP TRIGGER IF EXISTS app_qa_text_lengths ON public.case_reports;
CREATE TRIGGER app_qa_text_lengths BEFORE INSERT OR UPDATE ON public.case_reports
FOR EACH ROW EXECUTE FUNCTION private.app_validate_text_lengths('{"resumen_proceso":20000,"estado_actual":20000,"medidas_precautorias":20000,"comentario":20000}');
DROP TRIGGER IF EXISTS app_qa_text_lengths ON public.document_templates;
CREATE TRIGGER app_qa_text_lengths BEFORE INSERT OR UPDATE ON public.document_templates
FOR EACH ROW EXECUTE FUNCTION private.app_validate_text_lengths('{"nombre":160,"descripcion":300,"tipo":80,"contenido":50000}');
DROP TRIGGER IF EXISTS app_qa_text_lengths ON public.firm_settings;
CREATE TRIGGER app_qa_text_lengths BEFORE INSERT OR UPDATE ON public.firm_settings
FOR EACH ROW EXECUTE FUNCTION private.app_validate_text_lengths('{"categoria":120,"valor":120}');
DROP TRIGGER IF EXISTS app_qa_text_lengths ON public.case_expenses;
CREATE TRIGGER app_qa_text_lengths BEFORE INSERT OR UPDATE ON public.case_expenses
FOR EACH ROW EXECUTE FUNCTION private.app_validate_text_lengths('{"concepto":200,"observaciones":1000,"comprobante_path":1024}');
COMMIT;
