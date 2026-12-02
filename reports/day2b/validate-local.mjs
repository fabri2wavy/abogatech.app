import { readFile, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
const base = new URL("./", import.meta.url);
const read = (path) => readFile(new URL(path, base), "utf8");
try {
  // Base efímera local, sin conexión ni credenciales de Supabase.
  await db.exec(await read("../../tests/fixtures/schema.sql"));
  await db.exec(await read("../../supabase/migrations/202610090001_frontend_adapters.sql"));
  const functions = await db.query(await read("BACKEND-01-funciones.sql"));
  for (const name of ["can_access_agenda_event", "void_payment", "generate_payment_distributions", "app_create_agreement"]) {
    assert.ok(functions.rows.some((r) => r.nombre === name && r.existe));
  }
  const tables = await db.query(await read("BACKEND-02-tablas.sql"));
  assert.equal(tables.rows.length, 10);
  assert.ok(tables.rows.every((r) => r.existe));
  assert.equal(tables.rows.find((r) => r.tabla === "agenda_events").triggers.length, 0);
  const availability = await db.query(await read("BACKEND-03a-historial-disponible.sql"));
  assert.equal(availability.rows[0].historial_existe, false);
  const comparisonSql = await read("BACKEND-03b-comparar-migraciones.sql");
  await assert.rejects(db.query(comparisonSql), (e) => e.code === "42P01");
  // Solo para validar el SELECT de comparación: sustituye la relación ausente
  // por una relación de metadatos explícitamente sintética, sin crear tablas.
  const comparison = await db.query(comparisonSql.replace(
    "FROM supabase_migrations.schema_migrations m",
    "FROM (SELECT '202610090001'::text AS version, 'frontend_adapters'::text AS name) m",
  ));
  assert.equal(comparison.rows.length, 3);
  assert.equal(comparison.rows.filter((r) => r.comparacion === "Solo en archivos locales").length, 2);
  const result = {
    scope: "Validación local de consultas de lectura, no diagnóstico del servidor real",
    functionsRows: functions.rows.length,
    tablesRows: tables.rows.length,
    migrationHistoryAbsentInFixture: true,
    comparisonValidatedWithSyntheticMetadataOnly: true,
    passed: true,
  };
  await writeFile(new URL("validation.json", base), JSON.stringify(result, null, 2) + "\n");
  console.log(JSON.stringify(result, null, 2));
} finally { await db.close(); }
