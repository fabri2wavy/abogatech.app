import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cleanupOwnedRecord, insertAndReconcile, makeRunRecord, restoreAndVerify, validateProjectIdentity,
} from "../scripts/security-qa-lib.mjs";

const qa = "abcdefghij1234";
const prod = "zyxwvutsrq9876";
const validUrl = `https://${qa}.supabase.co`;

test("identity rejects matching QA and production refs", () => {
  assert.equal(validateProjectIdentity({ urlValue: validUrl, qaRef: qa, productionRef: qa, marker: "QA" }).ok, false);
});
test("identity rejects absent QA and production refs", () => {
  assert.equal(validateProjectIdentity({ urlValue: validUrl, qaRef: null, productionRef: prod, marker: "QA" }).ok, false);
  assert.equal(validateProjectIdentity({ urlValue: validUrl, qaRef: qa, productionRef: null, marker: "QA" }).ok, false);
});
test("identity rejects a host different from the pinned project", () => {
  assert.equal(validateProjectIdentity({ urlValue: `https://${prod}.supabase.co`, qaRef: qa, productionRef: prod, marker: "QA" }).ok, false);
});
test("identity rejects an empty marker", () => {
  assert.equal(validateProjectIdentity({ urlValue: validUrl, qaRef: qa, productionRef: prod, marker: " " }).ok, false);
});
test("identity rejects URL credentials, query, fragment, path and non-HTTPS", () => {
  for (const urlValue of [
    `https://user:pass@${qa}.supabase.co`, `${validUrl}?x=1`, `${validUrl}#fragment`,
    `${validUrl}/other`, `http://${qa}.supabase.co`,
  ]) {
    assert.equal(validateProjectIdentity({ urlValue, qaRef: qa, productionRef: prod, marker: "QA" }).ok, false, urlValue);
  }
});

function actorWith({ row, deleteResult = { data: [{ id: "run-id" }], error: null }, deleteThrows = false }) {
  const calls = [];
  const actor = { label: "mock", client: { from(table) {
    return {
      select(columns) { calls.push(["select", table, columns]); return this; },
      eq(column, value) { calls.push(["eq", column, value]); return this; },
      async maybeSingle() { return { data: row, error: null }; },
      delete() { calls.push(["delete", table]); if (deleteThrows) throw new Error("mock delete failure"); return this; },
      then(resolve, reject) { return Promise.resolve(deleteResult).then(resolve, reject); },
    };
  } } };
  return { actor, calls };
}
function runRecord(overrides = {}) {
  return makeRunRecord({ id: "run-id", table: "clients", firmId: "firm-a", marker: "QA_RUN_1", creatorId: "user-a", ...overrides });
}

test("cleanup refuses an ID owned by another run", async () => {
  const { actor, calls } = actorWith({ row: { id: "run-id", firm_id: "firm-a", nombres: "OTHER", creado_por: "user-a" } });
  const result = await cleanupOwnedRecord({ actor, record: runRecord(), markerColumn: "nombres" });
  assert.deepEqual(result, { deleted: false, reason: "ownership_mismatch" });
  assert.equal(calls.some(([name]) => name === "delete"), false);
});
test("cleanup refuses a run row transferred to another firm", async () => {
  const { actor, calls } = actorWith({ row: { id: "run-id", firm_id: "firm-b", nombres: "QA_RUN_1", creado_por: "user-a" } });
  const result = await cleanupOwnedRecord({ actor, record: runRecord(), markerColumn: "nombres" });
  assert.deepEqual(result, { deleted: false, reason: "ownership_mismatch" });
  assert.equal(calls.some(([name]) => name === "delete"), false);
});
test("cleanup treats delete exceptions as pending and never broadens the predicate", async () => {
  const { actor, calls } = actorWith({ row: { id: "run-id", firm_id: "firm-a", nombres: "QA_RUN_1", creado_por: "user-a" }, deleteThrows: true });
  const result = await cleanupOwnedRecord({ actor, record: runRecord(), markerColumn: "nombres" });
  assert.deepEqual(result, { deleted: false, reason: "delete_exception" });
  assert.ok(calls.some(([, column, value]) => column === "id" && value === "run-id"));
});
test("cleanup verifies successful deletion after exact ID and firm checks", async () => {
  const calls = [];
  let firstLookup = true;
  const actor = { client: { from(table) {
    const chain = {
      select(columns) { calls.push(["select", table, columns]); return this; },
      eq(column, value) { calls.push(["eq", column, value]); return this; },
      async maybeSingle() { if (firstLookup) { firstLookup = false; return { data: { id: "run-id", firm_id: "firm-a", nombres: "QA_RUN_1", creado_por: "user-a" } }; } return { data: null, error: null }; },
      delete() { calls.push(["delete", table]); return this; },
      then(resolve, reject) { return Promise.resolve({ data: [{ id: "run-id" }], error: null }).then(resolve, reject); },
    };
    return chain;
  } } };
  const result = await cleanupOwnedRecord({ actor, record: runRecord(), markerColumn: "nombres" });
  assert.equal(result.deleted, true);
  assert.ok(calls.some(([, column, value]) => column === "firm_id" && value === "firm-a"));
});

test("insert reconciliation finds a committed insert when its response was lost", async () => {
  const record = runRecord();
  const actor = { client: { from() { return {
    insert() { return this; }, select() { return this; },
    async maybeSingle() { return { data: { id: "run-id" }, error: { code: "NETWORK_LOST", status: 0 } }; },
    eq() { return this; },
    async lookup() { return null; },
  }; } } };
  // Use a request-aware mock: insert returns a lost response; exact-ID lookup
  // returns the committed row after the insert request.
  let inserted = false;
  actor.client.from = () => ({
    insert() { inserted = true; return this; }, select() { return this; }, eq() { return this; },
    async maybeSingle() {
      if (!inserted) return { data: null, error: null };
      if (inserted === true) { inserted = "looked_up"; return { data: { id: "run-id" }, error: { code: "NETWORK_LOST", status: 0 } }; }
      return { data: { id: "run-id", firm_id: "firm-a", nombres: "QA_RUN_1", creado_por: "user-a" }, error: null };
    },
  });
  const result = await insertAndReconcile({ actor, record, markerColumn: "nombres", payload: {} });
  assert.equal(result.recovered, true);
});

test("restore verifies original state after the update response is lost", async () => {
  let reads = 0;
  const result = await restoreAndVerify({
    read: async () => ({ data: ++reads === 1 ? { role: "admin" } : { role: "abogado" }, error: null }),
    restore: async () => { throw new Error("response lost after commit"); },
    isOriginal: (row) => row?.role === "abogado",
  });
  assert.equal(result.restored, true);
});
test("restore failure is reported without throwing", async () => {
  const result = await restoreAndVerify({
    read: async () => ({ data: { role: "admin" }, error: null }),
    restore: async () => { throw new Error("restore failed"); },
    isOriginal: (row) => row?.role === "abogado",
  });
  assert.equal(result.restored, false);
});
test("--plan runs without credentials and makes no Supabase request", () => {
  const result = spawnSync(process.execPath, ["scripts/security-qa.mjs", "--plan"], {
    cwd: process.cwd(), env: {}, encoding: "utf8", timeout: 5000,
  });
  assert.equal(result.status, 0, result.stderr);
  const plan = JSON.parse(result.stdout);
  assert.equal(plan.network, false);
  assert.equal(plan.authentication, false);
  assert.equal(plan.writes, false);
  assert.equal(plan.deletes, false);
  assert.ok(plan.operations.some((item) => item.table === "audit_logs"));
});
