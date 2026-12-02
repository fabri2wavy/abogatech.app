export function validateProjectIdentity({ urlValue, qaRef, productionRef, marker }) {
  if (typeof qaRef !== "string" || !/^[a-z0-9]{10,30}$/.test(qaRef)) {
    return { ok: false, reason: "QA project ref is missing or invalid in the reviewed config." };
  }
  if (typeof productionRef !== "string" || !/^[a-z0-9]{10,30}$/.test(productionRef) || qaRef === productionRef) {
    return { ok: false, reason: "QA and production project refs must be valid and different." };
  }
  if (typeof marker !== "string" || !marker.trim()) {
    return { ok: false, reason: "QA marker must be non-empty." };
  }

  let url;
  try {
    url = new URL(urlValue);
  } catch {
    return { ok: false, reason: "Supabase URL is invalid." };
  }
  if (
    url.protocol !== "https:" ||
    url.hostname !== `${qaRef}.supabase.co` ||
    url.username || url.password || url.search || url.hash ||
    (url.port && url.port !== "443") ||
    (url.pathname !== "/" && url.pathname !== "")
  ) {
    return { ok: false, reason: "Supabase URL does not exactly match the pinned QA project host." };
  }
  return { ok: true, url };
}

export function makeRunRecord({ id, table, firmId, marker, creatorId, payload }) {
  if (!id || !table || !firmId || !marker || !creatorId) throw new Error("Incomplete run record.");
  return { id, table, firmId, marker, creatorId, payload, restorePending: false };
}

export async function insertAndReconcile({ actor, record, markerColumn, creatorColumn = "creado_por", payload }) {
  const insertResult = await actor.client.from(record.table)
    .insert({ ...payload, id: record.id }).select("id").maybeSingle();
  // Always read the pre-generated exact UUID after an insert attempt. This also
  // recovers the committed-but-response-lost case without searching by prefix.
  let lookup;
  try {
    lookup = await actor.client.from(record.table).select(`id,firm_id,${markerColumn},${creatorColumn}`)
      .eq("id", record.id).maybeSingle();
  } catch {
    return { insertResult, recovered: false, lookupFailed: true };
  }
  const row = lookup?.data;
  const recovered = Boolean(row && row.id === record.id && row.firm_id === record.firmId &&
    row[markerColumn] === record.marker && row[creatorColumn] === record.creatorId);
  return { insertResult, recovered, row: recovered ? row : null, lookupError: lookup?.error ?? null };
}

export async function cleanupOwnedRecord({ actor, record, markerColumn, creatorColumn = "creado_por" }) {
  // ID lookup only; never broad-delete by name, marker, or firm.
  let lookup;
  try {
    lookup = await actor.client.from(record.table)
      .select(`id,firm_id,${markerColumn},${creatorColumn}`).eq("id", record.id).maybeSingle();
  } catch {
    return { deleted: false, reason: "lookup_failed" };
  }
  const row = lookup?.data;
  if (lookup?.error || !row) return { deleted: false, reason: lookup?.error ? "lookup_error" : "not_found" };
  if (row.id !== record.id || row.firm_id !== record.firmId ||
      row[markerColumn] !== record.marker || row[creatorColumn] !== record.creatorId) {
    return { deleted: false, reason: "ownership_mismatch" };
  }
  try {
    const result = await actor.client.from(record.table).delete()
      .eq("id", record.id).eq("firm_id", record.firmId).select("id");
    if (result.error || result.data?.length !== 1 || result.data[0]?.id !== record.id) {
      return { deleted: false, reason: result.error ? "delete_error" : "delete_not_confirmed" };
    }
    const verify = await actor.client.from(record.table).select("id").eq("id", record.id).maybeSingle();
    if (verify.error || verify.data) return { deleted: false, reason: "delete_verification_failed" };
    return { deleted: true, reason: "deleted_and_verified" };
  } catch {
    return { deleted: false, reason: "delete_exception" };
  }
}

export async function restoreAndVerify({ read, restore, isOriginal }) {
  try {
    const current = await read();
    if (current?.error) return { restored: false, reason: "read_failed" };
    if (isOriginal(current?.data)) return { restored: true, alreadyOriginal: true };
    try { await restore(); } catch { /* reconcile below; initial response may be lost */ }
    const verified = await read();
    if (!verified?.error && isOriginal(verified?.data)) return { restored: true };
    return { restored: false, reason: "restore_not_verified" };
  } catch {
    return { restored: false, reason: "restore_exception" };
  }
}

export const QA_PLAN = Object.freeze([
  { table: "clients", firms: ["Firma A", "Firma B"], accounts: ["ABOGATECH_QA_USER_A", "ABOGATECH_QA_USER_B", "ABOGATECH_QA_DUAL_USER", "ABOGATECH_QA_ROLE_USER"], operations: ["INSERT", "UPDATE firm_id", "UPDATE cross-firm row", "DELETE own run rows"], roles: ["A admin", "B admin", "dual-member", "limited A"], cleanup: "only pre-generated UUIDs verified by firm, marker and creator" },
  { table: "cases", firms: ["Firma A", "Firma B"], accounts: ["ABOGATECH_QA_USER_A", "ABOGATECH_QA_USER_B"], operations: ["INSERT", "DELETE own run rows"], roles: ["A admin", "B admin"], cleanup: "only pre-generated UUIDs verified by firm, marker and creator" },
  { table: "firm_memberships", firms: ["Firma A"], accounts: ["ABOGATECH_QA_ROLE_USER", "ABOGATECH_QA_RESTORE_ADMIN_A"], operations: ["UPDATE own role", "restore via separate A admin"], roles: ["limited A", "separate A admin"], cleanup: "restore original role and verify before continuing" },
  { table: "audit_logs", firms: ["Firma A"], accounts: ["ABOGATECH_QA_USER_A"], operations: ["SELECT", "INSERT disposable run row", "UPDATE disposable run row", "DELETE disposable run row if insert is permitted"], roles: ["A admin"], cleanup: "never target any row that predates the run" },
  { table: "clients (dual sentinel)", firms: ["Firma A", "Firma B"], accounts: ["ABOGATECH_QA_DUAL_USER", "ABOGATECH_QA_USER_A", "ABOGATECH_QA_USER_B"], operations: ["INSERT in A", "attempt firm transfer to B", "read from A and B", "restore if transferred"], roles: ["dual-member"], cleanup: "restore to A, verify ownership, then verified run-only cleanup" },
]);

export function planOutput({ qaProjectRef = null } = {}) {
  return {
    mode: "plan",
    network: false,
    authentication: false,
    writes: false,
    deletes: false,
    qaProjectRef: qaProjectRef ?? QA_PROJECT_REF_PLACEHOLDER,
    operations: QA_PLAN,
    auditNote: "If the run-owned audit insert is denied or cannot be verified, audit update/delete are NO_VERIFICABLE; no pre-existing audit row is used.",
  };
}

// Kept independent of process.env so tests and --plan work without credentials.
const QA_PROJECT_REF_PLACEHOLDER = "not configured; execution blocked until reviewed QA ref is pinned";
