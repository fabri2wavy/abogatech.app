import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';

test('Equipo SQL: páginas estables, búsqueda global, conteos y rechazo entre firmas y roles', async () => {
  const db = new PGlite();
  const sql=(path:string)=>readFileSync(new URL(path,import.meta.url),'utf8');
  try {
    await db.exec(sql('./fixtures/schema.sql'));
    await db.exec(sql('../supabase/migrations/202612010001_team_pagination.sql'));
    const [admin,other,lawyer]=Array.from({length:3},()=>randomUUID());
    for(const id of [admin,other,lawyer]) await db.query('INSERT INTO auth.users(id,email) VALUES($1,$2)',[id,`${id}@local.invalid`]);
    await db.exec("INSERT INTO plans(code,nombre,trial_days) VALUES('corporate','Prueba',30)");
    const login=async(id:string)=>{await db.exec('RESET ROLE');await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('SET ROLE authenticated');};
    await login(admin);const firm=(await db.query<{id:string}>("SELECT create_firm('Prueba A','equipo-qa-a') AS id")).rows[0].id;
    await login(other);const second=(await db.query<{id:string}>("SELECT create_firm('Prueba B','equipo-qa-b') AS id")).rows[0].id;
    await db.exec('RESET ROLE');
    for(let i=0;i<60;i++) {
      const id=i===0?lawyer:randomUUID();
      if(i!==0)await db.query('INSERT INTO auth.users(id,email) VALUES($1,$2)',[id,`${id}@local.invalid`]);
      await db.query("INSERT INTO profiles(id,nombres,apellido_paterno) VALUES($1,'Técnico',$2) ON CONFLICT(id) DO UPDATE SET nombres=excluded.nombres,apellido_paterno=excluded.apellido_paterno",[id,String(i).padStart(3,'0')]);
      await db.query("INSERT INTO firm_memberships(firm_id,user_id,role,status) VALUES($1,$2,'abogado','activo')",[firm,id]);
    }
    const page=async(f:string,n:number,search='Técnico')=>(await db.query<{result:{total:number;miembros:{id:string}[]}}>('SELECT app_list_team($1,$2,$3,25) result',[f,search,n])).rows[0].result;
    await login(admin);
    const pages=await Promise.all([page(firm,1),page(firm,2),page(firm,3)]);
    assert.deepEqual(pages.map(p=>p.miembros.length),[25,25,10]);assert.ok(pages.every(p=>p.total===60));
    assert.equal(new Set(pages.flatMap(p=>p.miembros.map(m=>m.id))).size,60);
    assert.deepEqual(await page(firm,2),pages[1]);
    assert.equal((await page(firm,1,'059 Técnico')).total,1);
    assert.equal((await page(firm,1,'%')).total,0);
    assert.equal((await page(firm,9)).miembros.length,0);
    await assert.rejects(page(firm,0));await assert.rejects(page(firm,1,'x'.repeat(121)));
    await assert.rejects(page(second,1));
    await login(lawyer);await assert.rejects(page(firm,1));
    await login(other);await assert.rejects(page(firm,1));
    await db.exec('RESET ROLE');
    await db.query("UPDATE firm_memberships SET role='admin' WHERE user_id=$1 AND firm_id=$2",[lawyer,firm]);
    await db.query("UPDATE firm_memberships SET status='suspendido' WHERE user_id=$1 AND firm_id=$2",[admin,firm]);
    await login(admin);await assert.rejects(page(firm,1));
  } finally { await db.close(); }
});

test('Límites SQL: bloquean escritura directa y conservan textos históricos no modificados', async () => {
  const db = new PGlite();
  const sql=(path:string)=>readFileSync(new URL(path,import.meta.url),'utf8');
  try {
    await db.exec(sql('./fixtures/schema.sql'));
    const id=randomUUID();
    await db.query('INSERT INTO auth.users(id,email) VALUES($1,$2)',[id,`${id}@local.invalid`]);
    await db.query('INSERT INTO profiles(id,nombres) VALUES($1,$2) ON CONFLICT(id) DO UPDATE SET nombres=excluded.nombres',[id,'x'.repeat(200)]);
    await db.exec(sql('../supabase/migrations/202612010002_text_limits.sql'));
    await db.query("UPDATE profiles SET apellido_paterno='Prueba' WHERE id=$1",[id]);
    assert.equal((await db.query<{nombres:string}>('SELECT nombres FROM profiles WHERE id=$1',[id])).rows[0].nombres.length,200);
    await assert.rejects(db.query('UPDATE profiles SET nombres=$2 WHERE id=$1',[id,'y'.repeat(121)]));
    await db.query('UPDATE profiles SET nombres=$2 WHERE id=$1',[id,'y'.repeat(120)]);
    await db.exec(sql('../supabase/migrations/202612010002_text_limits.sql'));
    assert.equal((await db.query<{n:number}>("SELECT count(*)::int n FROM pg_trigger WHERE tgname='app_qa_text_lengths'")).rows[0].n,9);
  } finally { await db.close(); }
});

test('Agenda SQL (#10 y U13): audita INSERT/UPDATE/DELETE y agrega ubicación/recordatorio/cliente aislados', async () => {
  const db = new PGlite();
  const sql = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
  try {
    await db.exec(sql('./fixtures/schema.sql'));
    await db.exec(sql('../supabase/migrations/202610090001_frontend_adapters.sql'));
    await db.exec(sql('../supabase/migrations/202612010003_agenda_audit_trigger.sql'));
    await db.exec(sql('../supabase/migrations/202612010003_agenda_audit_trigger.sql'));
    await db.exec(sql('../supabase/migrations/202612010004_agenda_room_reminders.sql'));
    await db.exec(sql('../supabase/migrations/202612010004_agenda_room_reminders.sql'));

    assert.equal(
      (await db.query<{ n: number }>("SELECT count(*)::int n FROM pg_trigger WHERE tgrelid='public.agenda_events'::regclass AND tgname='audit_agenda_events' AND NOT tgisinternal")).rows[0].n,
      1,
    );

    const [admin, lawyer, other] = Array.from({ length: 3 }, () => randomUUID());
    for (const id of [admin, lawyer, other]) {
      await db.query('INSERT INTO auth.users(id,email) VALUES($1,$2)', [id, `${id}@local.invalid`]);
    }
    await db.exec("INSERT INTO plans(code,nombre,trial_days) VALUES('corporate','Prueba',30)");
    const login = async (id: string) => {
      await db.exec('RESET ROLE');
      await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [id]);
      await db.exec('SET ROLE authenticated');
    };
    await login(admin);
    const firmA = (await db.query<{ id: string }>("SELECT create_firm('Agenda A','agenda-qa-a') AS id")).rows[0].id;
    await login(other);
    const firmB = (await db.query<{ id: string }>("SELECT create_firm('Agenda B','agenda-qa-b') AS id")).rows[0].id;

    await db.exec('RESET ROLE');
    await db.query("INSERT INTO firm_memberships(firm_id,user_id,role,status) VALUES($1,$2,'abogado','activo')", [firmA, lawyer]);

    await login(admin);
    const clientA = (await db.query<{ id: string }>("INSERT INTO clients(firm_id,nombres,creado_por) VALUES($1,'Cliente A',$2) RETURNING id", [firmA, admin])).rows[0].id;
    await login(other);
    const clientB = (await db.query<{ id: string }>("INSERT INTO clients(firm_id,nombres,creado_por) VALUES($1,'Cliente B',$2) RETURNING id", [firmB, other])).rows[0].id;

    await login(lawyer);
    const created = (await db.query<{ id: string }>(
      "INSERT INTO agenda_events(firm_id,titulo,tipo,fecha_inicio,fecha_fin,creado_por,ubicacion,recordatorio_minutos,client_id) VALUES($1,'Audiencia Preliminar','audiencia','2026-12-10T09:00-04:00','2026-12-10T10:00-04:00',$2,'Sala 2do Civil',30,$3) RETURNING id",
      [firmA, lawyer, clientA],
    )).rows[0].id;

    await assert.rejects(
      db.query(
        "INSERT INTO agenda_events(firm_id,titulo,tipo,fecha_inicio,fecha_fin,creado_por,client_id) VALUES($1,'Cruce firma','reunion','2026-12-10T11:00-04:00','2026-12-10T12:00-04:00',$2,$3)",
        [firmA, lawyer, clientB],
      ),
      /agenda_events_client_same_firm_fk/,
    );
    await assert.rejects(
      db.query('UPDATE agenda_events SET recordatorio_minutos=-5 WHERE id=$1', [created]),
      /agenda_events_recordatorio_range/,
    );
    await assert.rejects(
      db.query('UPDATE agenda_events SET ubicacion=$2 WHERE id=$1', [created, 's'.repeat(201)]),
      /agenda_events_ubicacion_length/,
    );

    await db.query("UPDATE agenda_events SET ubicacion='Juzgado 3ro Civil', estado='completado' WHERE id=$1", [created]);
    await db.query('DELETE FROM agenda_events WHERE id=$1', [created]);

    await login(admin);
    const logs = (await db.query<{ accion: string; actor_user_id: string; datos_anteriores: Record<string, unknown> | null; datos_nuevos: Record<string, unknown> | null }>(
      "SELECT accion, actor_user_id, datos_anteriores, datos_nuevos FROM audit_logs WHERE firm_id=$1 AND entidad='agenda_events' AND entidad_id=$2 ORDER BY created_at, id",
      [firmA, created],
    )).rows;
    assert.deepEqual(logs.map((l) => l.accion), ['insert', 'update', 'delete']);
    assert.ok(logs.every((l) => l.actor_user_id === lawyer));
    assert.equal(logs[0].datos_nuevos?.ubicacion, 'Sala 2do Civil');
    assert.equal(logs[1].datos_anteriores?.ubicacion, 'Sala 2do Civil');
    assert.equal(logs[1].datos_nuevos?.ubicacion, 'Juzgado 3ro Civil');
    assert.equal(logs[2].datos_anteriores?.estado, 'completado');
    assert.equal(logs[2].datos_nuevos, null);

    // Verifica que ON DELETE SET NULL (client_id) conserve firm_id al borrar un cliente vinculado.
    const orphanEvent = (await db.query<{ id: string }>(
      "INSERT INTO agenda_events(firm_id,titulo,tipo,fecha_inicio,fecha_fin,creado_por,client_id) VALUES($1,'Reunión previa','reunion','2026-12-11T09:00-04:00','2026-12-11T10:00-04:00',$2,$3) RETURNING id",
      [firmA, admin, clientA],
    )).rows[0].id;
    await db.query('DELETE FROM clients WHERE id=$1', [clientA]);
    const refreshed = (await db.query<{ firm_id: string; client_id: string | null }>('SELECT firm_id, client_id FROM agenda_events WHERE id=$1', [orphanEvent])).rows[0];
    assert.equal(refreshed.firm_id, firmA);
    assert.equal(refreshed.client_id, null);
  } finally {
    await db.close();
  }
});

test('Finanzas SQL (202612030001): permite crear múltiples contratos en la misma firma sin colisión de esquema', async () => {
  const db = new PGlite();
  const sql = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
  try {
    await db.exec(sql('./fixtures/schema.sql'));
    await db.exec(sql('../supabase/migrations/202610090001_frontend_adapters.sql'));
    await db.exec(sql('../supabase/migrations/202612030001_fix_app_create_agreement_scheme_name.sql'));
    await db.exec("INSERT INTO plans(code,nombre,trial_days) VALUES('corporate','Prueba',30)");

    const admin = randomUUID();
    await db.query('INSERT INTO auth.users(id,email) VALUES($1,$2)', [admin, `${admin}@local.invalid`]);

    const login = async (id: string) => {
      await db.exec('RESET ROLE');
      await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [id]);
      await db.exec('SET ROLE authenticated');
    };

    await login(admin);
    const firm = (await db.query<{ id: string }>("SELECT create_firm('Firma MultiContrato','multi-contrato-qa') AS id")).rows[0].id;
    const membership = (await db.query<{ id: string }>("SELECT id FROM firm_memberships WHERE firm_id=$1 AND user_id=$2", [firm, admin])).rows[0].id;
    const client = (await db.query<{ id: string }>("INSERT INTO clients(firm_id,nombres,creado_por) VALUES($1,'Cliente Demo',$2) RETURNING id", [firm, admin])).rows[0].id;
    const case1 = (await db.query<{ id: string }>("INSERT INTO cases(firm_id,client_id,numero_caso,titulo,materia,creado_por) VALUES($1,$2,'EXP-01','Caso 1','Civil',$3) RETURNING id", [firm, client, admin])).rows[0].id;
    const case2 = (await db.query<{ id: string }>("INSERT INTO cases(firm_id,client_id,numero_caso,titulo,materia,creado_por) VALUES($1,$2,'EXP-02','Caso 2','Laboral',$3) RETURNING id", [firm, client, admin])).rows[0].id;
    await db.query("INSERT INTO case_members(firm_id,case_id,membership_id,role,activo) VALUES($1,$2,$3,'responsable',true),($1,$4,$3,'responsable',true)", [firm, case1, membership, case2]);

    const r1 = (await db.query<{ res: { agreement: { id: string; compensation_scheme_id: string } } }>(
      'SELECT app_create_agreement($1,$2,$3) AS res',
      [firm, { expedienteId: case1, montoTotal: 1000, moneda: 'BS', porcentajeFondo: 0 }, [{ descripcion: 'Única', monto: 1000, estado: 'pendiente', tipoVencimiento: 'fecha', fechaVencimiento: '2026-12-15' }]],
    )).rows[0].res;
    const r2 = (await db.query<{ res: { agreement: { id: string; compensation_scheme_id: string } } }>(
      'SELECT app_create_agreement($1,$2,$3) AS res',
      [firm, { expedienteId: case2, montoTotal: 2000, moneda: 'BS', porcentajeFondo: 0 }, [{ descripcion: 'Única', monto: 2000, estado: 'pendiente', tipoVencimiento: 'fecha', fechaVencimiento: '2026-12-20' }]],
    )).rows[0].res;

    assert.ok(r1.agreement.id);
    assert.ok(r2.agreement.id);
    assert.notEqual(r1.agreement.compensation_scheme_id, r2.agreement.compensation_scheme_id);
  } finally {
    await db.close();
  }
});
