from pathlib import Path
import re, json, hashlib
root=Path(__file__).resolve().parents[2]
schema=(root/'tests/fixtures/schema.sql').read_text(encoding='utf-8')
remote=json.loads((root/'reports/qa-2026-11-30/evidencia-remota.json').read_text(encoding='utf-8-sig'))[0]['evidencia']
definitions={f["esquema"]+'.'+f['nombre']:f['definicion'].replace('\r','') for f in remote['funciones']}
def function(name):
    return definitions[name].rstrip().rstrip(';')+';\n'
agenda=function('private.can_access_agenda_event')
agenda=agenda.replace('  select\n','  select private.is_firm_member(target_firm_id) and\n',1)
allocation=function('private.validate_payment_allocation')
allocation=allocation.replace("and p.estado = 'registrado'::public.payment_status;", "and p.estado = 'registrado'::public.payment_status FOR UPDATE;")
allocation=allocation.replace('and fi.firm_id = new.firm_id;', 'and fi.firm_id = new.firm_id FOR UPDATE OF fi;')
allocation=allocation.replace('where pa.installment_id = new.installment_id', "JOIN public.payments active_payment ON active_payment.id = pa.payment_id AND active_payment.firm_id = pa.firm_id AND active_payment.estado = 'registrado'\n  where pa.installment_id = new.installment_id")
void=function('public.void_payment').replace('where p.id = p_payment_id;', 'where p.id = p_payment_id FOR UPDATE;')
protect='''CREATE OR REPLACE FUNCTION private.protect_agenda_identity()
RETURNS trigger LANGUAGE plpgsql SET search_path TO '' AS $function$
BEGIN
  IF NEW.firm_id IS DISTINCT FROM OLD.firm_id OR NEW.creado_por IS DISTINCT FROM OLD.creado_por OR NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'No se puede cambiar la identidad, firma o creador del evento';
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION private.protect_agenda_identity() FROM PUBLIC;
CREATE TRIGGER protect_agenda_identity BEFORE UPDATE ON public.agenda_events
FOR EACH ROW EXECUTE FUNCTION private.protect_agenda_identity();
'''
delete_policy="ALTER POLICY agenda_events_delete_access ON public.agenda_events USING (private.is_firm_member(firm_id) AND private.firm_is_operational(firm_id) AND (creado_por = auth.uid() OR private.has_firm_role(firm_id, ARRAY['admin']::public.firm_role[])));"
out='-- Corrección contrastada con metadatos aportados el 30/11/2026.\n-- Conserva imputaciones históricas; excluye pagos anulados del saldo ocupado.\nBEGIN;\n'+ '\n'.join([agenda,protect,delete_policy,allocation,void])+'\nCOMMIT;\n'
(root/'reports/qa-2026-11-30/PROPUESTA-BACKEND.sql').write_text(out,encoding='utf-8')
checks=[]
signatures={'private.can_access_agenda_event':'uuid,uuid,uuid,uuid','private.validate_payment_allocation':'','public.void_payment':'uuid,text'}
for name,args in signatures.items():
    digest=hashlib.md5(definitions[name].encode()).hexdigest()
    checks.append(f"IF md5(replace(pg_get_functiondef('{name}({args})'::regprocedure), E'\\r', '')) <> '{digest}' THEN RAISE EXCEPTION 'La funcion {name} cambio desde la revision; no aplicar'; END IF;")
guard="DO $guard$ BEGIN\n"+'\n'.join(checks)+"\nEND; $guard$;\n"
deploy=out.replace('BEGIN;\n','BEGIN;\nSET LOCAL lock_timeout = \'5s\';\n'+guard,1)
(root/'reports/qa-2026-11-30/APLICAR-CORRECCIONES-BACKEND.sql').write_text(deploy,encoding='utf-8')
old_delete=next(p['qual'] for p in remote['politicas'] if p['policyname']=='agenda_events_delete_access')
rollback='-- Reversión exclusiva de este cambio. Restaura los defectos anteriores.\nBEGIN;\n'+'\n'.join(function(n) for n in signatures)+f'\nALTER POLICY agenda_events_delete_access ON public.agenda_events USING ({old_delete});\nDROP TRIGGER IF EXISTS protect_agenda_identity ON public.agenda_events;\nDROP FUNCTION IF EXISTS private.protect_agenda_identity();\nCOMMIT;\n'
(root/'reports/qa-2026-11-30/REVERTIR-CORRECCIONES-BACKEND.sql').write_text(rollback,encoding='utf-8')
for path in ['tests/cliente-validation.test.ts','tests/day2-database.test.ts']:
    p=root/path;t=p.read_text(encoding='utf-8')
    t=t.replace('acepta identificaciones alfanuméricas y números telefónicos internacionales','acepta C.I. boliviana con complemento y teléfonos internacionales').replace('AB-1234/XYZ','1234567-1A').replace('A-12345/XYZ','1234567-1A').replace('ci: "QA-1234"','ci: "1234567-1A"')
    p.write_text(t,encoding='utf-8')
