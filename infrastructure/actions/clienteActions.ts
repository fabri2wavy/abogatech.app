"use server";
import { serverContext } from "../backend/server";
import { one, update } from "../backend/data";
import { message, requireRole } from "../backend/context";
import { mappedFields, clientFields, mapClient } from "../backend/mappers";
import { insert } from "../backend/data";
import type { Rows } from "@/domain/types/database";
import { clienteInputSchema } from "@/domain/validation/cliente";
import type { Cliente } from "@/domain/entities/Cliente";

function validateCliente(input: unknown) {
  const parsed = clienteInputSchema.safeParse(input);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return { data: null, error: firstIssue?.message ?? "Revisa los datos del cliente." };
  }
  return { data: parsed.data, error: null };
}

export async function crearClienteAction(
  input: unknown,
): Promise<{ success: boolean; data?: Cliente; error?: string }> {
  const validation = validateCliente(input);
  if (!validation.data) return { success: false, error: validation.error ?? undefined };
  try {
    const { db, ctx } = await serverContext();
    requireRole(ctx, ["admin", "asociado_senior", "abogado"]);
    const row = await insert(db, ctx, "clients", {
      ...mappedFields(validation.data, clientFields),
      creado_por: ctx.userId,
    });
    return { success: true, data: mapClient(row) };
  } catch (error) {
    return { success: false, error: message(error) };
  }
}

export async function actualizarClienteAction(
  id: string,
  input: unknown,
): Promise<{ success: boolean; data?: Cliente; error?: string }> {
  const validation = validateCliente(input);
  if (!validation.data) return { success: false, error: validation.error ?? undefined };
  try {
    const { db, ctx } = await serverContext();
    requireRole(ctx, ["admin", "asociado_senior", "abogado"]);
    const row = await update(db, ctx, "clients", id, mappedFields(validation.data, clientFields) as Partial<Rows["clients"]>);
    return { success: true, data: mapClient(row) };
  } catch (error) {
    return { success: false, error: message(error) };
  }
}

export async function convertirClienteActivo(
  clienteId: string,
  datos: Record<string, unknown>,
): Promise<{ success: boolean; error?: string }> {
  try {
    const { db, ctx } = await serverContext();
    requireRole(ctx, ["admin", "asociado_senior", "abogado"]);
    const allowed = [
      "ci",
      "expedido",
      "fecha_nacimiento",
      "nacionalidad",
      "estado_civil",
      "profesion",
      "direccion",
      "telefono",
      "telefono_laboral",
      "direccion_oficina",
    ];
    const fields: Record<string, string | null> = {};
    for (const key of allowed)
      if (typeof datos[key] === "string" || datos[key] === null)
        fields[key] = datos[key] as string | null;
    const current = await one(db, ctx, "clients", clienteId);
    const merged = { ...current, ...fields, etapa_comercial: "activo" };
    const candidate: Record<string, unknown> = {};
    for (const [field, column] of Object.entries(clientFields)) {
      candidate[field] = merged[column as keyof typeof merged] ?? "";
    }
    const validation = validateCliente(candidate);
    if (!validation.data) return { success: false, error: validation.error ?? undefined };
    await update(db, ctx, "clients", clienteId,
      mappedFields(validation.data, clientFields) as Partial<Rows["clients"]>);
    return { success: true };
  } catch (e) {
    return { success: false, error: message(e) };
  }
}
