import { test } from "node:test";
import assert from "node:assert/strict";
import { clienteInputSchema } from "../domain/validation/cliente";

const potential = {
  tipoCliente: "persona",
  etapaComercial: "potencial",
  nombres: "Ana",
  apellidoPaterno: "Pérez",
  telefono: "+1 (202) 555-0142",
  email: "",
};

test("permite crear persona potencial sin inventar correo ni campos fuera del esquema", () => {
  const result = clienteInputSchema.safeParse(potential);
  assert.equal(result.success, true);
  if (result.success) assert.equal("areaEspecialidad" in result.data, false);
});

test("exige datos de activo y muestra error para teléfono no válido", () => {
  const result = clienteInputSchema.safeParse({
    ...potential,
    etapaComercial: "activo",
    email: "contacto@example.com",
    direccion: "Calle Central 10",
    ci: "1234567-1A",
    telefono: "llámame mañana",
  });
  assert.equal(result.success, false);
  if (!result.success) assert.match(result.error.issues[0].message, /teléfono/i);
});

test("acepta C.I. boliviana con complemento y teléfonos internacionales", () => {
  const result = clienteInputSchema.safeParse({
    ...potential,
    etapaComercial: "activo",
    email: "contacto@example.com",
    direccion: "Calle Central 10",
    ci: "1234567-1A",
  });
  assert.equal(result.success, true);
});

test("empresa potencial exige dirección y representante según el formulario", () => {
  const result = clienteInputSchema.safeParse({
    tipoCliente: "empresa",
    etapaComercial: "potencial",
    nombreEmpresa: "Estudio Legal SRL",
    representanteLegal: "María Pérez",
    telefono: "70012345",
  });
  assert.equal(result.success, false);
  if (!result.success) assert.ok(result.error.issues.some((issue) => issue.path[0] === "direccion"));
});

test("rechaza textos que exceden los límites máximos de longitud", () => {
  const longName = "A".repeat(121);
  const result = clienteInputSchema.safeParse({
    ...potential,
    nombres: longName,
  });
  assert.equal(result.success, false);
  if (!result.success) assert.ok(result.error.issues.some((issue) => issue.path[0] === "nombres"));
});
