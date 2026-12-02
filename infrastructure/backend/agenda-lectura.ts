import type { SupabaseClient } from '@supabase/supabase-js';
import type { Rows } from '@/domain/types/database';
import type { TipoEventoAgenda } from '@/domain/entities/EventoAgenda';
import { check, type FirmContext } from './context';
import { normalizarBusqueda } from '@/domain/validation/paginacion';

export interface FiltrosAgenda {
  abogadoId?: string;
  fechaInicio?: string;
  /** Fin exclusivo del período visible. Se incluyen eventos que solapan el período. */
  fechaFin?: string;
  tipo?: TipoEventoAgenda;
  busqueda?: string;
}

export async function consultarFilasAgenda(db: SupabaseClient, ctx: FirmContext, filtros: FiltrosAgenda = {}) {
  for (const date of [filtros.fechaInicio, filtros.fechaFin]) {
    if (date && !Number.isFinite(Date.parse(date))) throw new Error('El período de agenda no es válido.');
  }
  if (filtros.fechaInicio && filtros.fechaFin && Date.parse(filtros.fechaInicio) >= Date.parse(filtros.fechaFin)) throw new Error('El período de agenda no es válido.');
  let membership: string | undefined;
  if (filtros.abogadoId) {
    const response = await db.from('firm_memberships').select('id').eq('firm_id', ctx.firmId).eq('user_id', filtros.abogadoId).eq('status', 'activo').maybeSingle();
    check(response.error);
    if (!response.data) return [];
    membership = response.data.id;
  }
  const result: Rows['agenda_events'][] = [];
  for (let offset = 0; ; offset += 250) {
    let query = db.from('agenda_events').select('*').eq('firm_id', ctx.firmId);
    if (membership) query = query.eq('assigned_membership_id', membership);
    if (filtros.fechaInicio) query = query.gt('fecha_fin', filtros.fechaInicio);
    if (filtros.fechaFin) query = query.lt('fecha_inicio', filtros.fechaFin);
    if (filtros.tipo) query = query.eq('tipo', filtros.tipo);
    for (const term of normalizarBusqueda(filtros.busqueda ?? '').split(/\s+/).filter(Boolean)) query = query.ilike('titulo', `%${term}%`);
    const response = await query.order('fecha_inicio').order('id').range(offset, offset + 249);
    check(response.error);
    const rows = (response.data ?? []) as Rows['agenda_events'][];
    result.push(...rows);
    if (rows.length < 250) return result;
  }
}
