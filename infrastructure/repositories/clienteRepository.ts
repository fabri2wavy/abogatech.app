import { browserContext } from "../backend/browser";
import { check, message } from "../backend/context";
import { list, one, remove } from "../backend/data";
import {
  mapClient,
  mapCase,
} from "../backend/mappers";
import type { Cliente } from "@/domain/entities/Cliente";
import type { Expediente } from "@/domain/entities/Expediente";
import { CLIENTES_POR_PAGINA, normalizarBusqueda, rangoPagina } from "@/domain/validation/paginacion";

export async function obtenerPaginaClientes(pagina: number, busqueda = '') {
  const { desde, hasta } = rangoPagina(pagina);
  const { db, ctx } = await browserContext();
  let query = db.from('clients').select('*', { count: 'exact' }).eq('firm_id', ctx.firmId);
  const terminos = normalizarBusqueda(busqueda).split(/\s+/).filter(Boolean);
  for (const termino of terminos) {
    query = query.or(['nombres', 'apellido_paterno', 'apellido_materno', 'nombre_empresa', 'email', 'telefono']
      .map((campo) => `${campo}.ilike.%${termino}%`).join(','));
  }
  const { data, error, count } = await query.order('created_at', { ascending: false }).order('id').range(desde, hasta);
  check(error);
  return { clientes: (data ?? []).map(mapClient), total: count ?? 0, porPagina: CLIENTES_POR_PAGINA };
}
export async function obtenerClientes(): Promise<Cliente[]> {
  const { db, ctx } = await browserContext();
  return (await list(db, ctx, "clients")).map(mapClient);
}
export async function obtenerClientePorId(id: string): Promise<Cliente | null> {
  const { db, ctx } = await browserContext();
  return mapClient(await one(db, ctx, "clients", id));
}
export async function obtenerExpedientesPorCliente(
  clienteId: string,
): Promise<Expediente[]> {
  const { db, ctx } = await browserContext();
  return (await list(db, ctx, "cases"))
    .filter((r) => r.client_id === clienteId)
    .map(mapCase);
}
export async function eliminarCliente(
  id: string,
): Promise<{ success: boolean; error?: string }> {
  try {
    const { db, ctx } = await browserContext();
    const r = await db
      .from("cases")
      .select("id")
      .eq("firm_id", ctx.firmId)
      .eq("client_id", id)
      .limit(1);
    check(r.error);
    if (r.data?.length) return { success: false, error: "HAS_CASES" };
    await remove(db, ctx, "clients", id);
    return { success: true };
  } catch (e) {
    return { success: false, error: message(e) };
  }
}
export async function obtenerTotalClientes(): Promise<number> {
  const { db, ctx } = await browserContext();
  const r = await db
    .from("clients")
    .select("id", { count: "exact", head: true })
    .eq("firm_id", ctx.firmId);
  check(r.error);
  return r.count ?? 0;
}
