import { browserContext } from "../backend/browser";
import {
  byIds,
  one,
  insert,
  update,
  remove,
  profiles,
  membershipForUser,
} from "../backend/data";
import type {
  EventoAgenda,
  EventoAgendaDetallado,
} from "@/domain/entities/EventoAgenda";
import type { Rows } from "@/domain/types/database";
import {
  validarRangoEvento,
  validarDetallesAgenda,
  puedeEliminarEvento,
} from "@/domain/validation/agenda";
import { mapClient } from "../backend/mappers";
import { consultarFilasAgenda, type FiltrosAgenda } from "../backend/agenda-lectura";

export type { FiltrosAgenda } from "../backend/agenda-lectura";

type CrearEventoPayload = Omit<EventoAgenda, "id" | "creadoEn" | "creadoPor">;

function map(r: Rows["agenda_events"], userId = ""): EventoAgenda {
  return {
    id: r.id,
    titulo: r.titulo,
    descripcion: r.descripcion,
    tipoEvento: r.tipo as EventoAgenda["tipoEvento"],
    estado: r.estado as EventoAgenda["estado"],
    fechaInicio: r.fecha_inicio,
    fechaFin: r.fecha_fin,
    ubicacion: r.ubicacion ?? null,
    recordatorioMinutos: r.recordatorio_minutos ?? null,
    clienteId: r.client_id ?? null,
    expedienteId: r.case_id,
    asignadoA: userId,
    creadoPor: r.creado_por ?? "",
    creadoEn: r.created_at,
  };
}

export async function obtenerEventos(
  filtros?: FiltrosAgenda,
): Promise<EventoAgendaDetallado[]> {
  const { db, ctx } = await browserContext();
  const events = await consultarFilasAgenda(db, ctx, filtros);
  const [members, cases, clients] = await Promise.all([
    byIds(
      db,
      ctx,
      "firm_memberships",
      events.flatMap((e) => (e.assigned_membership_id ? [e.assigned_membership_id] : [])),
    ),
    byIds(
      db,
      ctx,
      "cases",
      events.flatMap((e) => (e.case_id ? [e.case_id] : [])),
    ),
    byIds(
      db,
      ctx,
      "clients",
      events.flatMap((e) => (e.client_id ? [e.client_id] : [])),
    ),
  ]);
  const p = await profiles(
    db,
    members.map((m) => m.user_id),
  );
  return events
    .map((r) => {
      const m = members.find((m) => m.id === r.assigned_membership_id);
      const person = p.get(m?.user_id ?? "");
      const c = cases.find((c) => c.id === r.case_id);
      const cl = clients.find((item) => item.id === r.client_id);
      return {
        ...map(r, m?.user_id),
        puedeEliminar: puedeEliminarEvento(ctx.role, ctx.userId, r.creado_por),
        cliente: cl ? { id: cl.id, nombreCompleto: mapClient(cl).nombreCompleto } : null,
        expediente: c ? { numeroCaso: c.numero_caso, titulo: c.titulo } : null,
        asignado: {
          nombres: person?.nombres ?? "",
          apellidoPaterno: person?.apellido_paterno ?? "",
          apellidoMaterno: person?.apellido_materno ?? "",
        },
      };
    })
    .sort((a, b) => Date.parse(a.fechaInicio) - Date.parse(b.fechaInicio));
}

export async function crearEvento(
  p: CrearEventoPayload,
): Promise<EventoAgenda> {
  const dateError = validarRangoEvento(p.fechaInicio, p.fechaFin);
  if (dateError) throw new Error(dateError);
  const detailsError = validarDetallesAgenda(p.ubicacion, p.recordatorioMinutos);
  if (detailsError) throw new Error(detailsError);
  const { db, ctx } = await browserContext();
  const m = p.asignadoA ? await membershipForUser(db, ctx, p.asignadoA) : null;
  const ubicacionLimpia = p.ubicacion?.trim() ? p.ubicacion.trim() : null;
  return map(
    await insert(db, ctx, "agenda_events", {
      titulo: p.titulo,
      descripcion: p.descripcion,
      tipo: p.tipoEvento,
      estado: p.estado,
      fecha_inicio: p.fechaInicio,
      fecha_fin: p.fechaFin,
      ubicacion: ubicacionLimpia,
      recordatorio_minutos: p.recordatorioMinutos ?? null,
      client_id: p.clienteId || null,
      case_id: p.expedienteId || null,
      assigned_membership_id: m?.id ?? null,
      creado_por: ctx.userId,
    }),
    p.asignadoA,
  );
}

export async function actualizarEvento(
  id: string,
  p: Partial<CrearEventoPayload>,
): Promise<void> {
  const detailsError = validarDetallesAgenda(p.ubicacion, p.recordatorioMinutos);
  if (detailsError) throw new Error(detailsError);
  const { db, ctx } = await browserContext();
  if (p.fechaInicio !== undefined || p.fechaFin !== undefined) {
    const actual = await one(db, ctx, "agenda_events", id);
    const dateError = validarRangoEvento(
      p.fechaInicio ?? actual.fecha_inicio,
      p.fechaFin ?? actual.fecha_fin,
    );
    if (dateError) throw new Error(dateError);
  }
  const fields: Partial<Rows["agenda_events"]> = {};
  if (p.titulo !== undefined) fields.titulo = p.titulo;
  if (p.descripcion !== undefined) fields.descripcion = p.descripcion;
  if (p.tipoEvento !== undefined) fields.tipo = p.tipoEvento;
  if (p.estado !== undefined) fields.estado = p.estado;
  if (p.fechaInicio !== undefined) fields.fecha_inicio = p.fechaInicio;
  if (p.fechaFin !== undefined) fields.fecha_fin = p.fechaFin;
  if (p.ubicacion !== undefined) {
    fields.ubicacion = p.ubicacion?.trim() ? p.ubicacion.trim() : null;
  }
  if (p.recordatorioMinutos !== undefined) {
    fields.recordatorio_minutos = p.recordatorioMinutos ?? null;
  }
  if (p.clienteId !== undefined) fields.client_id = p.clienteId || null;
  if (p.expedienteId !== undefined) fields.case_id = p.expedienteId || null;
  if (p.asignadoA !== undefined)
    fields.assigned_membership_id = p.asignadoA
      ? (await membershipForUser(db, ctx, p.asignadoA)).id
      : null;
  await update(db, ctx, "agenda_events", id, fields);
}

export async function eliminarEvento(id: string): Promise<void> {
  const { db, ctx } = await browserContext();
  const actual = await one(db, ctx, "agenda_events", id);
  if (!puedeEliminarEvento(ctx.role, ctx.userId, actual.creado_por)) {
    throw new Error("Solo el creador o un administrador puede eliminar este evento.");
  }
  await remove(db, ctx, "agenda_events", id);
}
