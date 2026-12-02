import { browserContext } from "../backend/browser";
import { check, fullName, message, type FirmContext } from "../backend/context";
import { byIds, list, one, update, remove, profiles } from "../backend/data";
import { consultarPaginaExpedientes } from "../backend/casos-lectura";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Rows } from "@/domain/types/database";
import {
  mapCase,
  mapClient,
  caseFields,
  mappedFields,
} from "../backend/mappers";
import type { Expediente } from "@/domain/entities/Expediente";
import { validarLongitudes } from '@/domain/validation/limitesTexto';

async function hydrateCases(db: SupabaseClient, ctx: FirmContext, caseRows: Rows["cases"][]) {
  if (caseRows.length === 0) return [];
  const caseIds = [...new Set(caseRows.map((c) => c.id))];
  const clientIds = [...new Set(caseRows.map((c) => c.client_id).filter(Boolean))];
  const [clients, assignRes] = await Promise.all([
    byIds(db, ctx, "clients", clientIds),
    db
      .from("case_members")
      .select("*")
      .eq("firm_id", ctx.firmId)
      .in("case_id", caseIds)
      .eq("activo", true)
      .eq("role", "responsable"),
  ]);
  check(assignRes.error);
  const assignments = (assignRes.data ?? []) as Rows["case_members"][];
  const membershipIds = [...new Set(assignments.map((a) => a.membership_id).filter(Boolean))];
  const members = membershipIds.length ? await byIds(db, ctx, "firm_memberships", membershipIds) : [];
  const p = await profiles(
    db,
    members.map((m) => m.user_id),
  );
  return caseRows.map((c) => {
    const client = clients.find((cl) => cl.id === c.client_id);
    const assigned = assignments.find((a) => a.case_id === c.id);
    const member = members.find((m) => m.id === assigned?.membership_id);
    const name = client
      ? mapClient(client).nombreCompleto
      : "Cliente no disponible";
    return {
      ...mapCase(c),
      nombreCliente: name,
      cliente: {
        id: c.client_id,
        nombre_completo: name,
        nombres: client?.nombres ?? "",
        apellido_paterno: client?.apellido_paterno ?? "",
        apellido_materno: client?.apellido_materno ?? "",
        telefono: client?.telefono ?? "",
        email: client?.email ?? "",
      },
      abogado_id: member?.user_id,
      abogado_nombre: member
        ? fullName(p.get(member.user_id))
        : "Sin asignar",
    };
  });
}

async function hydrated(archived?: boolean) {
  const { db, ctx } = await browserContext();
  const cases = (await list(db, ctx, "cases")).filter(
    (c) => archived === undefined || c.archivado === archived,
  );
  const result = await hydrateCases(db, ctx, cases);
  return result.sort((a, b) => b.fechaCreacion.getTime() - a.fechaCreacion.getTime());
}
export async function obtenerPaginaExpedientes(
  pagina: number,
  busqueda = "",
  materia = "",
) {
  const { db, ctx } = await browserContext();
  const { filas, total, porPagina } = await consultarPaginaExpedientes(db, ctx, {
    pagina,
    busqueda,
    materia,
  });
  return {
    expedientes: await hydrateCases(db, ctx, filas),
    total,
    porPagina,
  };
}
export async function obtenerExpedientes() {
  return hydrated(false);
}
export async function obtenerExpedientesArchivados() {
  return hydrated(true);
}
export async function obtenerExpedientePorId(id: string) {
  const { db, ctx } = await browserContext();
  const res = await db
    .from("cases")
    .select("*")
    .eq("firm_id", ctx.firmId)
    .eq("id", id)
    .maybeSingle();
  check(res.error);
  if (!res.data) return null;
  const rows = await hydrateCases(db, ctx, [res.data as Rows["cases"]]);
  return rows[0] ?? null;
}
export async function crearExpediente(
  datos: Omit<
    Expediente,
    "id" | "fechaCreacion" | "fechaActualizacion" | "estado"
  >,
): Promise<Expediente | null> {
  validarLongitudes('cases', mappedFields(datos, caseFields));
  const { db, ctx } = await browserContext();
  if (
    datos.historialJuzgados ||
    datos.oficiosSolicitados ||
    datos.medidasPreviasRemate
  )
    throw new Error(
      "La base suministrada no tiene los campos de historial de juzgados, oficios ni medidas previas al remate.",
    );
  const r = await db.rpc("app_save_case", {
    p_firm_id: ctx.firmId,
    p_id: null,
    p_fields: mappedFields(datos, caseFields),
    p_assignee:
      datos.abogado_id || (ctx.role === "abogado" ? ctx.userId : null),
    p_set_assignee: true,
  });
  check(r.error);
  return mapCase(r.data);
}
export async function actualizarExpediente(
  id: string,
  datos: Partial<Omit<Expediente, "estado">> & { estado?: string },
): Promise<boolean> {
  validarLongitudes('cases', mappedFields(datos, caseFields));
  const { db, ctx } = await browserContext();
  if (
    datos.historialJuzgados ||
    datos.oficiosSolicitados ||
    datos.medidasPreviasRemate
  )
    throw new Error(
      "Estos campos adicionales no existen en el esquema suministrado.",
    );
  const r = await db.rpc("app_save_case", {
    p_firm_id: ctx.firmId,
    p_id: id,
    p_fields: mappedFields(datos, caseFields),
    p_assignee: datos.abogado_id || null,
    p_set_assignee: datos.abogado_id !== undefined,
  });
  check(r.error);
  return true;
}
export async function obtenerTotalExpedientes(): Promise<number> {
  const { db, ctx } = await browserContext();
  const r = await db
    .from("cases")
    .select("id", { count: "exact", head: true })
    .eq("firm_id", ctx.firmId)
    .eq("archivado", false);
  check(r.error);
  return r.count ?? 0;
}
export async function archivarExpediente(id: string): Promise<boolean> {
  const { db, ctx } = await browserContext();
  await update(db, ctx, "cases", id, {
    archivado: true,
    archivado_at: new Date().toISOString(),
    archivado_por: ctx.userId,
  });
  return true;
}
export async function restaurarExpediente(id: string): Promise<boolean> {
  const { db, ctx } = await browserContext();
  await update(db, ctx, "cases", id, {
    archivado: false,
    archivado_at: null,
    archivado_por: null,
  });
  return true;
}
export async function eliminarExpedienteDefinitivo(
  id: string,
): Promise<{ success: boolean; error?: string }> {
  try {
    const { db, ctx } = await browserContext();
    const c = await one(db, ctx, "cases", id);
    if (!c.archivado)
      throw new Error("Archiva el expediente antes de eliminarlo.");
    const docs = await db
      .from("documents")
      .select("id")
      .eq("firm_id", ctx.firmId)
      .eq("case_id", id)
      .limit(1);
    check(docs.error);
    if (docs.data?.length)
      throw new Error(
        "Elimina primero los documentos del expediente para conservar la coherencia con Storage.",
      );
    await remove(db, ctx, "cases", id);
    return { success: true };
  } catch (e) {
    return { success: false, error: message(e) };
  }
}
