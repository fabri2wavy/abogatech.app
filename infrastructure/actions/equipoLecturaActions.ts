'use server';
import { serverContext } from '../backend/server';
import { authAdmin } from '../backend/admin';
import { check, requireRole } from '../backend/context';
import { profiles } from '../backend/data';
import { normalizarBusqueda, rangoPagina } from '@/domain/validation/paginacion';
import type { MiembroEquipo } from '@/domain/entities/MiembroEquipo';

type TeamRow = { id: string; role: string; nombres: string; apellido_paterno: string; apellido_materno: string; telefono: string | null; cargo: string; especialidad: string | null; estado_laboral: MiembroEquipo['estadoLaboral'] };

export async function obtenerPaginaEquipoAction(pagina: number, busqueda = '') {
  const { desde, hasta } = rangoPagina(pagina);
  const { db, ctx } = await serverContext();
  requireRole(ctx, ['admin']);
  const search = normalizarBusqueda(busqueda);
  const response = await db.rpc('app_list_team', { p_firm_id: ctx.firmId, p_search: search, p_page: pagina, p_size: 25 });
  let rows: TeamRow[];
  let total: number;
  let busquedaDisponible = true;
  if (response.error && ['PGRST202', '42883'].includes(response.error.code)) {
    // Compatibilidad durante el despliegue: mantener páginas acotadas, nunca cargar todo ni filtrar en memoria.
    if (search) throw new Error('La búsqueda del equipo todavía no está disponible. Puedes consultar las páginas del directorio.');
    busquedaDisponible = false;
    const members = await db.from('firm_memberships').select('*', { count: 'exact' }).eq('firm_id', ctx.firmId).eq('status', 'activo').neq('role', 'cliente').order('id').range(desde, hasta);
    check(members.error);
    const users = (members.data ?? []).map(m => m.user_id as string);
    const [people, detailResult] = await Promise.all([
      profiles(db, users),
      users.length ? db.from('firm_member_details').select('*').eq('firm_id', ctx.firmId).in('user_id', users) : Promise.resolve({ data: [], error: null }),
    ]);
    check(detailResult.error);
    rows = (members.data ?? []).map(m => {
      const p = people.get(m.user_id);
      const d = detailResult.data?.find(d => d.user_id === m.user_id);
      return { id: m.user_id, role: m.role, nombres: p?.nombres ?? '', apellido_paterno: p?.apellido_paterno ?? '', apellido_materno: p?.apellido_materno ?? '', telefono: p?.telefono ?? null, cargo: d?.cargo ?? '', especialidad: d?.especialidad ?? null, estado_laboral: d?.estado_laboral ?? 'activo' };
    });
    total = members.count ?? 0;
  } else {
    check(response.error);
    const data = response.data as { miembros: TeamRow[]; total: number };
    rows = data.miembros;
    total = data.total;
  }
  const admin = authAdmin();
  const emails = new Map<string, string>();
  // Sólo se consultan los usuarios de la página autorizada, con concurrencia acotada.
  for (let offset = 0; offset < rows.length; offset += 5) {
    await Promise.all(rows.slice(offset, offset + 5).map(async row => {
      const user = await admin.auth.admin.getUserById(row.id); check(user.error);
      if (user.data.user?.email) emails.set(row.id, user.data.user.email);
    }));
  }
  const miembros: MiembroEquipo[] = rows.map(row => ({ id: row.id, nombres: row.nombres, apellidoPaterno: row.apellido_paterno, apellidoMaterno: row.apellido_materno, telefono: row.telefono, email: emails.get(row.id) ?? null, rol: row.role, cargo: row.cargo, especialidad: row.especialidad, estadoLaboral: row.estado_laboral }));
  return { miembros, total, porPagina: 25, busquedaDisponible };
}
