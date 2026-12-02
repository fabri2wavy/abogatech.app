import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { clienteInputSchema } from "../domain/validation/cliente";
import { clientFields, mappedFields, mapClient } from "../infrastructure/backend/mappers";
import type { Rows } from "../domain/types/database";

// PostgreSQL local en memoria con el esquema exportado. No es Supabase QA.
test("Día 2: políticas y persistencia del esquema exportado (LOCAL)", async (t) => {
  const db = new PGlite();
  const sql = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
  try {
    await db.exec(sql("./fixtures/schema.sql"));
    await db.exec(sql("../supabase/migrations/202610090001_frontend_adapters.sql"));
    const ids = { admin: randomUUID(), lawyer: randomUUID(), finance: randomUUID(), client: randomUUID(), other: randomUUID() };
    for (const [role, id] of Object.entries(ids)) await db.query("INSERT INTO auth.users(id,email) VALUES($1,$2)", [id, role + "@local.invalid"]);
    await db.exec("INSERT INTO plans(code,nombre,trial_days) VALUES('corporate','Local',30)");
    const login = async (id: string) => {
      await db.exec("RESET ROLE");
      await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [id]);
      await db.exec("SET ROLE authenticated");
    };
    const row = async <T>(query: string, params: unknown[] = []) => (await db.query<T>(query, params)).rows[0];
    await login(ids.admin);
    const firm = (await row<{ id: string }>("SELECT create_firm('QA local A','local-a') AS id")).id;
    await login(ids.other);
    const firmB = (await row<{ id: string }>("SELECT create_firm('QA local B','local-b') AS id")).id;
    // Bootstrap exclusivamente en la instancia local, sin service_role ni red.
    await db.exec("RESET ROLE");
    for (const [id, role] of [[ids.lawyer, "abogado"], [ids.finance, "finanzas"], [ids.client, "cliente"]]) {
      await db.query("INSERT INTO firm_memberships(firm_id,user_id,role,status) VALUES($1,$2,$3,'activo')", [firm, id, role]);
    }
    await login(ids.admin);
    const client = (await row<{ id: string }>("INSERT INTO clients(firm_id,nombres,creado_por) VALUES($1,'QA LOCAL',$2) RETURNING id", [firm, ids.admin])).id;
    const createCase = async (title: string, user: string) => (await row<{ result: { id: string } }>(
      "SELECT app_save_case($1,null,$2,$3,true) AS result", [firm, { client_id: client, numero_caso: title, titulo: title }, user],
    )).result.id;
    const assignedCase = await createCase("LOCAL-ASIGNADO", ids.lawyer);
    const privateCase = await createCase("LOCAL-PRIVADO", ids.admin);

    await t.test("IA: abogado solo lee el caso asignado, cliente y Firma B no leen contexto interno", async () => {
      await login(ids.lawyer);
      assert.deepEqual((await db.query<{ id: string }>("SELECT id FROM cases WHERE firm_id=$1", [firm])).rows.map((r) => r.id), [assignedCase]);
      for (const user of [ids.client, ids.other]) {
        await login(user);
        assert.equal((await db.query("SELECT id FROM cases WHERE firm_id=$1", [firm])).rows.length, 0);
      }
      await login(ids.admin);
      assert.equal((await db.query("SELECT id FROM cases WHERE firm_id=$1", [firm])).rows.length, 2);
      await login(ids.finance);
      // La política de casos permite lectura financiera; el endpoint IA rechaza este rol.
      assert.equal((await db.query("SELECT id FROM cases WHERE firm_id=$1", [firm])).rows.length, 2);
    });

    await t.test("Clientes: persona/empresa, potencial/activo, opcionales y edición recuperados desde SQL", async () => {
      await login(ids.admin);
      for (const tipoCliente of ["persona", "empresa"] as const) for (const etapaComercial of ["potencial", "activo"] as const) {
        const input = clienteInputSchema.parse({ tipoCliente, etapaComercial, nombres: "QA", apellidoPaterno: "Local", nombreEmpresa: "Empresa local", representanteLegal: "QA Local", telefono: "70012345", email: etapaComercial === "activo" ? "qa@local.invalid" : "", direccion: "Domicilio QA", ci: "1234567-1A", fechaNacimiento: "2000-02-29", nacionalidad: "Boliviana", estadoCivil: "Soltero", profesion: "QA", telefonoLaboral: "70012346", direccionOficina: "Oficina QA", referidoPor: "QA", contactoReferidor: "70012347" });
        const fields = { ...mappedFields(input, clientFields), firm_id: firm, creado_por: ids.admin };
        const keys = Object.keys(fields);
        const created = await row<Rows["clients"]>(`INSERT INTO clients(${keys.join(",")}) VALUES(${keys.map((_, i) => "$" + (i + 1)).join(",")}) RETURNING *`, Object.values(fields));
        const recovered = mapClient((await row<{ data: Rows["clients"] }>("SELECT row_to_json(c) AS data FROM clients c WHERE id=$1", [created.id])).data);
        assert.equal(recovered.tipoCliente, tipoCliente);
        assert.equal(recovered.etapaComercial, etapaComercial);
        assert.equal(recovered.direccionOficina, "Oficina QA");
        assert.equal(recovered.fechaNacimiento, "2000-02-29");
        assert.equal(recovered.email, input.email);
        await db.query("UPDATE clients SET etapa_comercial='inactivo',direccion='Actualizada' WHERE id=$1", [created.id]);
        assert.equal((await row<Rows["clients"]>("SELECT * FROM clients WHERE id=$1", [created.id])).direccion, "Actualizada");
        await db.query("DELETE FROM clients WHERE id=$1", [created.id]);
        assert.equal((await db.query("SELECT id FROM clients WHERE id=$1", [created.id])).rows.length, 0);
      }
    });

    await t.test("Clientes: RLS rechaza rol sin permiso, otra firma y cambio de firm_id", async () => {
      for (const user of [ids.finance, ids.client, ids.other]) {
        await login(user);
        assert.equal((await db.query("UPDATE clients SET nombres='No permitido' WHERE id=$1 RETURNING id", [client])).rows.length, 0);
      }
      await login(ids.admin);
      await assert.rejects(db.query("UPDATE clients SET firm_id=$1 WHERE id=$2", [firmB, client]));
      assert.equal((await row<{ nombres: string }>("SELECT nombres FROM clients WHERE id=$1", [client])).nombres, "QA LOCAL");
    });

    await t.test("Agenda: estados persistentes, rango SQL, borrado creador/admin y aislamiento", async () => {
      await login(ids.admin);
      const event = (await row<{ id: string }>("INSERT INTO agenda_events(firm_id,case_id,titulo,tipo,fecha_inicio,fecha_fin,creado_por) VALUES($1,$2,'QA LOCAL','tarea','2026-11-18T09:00-04:00','2026-11-18T10:00-04:00',$3) RETURNING id", [firm, assignedCase, ids.admin])).id;
      await login(ids.lawyer);
      for (const estado of ["completado", "cancelado"]) {
        await db.query("UPDATE agenda_events SET estado=$1 WHERE id=$2", [estado, event]);
        assert.equal((await row<{ estado: string }>("SELECT estado FROM agenda_events WHERE id=$1", [event])).estado, estado);
      }
      await assert.rejects(db.query("UPDATE agenda_events SET fecha_fin='2026-11-17' WHERE id=$1", [event]), /agenda_events_valid_dates/);
      assert.equal((await db.query("DELETE FROM agenda_events WHERE id=$1 RETURNING id", [event])).rows.length, 0);
      await login(ids.other);
      assert.equal((await db.query("DELETE FROM agenda_events WHERE id=$1 RETURNING id", [event])).rows.length, 0);
      await login(ids.admin);
      assert.equal((await db.query("DELETE FROM agenda_events WHERE id=$1 RETURNING id", [event])).rows.length, 1);
      assert.equal((await db.query("SELECT id FROM agenda_events WHERE id=$1", [event])).rows.length, 0);
    });

    await t.test("Backend pendiente: exportación carece de trigger de auditoría de Agenda", async () => {
      await login(ids.admin);
      const triggers = await db.query("SELECT tgname FROM pg_trigger WHERE tgrelid='public.agenda_events'::regclass AND NOT tgisinternal");
      assert.equal(triggers.rows.length, 0, "Si aparece un trigger, revisar el bloqueo documentado");
      assert.equal((await db.query("SELECT id FROM audit_logs WHERE entidad='agenda_events'")).rows.length, 0);
    });

    await t.test("Backend pendiente: creador puede trasladar un evento sin expediente a otra firma mediante SQL directo", async () => {
      await login(ids.lawyer);
      const event = (await row<{ id: string }>("INSERT INTO agenda_events(firm_id,titulo,tipo,fecha_inicio,fecha_fin,creado_por) VALUES($1,'QA LOCAL AISLAMIENTO','tarea','2026-11-18T09:00-04:00','2026-11-18T10:00-04:00',$2) RETURNING id", [firm, ids.lawyer])).id;
      const moved = await db.query<{ firm_id: string }>("UPDATE agenda_events SET firm_id=$1 WHERE id=$2 RETURNING firm_id", [firmB, event]);
      assert.equal(moved.rows[0]?.firm_id, firmB, "Si el backend lo rechaza, revisar y retirar este bloqueo conocido");
      await db.query("DELETE FROM agenda_events WHERE id=$1", [event]);
      assert.equal((await db.query("SELECT id FROM agenda_events WHERE id=$1", [event])).rows.length, 0);
    });

    await t.test("Finanzas: RPC de convenio funciona sin gasto inicial y crea cuotas pendientes", async () => {
      await login(ids.admin);
      const agreement = (await row<{ result: { agreement: { id: string }; installments: { estado: string }[] } }>("SELECT app_create_agreement($1,$2,$3) AS result", [firm, { expedienteId: privateCase, montoTotal: 100, moneda: "BS", porcentajeFondo: 0 }, [{ descripcion: "QA local", monto: 100, estado: "pendiente", tipoVencimiento: "fecha", fechaVencimiento: "2026-12-01" }]])).result;
      assert.equal(agreement.installments[0].estado, "pendiente");
      assert.equal((await db.query("SELECT id FROM payments WHERE firm_id=$1", [firm])).rows.length, 0);
      assert.equal((await db.query("SELECT id FROM case_expenses WHERE case_id=$1", [privateCase])).rows.length, 0);
    });

    await t.test("Finanzas: distribución no duplica, anulación conserva imputaciones que bloquean un nuevo pago", async () => {
      await login(ids.finance);
      const agreement = await row<{ id: string }>("SELECT id FROM fee_agreements WHERE case_id=$1", [privateCase]);
      const installment = await row<{ id: string }>("SELECT id FROM fee_installments WHERE agreement_id=$1", [agreement.id]);
      const payment = await row<{ id: string }>("INSERT INTO payments(firm_id,case_id,monto,registrado_por) VALUES($1,$2,100,$3) RETURNING id", [firm, privateCase, ids.finance]);
      await assert.rejects(db.query("INSERT INTO payment_allocations(firm_id,payment_id,installment_id,monto) VALUES($1,$2,$3,101)", [firm, payment.id, installment.id]), /superan/);
      await db.query("INSERT INTO payment_allocations(firm_id,payment_id,installment_id,monto) VALUES($1,$2,$3,60)", [firm, payment.id, installment.id]);
      await db.query("SELECT generate_payment_distributions($1,$2)", [payment.id, agreement.id]);
      await assert.rejects(db.query("SELECT generate_payment_distributions($1,$2)", [payment.id, agreement.id]), /Ya existen/);
      await db.query("SELECT void_payment($1,'QA LOCAL')", [payment.id]);
      assert.equal((await row<{ estado: string }>("SELECT estado FROM payments WHERE id=$1", [payment.id])).estado, "anulado");
      assert.equal((await db.query("SELECT id FROM payment_distributions WHERE payment_id=$1 AND estado<>'anulado'", [payment.id])).rows.length, 0);
      assert.equal((await db.query("SELECT id FROM payment_allocations WHERE payment_id=$1", [payment.id])).rows.length, 1);
      const replacement = await row<{ id: string }>("INSERT INTO payments(firm_id,case_id,monto,registrado_por) VALUES($1,$2,100,$3) RETURNING id", [firm, privateCase, ids.finance]);
      await assert.rejects(db.query("INSERT INTO payment_allocations(firm_id,payment_id,installment_id,monto) VALUES($1,$2,$3,100)", [firm, replacement.id, installment.id]), /más dinero/);
      for (const user of [ids.lawyer, ids.client, ids.other]) {
        await login(user);
        assert.equal((await db.query("SELECT id FROM payments WHERE firm_id=$1", [firm])).rows.length, 0);
        await assert.rejects(db.query("SELECT void_payment($1,'Sin permiso')", [replacement.id]), /permisos financieros/);
        await assert.rejects(db.query("SELECT generate_payment_distributions($1,$2)", [replacement.id, agreement.id]), /permiso financiero/);
      }
    });
  } finally {
    await db.close(); // Toda la base descartable vive en memoria; nada se escribe en Supabase.
  }
});
