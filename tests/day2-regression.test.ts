import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { AsistenteError, leerSolicitudAsistente, extraerTextoPdf, consultarGroq, MAX_REQUEST_BYTES } from "../infrastructure/services/asistente";
import { pdfDePrueba } from "./fixtures/pdf.mjs";
import { validarCuotasIniciales } from "../domain/validation/finanzas";
import { fechaInicialCalendario, puedeEliminarEvento } from "../domain/validation/agenda";
import { clienteInputSchema } from "../domain/validation/cliente";
import type { CreateCuotaDTO } from "../domain/entities/Finanzas";
import { installmentsWithPaymentState } from "../infrastructure/backend/finance";
import type { Rows } from "../domain/types/database";
import { requireRole } from "../infrastructure/backend/context";

const status = (expected: number) => (error: unknown) => error instanceof AsistenteError && error.status === expected;
test("IA: JSON inválido y cuerpos grandes se rechazan antes de parsear", async () => {
  const request = (body: string) => new Request("http://localhost/api/asistente", { method: "POST", headers: { "Content-Type": "application/json" }, body });
  assert.deepEqual(await leerSolicitudAsistente(request('{"pregunta":"Hola"}')), { pregunta: "Hola" });
  for (const body of ["null", "[]", "{", '"texto"']) await assert.rejects(leerSolicitudAsistente(request(body)), status(400));
  await assert.rejects(leerSolicitudAsistente(request(" ".repeat(MAX_REQUEST_BYTES + 1))), status(413));
  await assert.rejects(leerSolicitudAsistente(new Request("http://localhost", { method: "POST", body: "{}" })), status(415));
});

test("IA: parser real extrae contenido y rechaza PDF corrupto, vacío y sobredimensionado", async () => {
  assert.match(await extraerTextoPdf(pdfDePrueba().toString("base64")), /D2A-742/);
  await assert.rejects(extraerTextoPdf(Buffer.from("%PDF-corrupto").toString("base64")), status(422));
  await assert.rejects(extraerTextoPdf(pdfDePrueba("").toString("base64")), status(422));
  await assert.rejects(extraerTextoPdf(Buffer.alloc(5 * 1024 * 1024 + 1).toString("base64")), status(413));
  await assert.rejects(extraerTextoPdf("!!!!"), status(400));
  // Antes la expresión regular recursiva agotaba la pila para este tamaño.
  await assert.rejects(extraerTextoPdf(Buffer.alloc(2 * 1024 * 1024).toString("base64")), status(400));
});

test("IA: errores del proveedor simulados localmente, sin llamadas de red", async () => {
  const previous = process.env.GROQ_API_KEY;
  try {
    delete process.env.GROQ_API_KEY;
    await assert.rejects(consultarGroq([]), status(503));
    process.env.GROQ_API_KEY = "unit-test-only";
    await assert.rejects(consultarGroq([], async () => new Response("{}")), status(502));
    await assert.rejects(consultarGroq([], async () => new Response("null")), status(502));
    await assert.rejects(consultarGroq([], async () => new Response("unavailable", { status: 503 })), status(502));
    await assert.rejects(consultarGroq([], async () => new Response("limited", { status: 429 })), status(429));
    await assert.rejects(consultarGroq([], async () => { throw new DOMException("timeout", "TimeoutError"); }), status(504));
    assert.equal(await consultarGroq([], async () => Response.json({ choices: [{ message: { content: "respuesta de prueba local" } }] })), "respuesta de prueba local");
  } finally {
    if (previous === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = previous;
  }
});

test("Finanzas: rechaza manipulación de cuotas pagadas antes de invocar RPC", () => {
  const cuota = { estado: "pendiente", fechaPago: null } as CreateCuotaDTO;
  assert.doesNotThrow(() => validarCuotasIniciales([cuota]));
  assert.throws(() => validarCuotasIniciales([{ ...cuota, estado: "pagado" }]), /pendientes/);
  assert.throws(() => validarCuotasIniciales([{ ...cuota, fechaPago: "2026-11-18" }]), /pendientes/);
  assert.throws(() => validarCuotasIniciales([]), /pendientes/);
});

test("Finanzas: listado no declara pagada una cuota sin pagos registrados", () => {
  const installments = [{ id: "i", monto: 100, estado: "pagado", fecha_vencimiento: "2099-01-01" }] as Rows["fee_installments"][];
  const payments = [{ id: "p", estado: "anulado" }] as Rows["payments"][];
  const allocations = [{ payment_id: "p", installment_id: "i", monto: 100 }] as Rows["payment_allocations"][];
  assert.equal(installmentsWithPaymentState(installments, payments, allocations)[0].estado, "pendiente");
  assert.equal(installmentsWithPaymentState(installments, [{ ...payments[0], estado: "registrado" }], allocations)[0].estado, "pagado");
  assert.equal(installments[0].estado, "pagado"); // No modifica las filas leídas.
});

test("IA: roles cliente y finanzas rechazados por la misma guarda del endpoint", () => {
  const context = { userId: "qa", email: "qa@local.invalid", firmId: "A", membershipId: "m" };
  const roles = ["admin", "asociado_senior", "abogado"] as const;
  for (const role of ["cliente", "finanzas"] as const) assert.throws(() => requireRole({ ...context, role }, roles), /permisos/);
  for (const role of roles) assert.doesNotThrow(() => requireRole({ ...context, role }, roles));
});

test("Agenda: abrir día completo conserva el día seleccionado en Bolivia", () => {
  const previous = process.env.TZ;
  try {
    process.env.TZ = "America/La_Paz";
    assert.equal(fechaInicialCalendario(new Date(2026, 10, 18), true), "2026-11-18T13:00:00.000Z");
    assert.equal(fechaInicialCalendario(new Date("2026-11-18T19:30:00Z"), false), "2026-11-18T19:30:00.000Z");
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
});

test("Agenda: eliminar se ofrece solo al administrador o creador", () => {
  assert.equal(puedeEliminarEvento("admin", "a", "b"), true);
  assert.equal(puedeEliminarEvento("abogado", "a", "a"), true);
  for (const rol of ["abogado", "finanzas", "asociado_senior", "cliente"]) assert.equal(puedeEliminarEvento(rol, "a", "b"), false);
});

test("Clientes: valida fechas reales y conserva fecha opcional vacía", () => {
  const base = { tipoCliente: "persona", etapaComercial: "potencial", nombres: "QA", apellidoPaterno: "Local", telefono: "70012345" };
  for (const fechaNacimiento of ["", "2000-02-29"]) assert.equal(clienteInputSchema.safeParse({ ...base, fechaNacimiento }).success, true);
  for (const fechaNacimiento of ["2026-02-30", "no-fecha"]) assert.equal(clienteInputSchema.safeParse({ ...base, fechaNacimiento }).success, false);
});

test("Regresión estructural UI: convenio sin gasto previo, carga y errores del modal", () => {
  const source = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
  const finance = source("../app/dashboard/casos/[id]/FinanzasTab.tsx");
  assert.match(finance, /onCrear=\{\(\) => setIsModalContratoOpen\(true\)\}/);
  assert.doesNotMatch(finance, /Debe registrar gastos iniciales obligatorios/);
  assert.match(source("../components/agenda/ModalEvento.tsx"), /catch \(err\) \{\s+setValidationError/);
  assert.match(source("../app/dashboard/clientes/[id]/page.tsx"), /finally \{\s+setLoading\(false\)/);
  assert.match(source("../app/dashboard/agenda/page.tsx"), /e\.estado === "cancelado"/);
  assert.match(source("../app/dashboard/agenda/page.tsx"), /\{eventosCancelados\}/);
});
