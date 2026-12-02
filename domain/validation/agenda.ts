import { LIMITES_TEXTO } from "./limitesTexto";

export const RECORDATORIO_MIN_MINUTOS = 0;
export const RECORDATORIO_MAX_MINUTOS = 43200;

export function validarRangoEvento(inicio: string, fin: string): string | null {
  const inicioMs = Date.parse(inicio);
  const finMs = Date.parse(fin);
  if (!Number.isFinite(inicioMs) || !Number.isFinite(finMs)) {
    return "Ingresa una fecha y hora de inicio y fin válidas.";
  }
  if (finMs <= inicioMs) {
    return "La fecha y hora de finalización debe ser posterior al inicio.";
  }
  return null;
}

export function validarDetallesAgenda(
  ubicacion?: string | null,
  recordatorioMinutos?: number | null,
): string | null {
  if (
    ubicacion !== undefined &&
    ubicacion !== null &&
    ubicacion.trim().length > LIMITES_TEXTO.agenda_events.ubicacion
  ) {
    return `La sala o ubicación no puede superar ${LIMITES_TEXTO.agenda_events.ubicacion} caracteres.`;
  }
  if (recordatorioMinutos !== undefined && recordatorioMinutos !== null) {
    if (
      !Number.isInteger(recordatorioMinutos) ||
      recordatorioMinutos < RECORDATORIO_MIN_MINUTOS ||
      recordatorioMinutos > RECORDATORIO_MAX_MINUTOS
    ) {
      return `El recordatorio debe estar entre ${RECORDATORIO_MIN_MINUTOS} y ${RECORDATORIO_MAX_MINUTOS} minutos.`;
    }
  }
  return null;
}

export function puedeEliminarEvento(rol: string, usuarioId: string, creadoPor: string | null): boolean {
  return rol === "admin" || (!!usuarioId && usuarioId === creadoPor);
}

export function fechaInicialCalendario(fecha: Date, todoElDia: boolean): string {
  const inicio = new Date(fecha);
  if (todoElDia) inicio.setHours(9, 0, 0, 0);
  return inicio.toISOString();
}
