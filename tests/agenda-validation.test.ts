import { test } from "node:test";
import assert from "node:assert/strict";
import { validarRangoEvento } from "../domain/validation/agenda";

test("agenda accepts a positive event range", () => {
  assert.equal(validarRangoEvento("2026-11-17T09:00", "2026-11-17T10:00"), null);
});

test("agenda rejects missing, invalid, equal and reversed dates", () => {
  assert.match(validarRangoEvento("", "2026-11-17T10:00") ?? "", /válidas/);
  assert.match(validarRangoEvento("not-a-date", "2026-11-17T10:00") ?? "", /válidas/);
  assert.match(validarRangoEvento("2026-11-17T10:00", "2026-11-17T10:00") ?? "", /posterior/);
  assert.match(validarRangoEvento("2026-11-17T11:00", "2026-11-17T10:00") ?? "", /posterior/);
});
