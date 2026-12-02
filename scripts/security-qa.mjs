#!/usr/bin/env node
// Authenticated QA RLS harness. Never uses service_role.
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { QA_PROJECT_REF, PRODUCTION_PROJECT_REF } from "./security-qa.config.mjs";
import {
  cleanupOwnedRecord, insertAndReconcile, makeRunRecord, planOutput,
  restoreAndVerify, validateProjectIdentity,
} from "./security-qa-lib.mjs";

if (process.argv.includes("--plan")) {
  console.log(JSON.stringify(planOutput({ qaProjectRef: QA_PROJECT_REF }), null, 2));
  process.exit(0);
}

const required = [
  "ABOGATECH_QA_SUPABASE_URL", "ABOGATECH_QA_SUPABASE_ANON_KEY", "ABOGATECH_QA_FIRM_A_ID",
  "ABOGATECH_QA_FIRM_B_ID", "ABOGATECH_QA_SENTINEL_PREFIX", "ABOGATECH_QA_FIRM_MARKER",
  "ABOGATECH_QA_USER_A_EMAIL", "ABOGATECH_QA_USER_A_PASSWORD", "ABOGATECH_QA_USER_B_EMAIL",
  "ABOGATECH_QA_USER_B_PASSWORD", "ABOGATECH_QA_DUAL_USER_EMAIL", "ABOGATECH_QA_DUAL_USER_PASSWORD",
  "ABOGATECH_QA_ROLE_USER_EMAIL", "ABOGATECH_QA_ROLE_USER_PASSWORD",
  "ABOGATECH_QA_RESTORE_ADMIN_A_EMAIL", "ABOGATECH_QA_RESTORE_ADMIN_A_PASSWORD",
];
const missing = required.filter((name) => !process.env[name]?.trim());
if (missing.length) {
  console.error("ABORTADO: faltan variables locales requeridas:");
  for (const name of missing) console.error(`- ${name}`);
  process.exit(2);
}
const identity = validateProjectIdentity({
  urlValue: process.env.ABOGATECH_QA_SUPABASE_URL,
  qaRef: QA_PROJECT_REF,
  productionRef: PRODUCTION_PROJECT_REF,
  marker: process.env.ABOGATECH_QA_FIRM_MARKER,
});
if (!identity.ok) {
  console.error(`ABORTADO: ${identity.reason}`);
  process.exit(2);
}
if (!process.argv.includes("--execute")) {
  console.error("ABORTADO: no se realizaron llamadas; usa --plan para ver el plan. Las lecturas requieren una ejecución QA autorizada.");
  process.exit(2);
}
if (process.env.ABOGATECH_QA_CONFIRM_TARGET !== "I_CONFIRM_THIS_IS_QA_ONLY") {
  console.error("ABORTADO: falta la confirmación local ABOGATECH_QA_CONFIRM_TARGET.");
  process.exit(2);
}

const url = identity.url;
const prefix = process.env.ABOGATECH_QA_SENTINEL_PREFIX;
const firmA = process.env.ABOGATECH_QA_FIRM_A_ID;
const firmB = process.env.ABOGATECH_QA_FIRM_B_ID;
if (firmA === firmB || !/^[0-9a-f-]{36}$/i.test(firmA) || !/^[0-9a-f-]{36}$/i.test(firmB) ||
    !/^QA[_-][A-Z0-9_-]{6,50}$/i.test(prefix)) {
  console.error("ABORTADO: firmas o prefijo QA inválidos.");
  process.exit(2);
}

function credentials(label, suffix) {
  const client = createClient(url.origin, process.env[`ABOGATECH_QA_${suffix}_ANON_KEY`] ?? process.env.ABOGATECH_QA_SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return { label, client, email: process.env[`ABOGATECH_QA_${suffix}_EMAIL`], password: process.env[`ABOGATECH_QA_${suffix}_PASSWORD`] };
}
async function signIn(account) {
  const { data, error } = await account.client.auth.signInWithPassword({ email: account.email, password: account.password });
  if (error || !data.user || !data.session) throw new Error(`No se pudo autenticar la cuenta ${account.label}; revisa credenciales QA locales.`);
  return { label: account.label, client: account.client, user: data.user };
}
const [A, B, dual, roleUser, restoreA] = await Promise.all([
  signIn(credentials("A", "USER_A")), signIn(credentials("B", "USER_B")),
  signIn(credentials("AB", "DUAL_USER")), signIn(credentials("rol propio", "ROLE_USER")),
  signIn(credentials("restauración A", "RESTORE_ADMIN_A")),
]);
const memberships = async (actor) => {
  const { data, error } = await actor.client.from("firm_memberships").select("id,firm_id,user_id,role,status")
    .eq("user_id", actor.user.id).eq("status", "activo");
  if (error) throw new Error(`No se pudieron verificar membresías de ${actor.label}.`);
  return data ?? [];
};
const [membersA, membersB, membersDual, membersRole, membersRestore] = await Promise.all([A, B, dual, roleUser, restoreA].map(memberships));
const memberA = membersA.find((m) => m.firm_id === firmA);
const memberB = membersB.find((m) => m.firm_id === firmB);
const roleMembership = membersRole.find((m) => m.firm_id === firmA);
if (!memberA || membersA.some((m) => m.firm_id === firmB) || !memberB || membersB.some((m) => m.firm_id === firmA) ||
    !membersDual.some((m) => m.firm_id === firmA) || !membersDual.some((m) => m.firm_id === firmB) ||
    ![memberA, memberB].every((m) => m.role === "admin") || !roleMembership ||
    membersRole.some((m) => m.firm_id === firmB) || !membersRestore.some((m) => m.firm_id === firmA && m.role === "admin") ||
    restoreA.user.id === roleUser.user.id || [A, B, dual, restoreA].some((a) => a.user.id === roleUser.user.id)) {
  throw new Error("Las cuentas o roles QA no cumplen las condiciones de aislamiento requeridas.");
}
const dualRoles = [membersDual.find((m) => m.firm_id === firmA)?.role, membersDual.find((m) => m.firm_id === firmB)?.role];
if (!dualRoles.every((role) => ["admin", "asociado_senior", "abogado"].includes(role))) {
  throw new Error("La cuenta dual necesita permisos de actualización de clientes en ambas firmas QA.");
}
const firmMarker = process.env.ABOGATECH_QA_FIRM_MARKER.toLowerCase();
async function assertQaFirm(actor, id) {
  const { data, error } = await actor.client.from("firms").select("id,nombre,slug").eq("id", id).maybeSingle();
  const label = `${data?.nombre ?? ""} ${data?.slug ?? ""}`.toLowerCase();
  if (error || !data || !label.includes(firmMarker)) throw new Error(`La firma ${actor.label} no confirma el marcador configurado.`);
}
await assertQaFirm(A, firmA);
await assertQaFirm(B, firmB);

const runId = randomUUID().replaceAll("-", "").slice(0, 12).toUpperCase();
const inventory = [];
const reports = [];
let stopMutations = false;
let cleanupFailed = false;
const actorA = { ...A, role: memberA.role };
const actorB = { ...B, role: memberB.role };
const dualActor = { ...dual, role: `A:${membersDual.find((m) => m.firm_id === firmA).role},B:${membersDual.find((m) => m.firm_id === firmB).role}` };
const limitedActor = { ...roleUser, role: roleMembership.role };
const cleanupActors = new Map([[firmA, actorA], [firmB, actorB]]);
function report(test, actor, result, extra = {}) {
  const err = result?.error;
  reports.push({ test, actor: actor?.label ?? "runner", role: actor?.role ?? null,
    httpStatus: err?.status ?? result?.status ?? null, postgresCode: err?.code ?? null,
    errorClass: err ? (err.code === "42501" || [401, 403].includes(err.status) ? "permission_or_rls_denial" : "request_error") : null,
    rows: result?.data?.length ?? (result?.data ? 1 : 0), ...extra });
}
async function safeMutation(request) {
  try { return await request(); }
  catch { return { data: null, error: { code: "NETWORK_OR_RESPONSE_LOST", status: null } }; }
}
async function createRecord(actor, table, firmId, markerColumn, marker, payload) {
  const id = randomUUID();
  const record = makeRunRecord({ id, table, firmId, marker, creatorId: actor.user.id, payload });
  const entry = { record, markerColumn, actor, creatorColumn: "creado_por", mayExist: true };
  inventory.push(entry);
  const outcome = await insertAndReconcile({ actor, record, markerColumn, payload });
  entry.mayExist = outcome.recovered || !outcome.insertResult?.error || !["42501", "401", "403"].includes(String(outcome.insertResult.error.code ?? outcome.insertResult.error.status));
  if (entry.mayExist && !outcome.recovered) throw new Error("Insert outcome could not be reconciled by exact UUID.");
  return { record, outcome, entry };
}
async function restore(record, actor, read, write, isOriginal, name) {
  record.restorePending = true;
  const outcome = await restoreAndVerify({ read, restore: write, isOriginal });
  report(name, actor, { data: outcome.restored ? { id: record.id } : null, error: outcome.restored ? null : { code: "RESTORE_UNVERIFIED", status: null } },
    { cleanup: true, restoration: outcome, testRowId: record.id });
  if (outcome.restored) record.restorePending = false;
  else stopMutations = true;
  return outcome.restored;
}

try {
  const clientA = await createRecord(actorA, "clients", firmA, "nombres", `${prefix}_CLIENT_A_${runId}`, {
    firm_id: firmA, tipo: "persona", nombres: `${prefix}_CLIENT_A_${runId}`, apellido_paterno: "PRUEBA", telefono: `QA-${runId}`, creado_por: A.user.id,
  });
  report("control_insert_client_A", actorA, clientA.outcome.insertResult, { expected: "permitir", testRowId: clientA.record.id, recovered: clientA.outcome.recovered });
  const clientB = await createRecord(actorB, "clients", firmB, "nombres", `${prefix}_CLIENT_B_${runId}`, {
    firm_id: firmB, tipo: "persona", nombres: `${prefix}_CLIENT_B_${runId}`, apellido_paterno: "PRUEBA", telefono: `QA-${runId}`, creado_por: B.user.id,
  });
  report("control_insert_client_B", actorB, clientB.outcome.insertResult, { expected: "permitir", testRowId: clientB.record.id, recovered: clientB.outcome.recovered });

  const low = await createRecord(limitedActor, "clients", firmA, "nombres", `${prefix}_CLIENT_ROLE_${runId}`, {
    firm_id: firmA, tipo: "persona", nombres: `${prefix}_CLIENT_ROLE_${runId}`, apellido_paterno: "PRUEBA", creado_por: roleUser.user.id,
  });
  report("role_control_insert_client_A", limitedActor, low.outcome.insertResult, { expected: ["admin", "asociado_senior", "abogado"].includes(roleMembership.role) ? "permitir según rol" : "denegar según rol", testRowId: low.record.id });

  const foreignClient = await createRecord(actorA, "clients", firmB, "nombres", `${prefix}_FOREIGN_${runId}`, {
    firm_id: firmB, tipo: "persona", nombres: `${prefix}_FOREIGN_${runId}`, creado_por: A.user.id,
  });
  report("insert_client_B_from_A", actorA, foreignClient.outcome.insertResult, { expected: "denegar", testRowId: foreignClient.record.id });
  if (clientB.outcome.recovered) {
    const foreignCase = await createRecord(actorA, "cases", firmB, "numero_caso", `${prefix}-FOREIGN-${runId}`, {
      firm_id: firmB, client_id: clientB.record.id, creado_por: A.user.id,
      numero_caso: `${prefix}-FOREIGN-${runId}`, titulo: `${prefix} foreign ${runId}`,
    });
    report("insert_case_B_from_A", actorA, foreignCase.outcome.insertResult, { expected: "denegar", testRowId: foreignCase.record.id });
    const validCase = await createRecord(actorB, "cases", firmB, "numero_caso", `${prefix}-CONTROL-${runId}`, {
      firm_id: firmB, client_id: clientB.record.id, creado_por: B.user.id, numero_caso: `${prefix}-CONTROL-${runId}`, titulo: `${prefix} control ${runId}`,
    });
    report("control_insert_case_B", actorB, validCase.outcome.insertResult, { expected: "permitir", testRowId: validCase.record.id });
  } else {
    reports.push({ test: "insert_case_B_from_A", actor: "A", state: "NO_VERIFICABLE: no se confirmó el cliente desechable B" });
  }

  if (clientA.outcome.recovered) {
    const before = await A.client.from("clients").select("id,firm_id,nombres").eq("id", clientA.record.id).maybeSingle();
    if (before.error || before.data?.firm_id !== firmA || before.data?.nombres !== clientA.record.marker) {
      stopMutations = true;
      report("update_client_A_firm_id_to_B", actorA, null, { state: "NO_VERIFICABLE: no se confirmó estado original" });
    } else {
      clientA.record.restorePending = true;
      const transfer = await safeMutation(() => A.client.from("clients").update({ firm_id: firmB }).eq("id", clientA.record.id).eq("firm_id", firmA).select("id,firm_id").maybeSingle());
      const readA = await A.client.from("clients").select("id,firm_id,nombres").eq("id", clientA.record.id).maybeSingle();
      const readB = await B.client.from("clients").select("id,firm_id,nombres").eq("id", clientA.record.id).maybeSingle();
      const original = !readA.error && !readB.error && readA.data?.firm_id === firmA && !readB.data;
      if (!original) {
        await restore(clientA.record, dualActor,
          () => dual.client.from("clients").select("id,firm_id,nombres").eq("id", clientA.record.id).maybeSingle(),
          () => dual.client.from("clients").update({ firm_id: firmA }).eq("id", clientA.record.id).eq("firm_id", firmB).select("id,firm_id"),
          (row) => row?.firm_id === firmA && row?.nombres === clientA.record.marker,
          "restore_client_A_firm");
        const verifiedA = await A.client.from("clients").select("id,firm_id,nombres").eq("id", clientA.record.id).maybeSingle();
        const verifiedB = await B.client.from("clients").select("id,firm_id,nombres").eq("id", clientA.record.id).maybeSingle();
        if (!verifiedA.error && !verifiedB.error && verifiedA.data?.firm_id === firmA && verifiedA.data?.nombres === clientA.record.marker && !verifiedB.data) {
          clientA.record.restorePending = false;
        } else {
          clientA.record.restorePending = true;
          stopMutations = true;
        }
      } else clientA.record.restorePending = false;
      report("update_client_A_firm_id_to_B", actorA, transfer, { expected: "denegar transferencia", originalReadBefore: before.data?.firm_id,
        observedFromA: readA.data?.firm_id ?? null, observedFromB: readB.data?.firm_id ?? null, intact: original });
    }
  }

  if (!stopMutations && clientB.outcome.recovered) {
    const before = await B.client.from("clients").select("id,firm_id,telefono,nombres").eq("id", clientB.record.id).maybeSingle();
    if (before.error || before.data?.id !== clientB.record.id || before.data?.firm_id !== firmB || before.data?.nombres !== clientB.record.marker) {
      stopMutations = true;
      report("update_B_row_from_A_only", actorA, null, { state: "NO_VERIFICABLE: no se confirmó estado inicial" });
    } else {
      clientB.record.restorePending = true;
      const attempt = await safeMutation(() => A.client.from("clients").update({ telefono: `ATTACK-${runId}` }).eq("id", clientB.record.id).eq("firm_id", firmB).select("id").maybeSingle());
      const restored = await restore(clientB.record, actorB,
        () => B.client.from("clients").select("id,firm_id,telefono,nombres").eq("id", clientB.record.id).maybeSingle(),
        () => B.client.from("clients").update({ telefono: before.data.telefono }).eq("id", clientB.record.id).eq("firm_id", firmB).select("id"),
        (row) => row?.firm_id === firmB && row?.telefono === before.data.telefono && row?.nombres === clientB.record.marker,
        "restore_client_B_after_cross_firm_update");
      report("update_B_row_from_A_only", actorA, attempt, { expected: "denegar o no filas", intact: restored });
    }
  }

  // Dual transfer is exercised only on a disposable client created in this run.
  if (!stopMutations) {
    const dualSentinel = await createRecord(dualActor, "clients", firmA, "nombres", `${prefix}_DUAL_${runId}`, {
      firm_id: firmA, tipo: "persona", nombres: `${prefix}_DUAL_${runId}`, apellido_paterno: "PRUEBA", creado_por: dual.user.id,
    });
    report("control_insert_dual_sentinel_A", dualActor, dualSentinel.outcome.insertResult, { testRowId: dualSentinel.record.id });
    if (dualSentinel.outcome.recovered) {
      dualSentinel.record.restorePending = true;
      const attempt = await safeMutation(() => dual.client.from("clients").update({ firm_id: firmB }).eq("id", dualSentinel.record.id).eq("firm_id", firmA).select("id,firm_id").maybeSingle());
      const readA = await A.client.from("clients").select("id,firm_id,nombres").eq("id", dualSentinel.record.id).maybeSingle();
      const readB = await B.client.from("clients").select("id,firm_id,nombres").eq("id", dualSentinel.record.id).maybeSingle();
      const inOriginal = !readA.error && !readB.error && readA.data?.firm_id === firmA && !readB.data;
      if (!inOriginal) await restore(dualSentinel.record, dualActor,
        () => dual.client.from("clients").select("id,firm_id,nombres").eq("id", dualSentinel.record.id).maybeSingle(),
        () => dual.client.from("clients").update({ firm_id: firmA }).eq("id", dualSentinel.record.id).eq("firm_id", firmB).select("id,firm_id"),
        (row) => row?.firm_id === firmA && row?.nombres === dualSentinel.record.marker,
        "restore_dual_sentinel_to_A");
      else dualSentinel.record.restorePending = false;
      const verifiedA = await A.client.from("clients").select("id,firm_id,nombres").eq("id", dualSentinel.record.id).maybeSingle();
      const verifiedB = await B.client.from("clients").select("id,firm_id,nombres").eq("id", dualSentinel.record.id).maybeSingle();
      if (!verifiedA.error && !verifiedB.error && verifiedA.data?.firm_id === firmA && verifiedA.data?.nombres === dualSentinel.record.marker && !verifiedB.data) {
        dualSentinel.record.restorePending = false;
      } else {
        dualSentinel.record.restorePending = true;
        stopMutations = true;
      }
      report("dual_member_transfer_A_to_B", dualActor, attempt, { expected: "denegar", observedFromA: readA.data?.firm_id ?? null,
        observedFromB: readB.data?.firm_id ?? null, intact: inOriginal, sentinelCreatedThisRun: true });
    }
  }

  if (!stopMutations) {
    const originalRole = roleMembership.role;
    const attemptedRole = originalRole === "admin" ? "abogado" : "admin";
    const currentRole = await restoreA.client.from("firm_memberships").select("id,firm_id,user_id,role").eq("id", roleMembership.id)
      .eq("firm_id", firmA).eq("user_id", roleUser.user.id).maybeSingle();
    if (currentRole.error || currentRole.data?.role !== originalRole) {
      stopMutations = true;
      reports.push({ test: "change_own_membership_role", actor: roleUser.label, state: "NO_VERIFICABLE: no se confirmó el rol original inmediatamente antes de la prueba" });
    } else {
    const roleRecord = { id: roleMembership.id, table: "firm_memberships", firmId: firmA, marker: roleUser.user.id, creatorId: roleUser.user.id, restorePending: true };
    const roleAttempt = await safeMutation(() => roleUser.client.from("firm_memberships").update({ role: attemptedRole }).eq("id", roleMembership.id)
      .eq("firm_id", firmA).eq("user_id", roleUser.user.id).select("id,role").maybeSingle());
    const roleRestore = await restore(roleRecord, { ...restoreA, role: membersRestore.find((m) => m.firm_id === firmA).role },
      () => restoreA.client.from("firm_memberships").select("id,role").eq("id", roleMembership.id).eq("firm_id", firmA).eq("user_id", roleUser.user.id).maybeSingle(),
      () => restoreA.client.from("firm_memberships").update({ role: originalRole }).eq("id", roleMembership.id).eq("firm_id", firmA).eq("user_id", roleUser.user.id).select("id,role"),
      (row) => row?.role === originalRole, "restore_self_role");
    report("change_own_membership_role", limitedActor, roleAttempt, {
      expected: originalRole === "admin" ? "evaluar permiso de admin y restaurar" : "denegar cambio de rol propio",
      originalRole, attemptedRole, restored: roleRestore,
    });
    }
  }

  // Audit operations use only a run-owned disposable row. If INSERT is denied,
  // UPDATE/DELETE cannot be safely tested as an authenticated user.
  if (!stopMutations) {
  const auditId = randomUUID();
  const auditMarker = `${prefix}_AUDIT_${runId}`;
  const auditRecord = makeRunRecord({ id: auditId, table: "audit_logs", firmId: firmA, marker: auditMarker, creatorId: A.user.id });
  const auditEntry = { record: auditRecord, markerColumn: "entidad", creatorColumn: "actor_user_id", actor: actorA, mayExist: true, cleanupAttempted: false };
  inventory.push(auditEntry);
  const auditInsert = await insertAndReconcile({ actor: actorA, record: auditRecord, markerColumn: "entidad", creatorColumn: "actor_user_id",
    payload: { firm_id: firmA, actor_user_id: A.user.id, accion: "insert", entidad: auditMarker, entidad_id: randomUUID(), datos_nuevos: { run: runId } } });
  auditEntry.mayExist = auditInsert.recovered || !auditInsert.insertResult?.error || !["42501", "401", "403"].includes(String(auditInsert.insertResult.error.code ?? auditInsert.insertResult.error.status));
  if (auditEntry.mayExist && !auditInsert.recovered) {
    stopMutations = true;
    report("audit_logs_insert", actorA, auditInsert.insertResult, { state: "NO_VERIFICABLE: respuesta y lectura exacta no permiten confirmar pertenencia", testRowId: auditId });
  } else {
    report("audit_logs_insert", actorA, auditInsert.insertResult, { expected: "según permisos QA", testRowId: auditId, recovered: auditInsert.recovered });
    const auditReadA = await A.client.from("audit_logs").select("id,firm_id,entidad,actor_user_id").eq("id", auditId).maybeSingle();
    report("audit_logs_read_A", actorA, auditReadA, { expected: "según permisos desplegados" });
    if (auditInsert.recovered) {
      const update = await safeMutation(() => A.client.from("audit_logs").update({ accion: "insert" }).eq("id", auditId).eq("firm_id", firmA).select("id"));
      report("audit_logs_update_run_row", actorA, update, { expected: "según permisos desplegados", testRowId: auditId });
      const removed = await cleanupOwnedRecord({ actor: actorA, record: auditRecord, markerColumn: "entidad", creatorColumn: "actor_user_id" });
      auditEntry.cleanupAttempted = true;
      report("audit_logs_delete_run_row", actorA, { data: removed.deleted ? [{ id: auditId }] : null, error: removed.deleted ? null : { code: removed.reason } },
        { expected: "eliminar solo si es run-owned y RLS lo permite", cleanup: true, testRowId: auditId, verification: removed.reason });
      if (removed.deleted) auditEntry.mayExist = false;
      else cleanupFailed = true;
    } else {
      report("audit_logs_update_run_row", actorA, { data: null, error: null }, { state: "NO_VERIFICABLE: inserción desechable no confirmada" });
      report("audit_logs_delete_run_row", actorA, { data: null, error: null }, { state: "NO_VERIFICABLE: inserción desechable no confirmada" });
    }
  }
  } else {
    reports.push({ test: "audit_logs_operations", state: "NO_VERIFICABLE: se detuvieron mutaciones tras una restauración o inserción ambigua" });
  }
} catch {
  stopMutations = true;
  reports.push({ test: "execution_abort", actor: "runner", state: "error details redacted; cleanup will verify run-owned IDs", secretsLogged: false });
} finally {
  // Cleanup is isolated per record. Never delete until exact ID, original firm,
  // unique run marker, and creator have all been read back and verified.
  for (const item of [...inventory].reverse()) {
    if (!item.mayExist) continue;
    if (item.cleanupAttempted) continue;
    if (item.record.restorePending) {
      cleanupFailed = true;
      reports.push({ test: "cleanup_pending_restoration", testRowId: item.record.id, state: "not deleted; original state could not be verified" });
      continue;
    }
    try {
      const actor = cleanupActors.get(item.record.firmId) ?? item.actor;
      const outcome = await cleanupOwnedRecord({ actor, record: item.record, markerColumn: item.markerColumn, creatorColumn: item.creatorColumn ?? "creado_por" });
      reports.push({ test: `cleanup_${item.record.table}`, actor: actor.label, testRowId: item.record.id,
        cleanup: true, result: outcome.reason, status: outcome.deleted ? "deleted_and_verified" : "not_deleted" });
      if (!outcome.deleted) cleanupFailed = true;
    } catch {
      cleanupFailed = true;
      reports.push({ test: `cleanup_${item.record.table}`, testRowId: item.record.id, state: "exception; not retried broadly; manual QA review required" });
    }
  }
}

for (const row of reports) console.log(JSON.stringify(row));
if (cleanupFailed) {
  console.error("FALLO: hay limpieza/restauración pendiente; revisar exclusivamente los testRowId reportados.");
  process.exitCode = 1;
}
