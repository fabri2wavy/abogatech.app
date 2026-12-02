import type { SupabaseClient } from '@supabase/supabase-js';
import type { Rows } from '@/domain/types/database';
import { CLIENTES_POR_PAGINA, normalizarBusqueda, rangoPagina } from '@/domain/validation/paginacion';
import { check, type FirmContext } from './context';

export interface FiltrosExpedientes {
  pagina: number;
  busqueda?: string;
  materia?: string;
  tamanio?: number;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function buscarClientesPorTermino(
  db: SupabaseClient,
  firmId: string,
  termino: string,
): Promise<string[]> {
  const res = await db
    .from('clients')
    .select('id')
    .eq('firm_id', firmId)
    .or(
      ['nombres', 'apellido_paterno', 'apellido_materno', 'nombre_empresa']
        .map((campo) => `${campo}.ilike.%${termino}%`)
        .join(','),
    )
    .limit(50);
  check(res.error);
  return (res.data ?? [])
    .map((row) => String((row as { id: string }).id))
    .filter((id) => UUID_RE.test(id));
}

export async function consultarPaginaExpedientes(
  db: SupabaseClient,
  ctx: FirmContext,
  filtros: FiltrosExpedientes,
): Promise<{ filas: Rows['cases'][]; total: number; porPagina: number }> {
  const tamanio = filtros.tamanio ?? CLIENTES_POR_PAGINA;
  const { desde, hasta } = rangoPagina(filtros.pagina, tamanio);
  const terminos = normalizarBusqueda(filtros.busqueda ?? '').split(/\s+/).filter(Boolean).slice(0, 6);
  const materia = filtros.materia?.trim();

  const matchesPerTerm = terminos.length
    ? await Promise.all(terminos.map((termino) => buscarClientesPorTermino(db, ctx.firmId, termino)))
    : [];

  let query = db
    .from('cases')
    .select('*', { count: 'exact' })
    .eq('firm_id', ctx.firmId)
    .eq('archivado', false);

  if (materia) {
    query = query.eq('materia', materia);
  }

  for (let i = 0; i < terminos.length; i++) {
    const termino = terminos[i];
    const filtrosTexto = ['numero_caso', 'titulo', 'parte_contraria', 'juzgado'].map(
      (campo) => `${campo}.ilike.%${termino}%`,
    );
    const clientMatches = matchesPerTerm[i] ?? [];
    if (clientMatches.length > 0) {
      filtrosTexto.push(`client_id.in.(${clientMatches.join(',')})`);
    }
    query = query.or(filtrosTexto.join(','));
  }

  const { data, error, count } = await query
    .order('created_at', { ascending: false })
    .order('id')
    .range(desde, hasta);

  check(error);
  return {
    filas: (data ?? []) as Rows['cases'][],
    total: count ?? 0,
    porPagina: tamanio,
  };
}
