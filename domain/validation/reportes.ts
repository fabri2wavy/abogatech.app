import { z } from 'zod';

export const filtroReporteSchema = z.object({
  desde: z.iso.date('Selecciona una fecha inicial válida.'),
  hasta: z.iso.date('Selecciona una fecha final válida.'),
  moneda: z.enum(['BOB', 'USD']),
}).refine((filtro) => filtro.desde <= filtro.hasta, { message: 'La fecha final no puede ser anterior a la inicial.' });
export type FiltroReporte = z.infer<typeof filtroReporteSchema>;

export function fechaBolivia(fecha: string) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return fecha;
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/La_Paz', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(fecha));
}
export function dentroDelPeriodo(fecha: string, filtro: FiltroReporte) {
  const dia = fechaBolivia(fecha);
  return dia >= filtro.desde && dia <= filtro.hasta;
}
